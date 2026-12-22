import { BOXES } from '../data/arena';
import { TAP } from '../data/rules';
import type { Arena } from './arena';
import { segmentHitsBox, type Box, type Vec2 } from './collision';
import type { Trap } from './traps';
import type { Team, Unit } from './unit';

/** A unit in a bush is seen from this close. */
export const REVEAL_DISTANCE = 2.5;
/** Auto-aim ignores enemies further away than this; they are off screen. */
const AUTO_AIM_RANGE = 18;
/** Melee assist with a mouse: how far past the attack's range, and how far off the click. */
const ASSIST = { extraRange: 1, angleDeg: 45 };

/**
 * Whether a team sees a unit. Bushes hide it, unless it attacked or got hurt a moment ago or
 * someone of that team is close. Drawing, auto-aim and bots all use this rule.
 */
export function canSee(team: Team, target: Unit, units: readonly Unit[]): boolean {
  if (target.unseen) return false;
  if (target.team === team || !target.bush || !target.alive || target.revealed > 0) return true;
  return findsAt(team, target, REVEAL_DISTANCE, units);
}

/**
 * Whether a team knows about a trap: its own always, one of an enemy only until it works, and in a bush only from near.
 * Drawing, bots and the server all use this rule.
 */
export const seesTrap = (team: Team, trap: Trap, units: readonly Unit[]): boolean =>
  trap.team === team || (trap.arming > 0 && (!trap.inBush || findsAt(team, trap, REVEAL_DISTANCE, units)));

/** Whether someone of a team who finds hidden things is this close to a place. */
function findsAt(team: Team, at: Vec2, distance: number, units: readonly Unit[]): boolean {
  for (const u of units) {
    if (u.team === team && u.alive && u.kind.findsHidden && Math.hypot(at.x - u.x, at.z - u.z) <= distance) return true;
  }
  return false;
}

export interface AutoAimTarget {
  dir: Vec2;
  distance: number;
}

/** Where a unit is right now. Online the picture is late, so this is a better guess than its x and z. */
export type Locate = (unit: Unit) => Vec2;
const asDrawn: Locate = (unit) => unit;

/**
 * The nearest visible enemy, or null if there is none.
 * Enemies behind a rock or wall are picked only if no other is in the open. `TAP` may put players before skeletons.
 */
export function autoAim(from: Unit, units: readonly Unit[], solids: readonly Box[], locate = asDrawn): AutoAimTarget | null {
  let best: AutoAimTarget | null = null;
  let bestScore = Infinity;
  for (const u of units) {
    if (u.team === from.team || !u.alive || !canSee(from.team, u, units)) continue;
    const at = locate(u);
    const dx = at.x - from.x;
    const dz = at.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist > AUTO_AIM_RANGE || dist < 1e-6) continue;
    const blocked = solids.some((s) => segmentHitsBox(from, at, s) !== null);
    const score = dist + (blocked ? AUTO_AIM_RANGE : 0) + (TAP.prefersPlayers && !u.kind.player ? 2 * AUTO_AIM_RANGE : 0);
    if (score >= bestScore) continue;
    bestScore = score;
    best = { dir: { x: dx / dist, z: dz / dist }, distance: dist };
  }
  return best;
}

/** The nearest box that an attack with this reach can hit. Not an explosive one that would hurt the unit itself. */
export function boxInReach(from: Unit, reach: number, { crates, solids }: Arena): Vec2 | null {
  let best: Vec2 | null = null;
  let nearest = Infinity;
  for (const c of crates) {
    const dx = c.x - from.x;
    const dz = c.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (c.lit || dist >= nearest || dist - c.hx > reach || dist < 1e-6 || (c.explosive && dist <= BOXES.explosion.radius)) continue;
    if (solids.some((s) => s !== c && segmentHitsBox(from, c, s) !== null)) continue;
    nearest = dist;
    best = { x: dx / dist, z: dz / dist };
  }
  return best;
}

/**
 * Direction to a visible enemy close to where a melee attack was clicked, or null to
 * swing exactly there. Of several it takes the one nearest to the clicked direction.
 * Distances are to the enemy's edge, as in `meleeHits`.
 * @param dir unit-length direction of the click
 */
export function meleeAssist(
  from: Unit,
  dir: Vec2,
  range: number,
  units: readonly Unit[],
  solids: readonly Box[],
  locate = asDrawn,
): Vec2 | null {
  let best: Vec2 | null = null;
  let bestCos = Math.cos((ASSIST.angleDeg * Math.PI) / 180);
  for (const u of units) {
    if (u.team === from.team || !u.alive || !canSee(from.team, u, units)) continue;
    const at = locate(u);
    const dx = at.x - from.x;
    const dz = at.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-6 || dist - u.def.radius > range + ASSIST.extraRange) continue;
    const cos = (dx * dir.x + dz * dir.z) / dist;
    if (cos < bestCos || solids.some((s) => segmentHitsBox(from, at, s) !== null)) continue;
    bestCos = cos;
    best = { x: dx / dist, z: dz / dist };
  }
  return best;
}

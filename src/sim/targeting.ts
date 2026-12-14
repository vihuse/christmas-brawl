import { segmentHitsBox, type Box, type Vec2 } from './collision';
import type { Team, Unit } from './unit';

/** A unit in a bush is seen from this close. */
export const REVEAL_DISTANCE = 2.5;
/** Auto-aim ignores enemies further away than this; they are off screen. */
const AUTO_AIM_RANGE = 18;

/**
 * Whether a team sees a unit. Bushes hide it, unless it attacked or got hurt a moment ago or
 * someone of that team is close. Drawing, auto-aim and bots all use this rule.
 */
export function canSee(team: Team, target: Unit, units: readonly Unit[]): boolean {
  if (target.team === team || !target.bush || !target.alive || target.revealed > 0) return true;
  for (const u of units) {
    if (u.team === team && u.alive && Math.hypot(target.x - u.x, target.z - u.z) <= REVEAL_DISTANCE) return true;
  }
  return false;
}

export interface AutoAimTarget {
  dir: Vec2;
  distance: number;
}

/**
 * The nearest visible enemy, or null if there is none.
 * Enemies behind a rock or wall are picked only if no other is in the open.
 */
export function autoAim(from: Unit, units: readonly Unit[], solids: readonly Box[]): AutoAimTarget | null {
  let best: AutoAimTarget | null = null;
  let bestScore = Infinity;
  for (const u of units) {
    if (u.team === from.team || !u.alive || !canSee(from.team, u, units)) continue;
    const dx = u.x - from.x;
    const dz = u.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist > AUTO_AIM_RANGE || dist < 1e-6) continue;
    const blocked = solids.some((s) => segmentHitsBox(from, u, s) !== null);
    const score = dist + (blocked ? AUTO_AIM_RANGE : 0);
    if (score >= bestScore) continue;
    bestScore = score;
    best = { dir: { x: dx / dist, z: dz / dist }, distance: dist };
  }
  return best;
}

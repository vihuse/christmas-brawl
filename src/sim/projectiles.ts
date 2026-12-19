import type { Shot } from '../data/types';
import { segmentHitsBox, segmentHitsCircle, type Box, type Vec2 } from './collision';
import type { Team, Unit } from './unit';

/** Shots appear at the weapon tip, this far in front of the shooter. */
export const MUZZLE = 1;
/** Thickness of every shot against rocks and walls. */
export const SHOT_CORE = 0.2;

export interface Projectile {
  id: number;
  /** Unit id of the shooter. */
  owner: number;
  team: Team;
  shot: Shot;
  x: number;
  z: number;
  dir: Vec2;
  /** Distance it can still fly. */
  left: number;
  /** Size of the shooter, for drawing it at weapon height. */
  scale: number;
  /** Units a piercing shot already went through. */
  hit: Set<number>;
}

export interface OnHit {
  unit(target: Unit, projectile: Projectile): void;
  /** A wall, rock or crate stopped it. */
  solid(box: Box, projectile: Projectile): void;
}

/** Flies every shot in a straight line until something stops it or it runs out of range. */
export class Projectiles {
  live: Projectile[] = [];
  private nextId = 1;

  fire(from: Unit, shot: Shot, dir: Vec2, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): void {
    const p: Projectile = {
      id: this.nextId++,
      owner: from.id,
      team: from.team,
      shot,
      x: from.x,
      z: from.z,
      dir,
      left: shot.range,
      scale: from.def.scale,
      hit: new Set(),
    };
    // Sweep from the shooter's centre to the weapon tip first, so a shot cannot
    // start inside or behind a rock the shooter is hugging.
    if (advance(p, MUZZLE, solids, units, onHit)) this.live.push(p);
  }

  step(dt: number, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): void {
    this.live = this.live.filter((p) => advance(p, p.shot.speed * dt, solids, units, onHit));
  }
}

/** Moves one projectile. Returns false once it is stopped or out of range. */
function advance(p: Projectile, distance: number, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): boolean {
  const { shot } = p;
  const step = Math.min(distance, p.left);
  const to = { x: p.x + p.dir.x * step, z: p.z + p.dir.z * step };
  let wall = Infinity;
  let stopper: Box | null = null;
  for (const s of solids) {
    const t = segmentHitsBox(p, to, s, SHOT_CORE) ?? Infinity;
    if (t >= wall) continue;
    wall = t;
    stopper = s;
  }

  const targets: { unit: Unit; t: number }[] = [];
  for (const unit of units) {
    if (!unit.alive || unit.team === p.team || p.hit.has(unit.id)) continue;
    const t = segmentHitsCircle(p, to, unit.body, shot.radius);
    if (t !== null && t < wall) targets.push({ unit, t });
  }
  targets.sort((a, b) => a.t - b.t);
  for (const { unit } of targets) {
    p.hit.add(unit.id);
    onHit.unit(unit, p);
    if (!shot.pierce) return false;
  }
  if (stopper) {
    onHit.solid(stopper, p);
    return false;
  }
  p.x = to.x;
  p.z = to.z;
  p.left -= step;
  return p.left > 1e-6;
}

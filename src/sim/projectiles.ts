import type { ProjectileAttack } from '../data/types';
import { segmentHitsBox, segmentHitsCircle, type Box, type Vec2 } from './collision';
import type { Team, Unit } from './unit';

/** Shots appear at the weapon tip, this far in front of the shooter. */
const MUZZLE = 1;

export interface Projectile {
  id: number;
  team: Team;
  attack: ProjectileAttack;
  x: number;
  z: number;
  dir: Vec2;
  /** Distance it can still fly. */
  left: number;
  /** Size of the shooter, for drawing it at weapon height. */
  scale: number;
}

type OnHit = (target: Unit, damage: number) => void;

/** Flies every bolt in a straight line until it hits something or runs out of range. */
export class Projectiles {
  live: Projectile[] = [];
  private nextId = 1;

  fire(from: Unit, attack: ProjectileAttack, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): void {
    const p: Projectile = {
      id: this.nextId++,
      team: from.team,
      attack,
      x: from.x,
      z: from.z,
      dir: from.attackDir,
      left: attack.range,
      scale: from.def.scale,
    };
    // Sweep from the shooter's centre to the weapon tip first, so a shot cannot
    // start inside or behind a rock the shooter is hugging.
    if (advance(p, MUZZLE, solids, units, onHit)) this.live.push(p);
  }

  step(dt: number, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): void {
    this.live = this.live.filter((p) => advance(p, p.attack.speed * dt, solids, units, onHit));
  }
}

/** Moves one projectile. Returns false once it hit something or ran out of range. */
function advance(p: Projectile, distance: number, solids: readonly Box[], units: readonly Unit[], onHit: OnHit): boolean {
  const step = Math.min(distance, p.left);
  const to = { x: p.x + p.dir.x * step, z: p.z + p.dir.z * step };
  let first = Infinity;
  let target: Unit | undefined;
  for (const s of solids) first = Math.min(first, segmentHitsBox(p, to, s, p.attack.radius) ?? Infinity);
  for (const u of units) {
    if (!u.alive || u.team === p.team) continue;
    const t = segmentHitsCircle(p, to, u.body, p.attack.radius);
    if (t !== null && t < first) {
      first = t;
      target = u;
    }
  }
  if (target) onHit(target, p.attack.damage);
  if (first <= 1) return false;
  p.x = to.x;
  p.z = to.z;
  p.left -= step;
  return p.left > 1e-6;
}

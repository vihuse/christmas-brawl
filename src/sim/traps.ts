// Traps on the floor. They are not in the Arena, because everyone may know what is in there: a trap
// is known only to the team that put it, and to enemies for a moment while it is put, see `seesTrap`.
import type { SkillEffect } from '../data/types';
import type { Box, Vec2 } from './collision';
import { TILE, type ArenaMap } from './map';
import type { Team, Unit } from './unit';

export type TrapEffect = Extract<SkillEffect, { kind: 'trap' }>;

export interface Trap extends Vec2 {
  id: number;
  /** Unit id of who put it, also after their death. */
  owner: number;
  team: Team;
  radius: number;
  /** Seconds that it takes to put, and until it works: 0 from then on. */
  arm: number;
  arming: number;
  /** Seconds until it is gone. */
  left: number;
  /** A bush hides the place. */
  inBush: boolean;
}

/** Also someone with a shield. */
export const catches = ({ team, x, z }: Trap, unit: Unit, radius: number): boolean =>
  unit.alive && unit.team !== team && Math.hypot(unit.x - x, unit.z - z) <= radius;

/** Any shield keeps all of a trap away: Gregor's, that after a respawn, and that of a new skeleton. */
export const isShielded = ({ status }: Unit): boolean => status.has('spawnShield') || status.has('shield');

/** Steps between two circles of places that `trapSpot` looks at, how many places each has, and how far it looks. */
const SEARCH = { step: 0.1, places: 32, most: 8 };

/** Where a trap for this spot goes: there, or the nearest place inside the arena where a unit of this radius could stand. */
export function trapSpot(at: Vec2, radius: number, { halfWidth, halfDepth }: ArenaMap, solids: readonly Box[]): Vec2 {
  // The border is one tile wide. A unit that touches something still puts one exactly at its feet.
  const [mostX, mostZ, r] = [halfWidth - TILE - radius, halfDepth - TILE - radius, radius - 0.01];
  const from = { x: Math.max(-mostX, Math.min(mostX, at.x)), z: Math.max(-mostZ, Math.min(mostZ, at.z)) };
  const isFree = (x: number, z: number) =>
    Math.abs(x) <= mostX && Math.abs(z) <= mostZ && !solids.some((s) => Math.hypot(Math.max(0, Math.abs(x - s.x) - s.hx), Math.max(0, Math.abs(z - s.z) - s.hz)) < r);
  if (isFree(from.x, from.z)) return from;
  for (let far = SEARCH.step; far <= SEARCH.most; far += SEARCH.step) {
    for (let i = 0; i < SEARCH.places; i++) {
      const a = (i / SEARCH.places) * Math.PI * 2;
      const [x, z] = [from.x + Math.sin(a) * far, from.z + Math.cos(a) * far];
      if (isFree(x, z)) return { x, z };
    }
  }
  return from;
}

export class Traps {
  /** The oldest first. Always the same array. */
  readonly live: Trap[] = [];
  private next = 1;

  put({ id: owner, team }: Unit, { x, z }: Vec2, inBush: boolean, { arm, radius, most, lasts }: TrapEffect): void {
    const own = this.live.filter((t) => t.owner === owner);
    if (own.length >= most) this.remove(own[0]);
    this.live.push({ id: this.next++, owner, team, x, z, radius, arm, arming: arm, left: lasts, inBush });
  }

  /** Those that a circle touches are gone. */
  destroy(at: Vec2, radius: number): void {
    for (const t of this.live.filter((t) => Math.hypot(t.x - at.x, t.z - at.z) <= radius + t.radius)) this.remove(t);
  }

  /** @param goesOff an enemy is on one. It is gone then */
  step(dt: number, units: readonly Unit[], goesOff: (trap: Trap) => void): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const trap = this.live[i];
      trap.arming = trap.arming - dt > 1e-6 ? trap.arming - dt : 0;
      trap.left -= dt;
      const isOver = trap.left <= 1e-6;
      const isHit = !isOver && trap.arming === 0 && units.some((u) => catches(trap, u, trap.radius));
      if (!isOver && !isHit) continue;
      this.live.splice(i, 1);
      if (isHit) goesOff(trap);
    }
  }

  private remove(trap: Trap): void {
    this.live.splice(this.live.indexOf(trap), 1);
  }
}

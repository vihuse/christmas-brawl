// Traps on the floor. They are not in the Arena, because everyone may know what is in there: a trap
// is known only to the team that put it, and to enemies for a moment while it is put, see `seesTrap`.
import type { SkillEffect } from '../data/types';
import type { Vec2 } from './collision';
import type { Team, Unit } from './unit';

export type TrapEffect = Extract<SkillEffect, { kind: 'trap' }>;

export interface Trap extends Vec2 {
  id: number;
  /** Unit id of who put it, also after their death. */
  owner: number;
  team: Team;
  radius: number;
  /** Seconds until it works, 0 from then on. */
  arming: number;
  /** Seconds until it is gone. */
  left: number;
  /** A bush hides the place. */
  inBush: boolean;
}

/** Someone whom nothing can hurt yet walks over it. */
export const catches = ({ team, x, z }: Trap, unit: Unit, radius: number): boolean =>
  unit.alive && unit.team !== team && !unit.status.has('spawnShield') && Math.hypot(unit.x - x, unit.z - z) <= radius;

export class Traps {
  /** The oldest first. Always the same array. */
  readonly live: Trap[] = [];
  private next = 1;

  put({ id: owner, team, x, z, bush }: Unit, { arm, radius, most, lasts }: TrapEffect): void {
    const own = this.live.filter((t) => t.owner === owner);
    if (own.length >= most) this.remove(own[0]);
    this.live.push({ id: this.next++, owner, team, x, z, radius, arming: arm, left: lasts, inBush: bush !== undefined });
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

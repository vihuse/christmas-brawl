// Traps on the floor. They are not in the Arena, because everyone may know what is in there: a trap
// is known only to the team that put it, and to enemies who are close, see `seesTrap`.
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
}

export class Traps {
  /** The oldest first. Always the same array. */
  readonly live: Trap[] = [];
  private next = 1;

  put({ id: owner, team, x, z }: Unit, { arm, radius, most }: TrapEffect): void {
    const own = this.live.filter((t) => t.owner === owner);
    if (own.length >= most) this.remove(own[0]);
    this.live.push({ id: this.next++, owner, team, x, z, radius, arming: arm });
  }

  /** Those that a circle touches are gone. */
  destroy(at: Vec2, radius: number): void {
    for (const t of this.live.filter((t) => Math.hypot(t.x - at.x, t.z - at.z) <= radius + t.radius)) this.remove(t);
  }

  /** @param caught the first enemy on one. It is gone then */
  step(dt: number, units: readonly Unit[], caught: (unit: Unit, trap: Trap) => void): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const trap = this.live[i];
      trap.arming = Math.max(0, trap.arming - dt);
      if (trap.arming > 1e-6) continue;
      // Someone whom nothing can hurt yet walks over it.
      const unit = units.find((u) => u.alive && u.team !== trap.team && !u.status.has('spawnShield') && Math.hypot(u.x - trap.x, u.z - trap.z) <= trap.radius);
      if (!unit) continue;
      this.live.splice(i, 1);
      caught(unit, trap);
    }
  }

  private remove(trap: Trap): void {
    this.live.splice(this.live.indexOf(trap), 1);
  }
}

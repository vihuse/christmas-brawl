// Status effects on one unit. Generic: no champion or skill is named here.
import type { StatusEffect, StatusKind } from '../data/types';

/** Poison and heal act in steps of this many seconds, not every frame. */
export const TICK = 0.5;

interface Active {
  left: number;
  amount: number;
  sinceTick: number;
}

export class StatusSet {
  private readonly active = new Map<StatusKind, Active>();

  /** A second effect of the same kind never shortens or weakens the first. */
  add({ kind, time, amount = 0 }: StatusEffect): void {
    const old = this.active.get(kind);
    this.active.set(kind, {
      left: Math.max(time, old?.left ?? 0),
      amount: Math.max(amount, old?.amount ?? 0),
      sinceTick: old?.sinceTick ?? 0,
    });
  }

  has(kind: StatusKind): boolean {
    return this.active.has(kind);
  }
  /** Seconds left, 0 if not active. */
  left(kind: StatusKind): number {
    return this.active.get(kind)?.left ?? 0;
  }
  get kinds(): StatusKind[] {
    return [...this.active.keys()];
  }

  get canAct(): boolean {
    return !this.has('stun') && !this.has('sleep');
  }
  get canMove(): boolean {
    return this.canAct && !this.has('root');
  }
  /** Multiplies running speed. */
  get moveRate(): number {
    return this.canMove ? this.attackRate * (1 - this.amount('slow')) : 0;
  }
  /** Multiplies how fast attacks wind up, cool down and recharge. */
  get attackRate(): number {
    return 1 + this.amount('frenzy');
  }
  /** Multiplies incoming damage. */
  get damageRate(): number {
    return 1 - this.amount('shield');
  }

  /** Any damage wakes a sleeping unit. */
  onDamaged(): void {
    this.active.delete('sleep');
  }

  clear(): void {
    this.active.clear();
  }

  /** Advances the timers. Returns the HP that poison takes and heal gives in this step. */
  step(dt: number): { damage: number; healing: number } {
    const result = { damage: 0, healing: 0 };
    for (const [kind, s] of this.active) {
      const ticking = kind === 'poison' || kind === 'heal';
      // Only count time the effect was really active, so the total is exact.
      s.sinceTick += Math.min(dt, s.left);
      s.left -= dt;
      while (ticking && s.sinceTick >= TICK - 1e-6) {
        s.sinceTick -= TICK;
        result[kind === 'poison' ? 'damage' : 'healing'] += s.amount * TICK;
      }
      if (s.left <= 1e-6) this.active.delete(kind);
    }
    return result;
  }

  private amount(kind: StatusKind): number {
    return this.active.get(kind)?.amount ?? 0;
  }
}

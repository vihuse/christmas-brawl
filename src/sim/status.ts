// Status effects on one unit. Generic: no champion or skill is named here.
import type { LowHp, StatusEffect, StatusKind } from '../data/types';
import type { Unit } from './unit';

/** Poison and heal act in steps of this many seconds, not every frame. */
export const TICK = 0.5;

interface Active {
  left: number;
  amount: number;
  low?: LowHp;
  /** Who caused it. Damage over time counts as theirs. */
  source?: Unit;
  sinceTick: number;
}

/** One active status as plain data. Who caused it is not in it. */
export type SavedStatus = [kind: StatusKind, left: number, amount: number, sinceTick: number, low?: LowHp];

export class StatusSet {
  private readonly active = new Map<StatusKind, Active>();

  /** @param hpShare the HP that the unit has now, from 0 to 1 */
  constructor(private readonly hpShare: () => number = () => 1) {}

  /**
   * A second effect of the same kind never shortens or weakens the first.
   * The one who caused the stronger effect keeps the credit; the newer one if they are equal.
   */
  add({ kind, time, amount = 0, low }: StatusEffect, source?: Unit): void {
    const old = this.active.get(kind);
    this.active.set(kind, {
      left: Math.max(time, old?.left ?? 0),
      amount: Math.max(amount, old?.amount ?? 0),
      low: low ?? old?.low,
      source: old && old.amount > amount ? old.source : source,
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
  /** Active, and at its other amount because the unit is low on HP. */
  isLow(kind: StatusKind): boolean {
    const low = this.active.get(kind)?.low;
    return low !== undefined && this.hpShare() < low.below;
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
    return this.canMove ? this.attackRate * (1 + this.amount('haste')) * (1 - this.amount('slow')) : 0;
  }
  /** Multiplies how fast attacks wind up, cool down and recharge. */
  get attackRate(): number {
    return 1 + this.amount('frenzy');
  }
  /** Multiplies how fast shots reload, on top of `attackRate`. */
  get reloadRate(): number {
    return 1 + this.amount('reload');
  }
  /** Multiplies the damage it does. */
  get power(): number {
    return 1 + this.amount('strength');
  }
  /** Multiplies incoming damage. */
  get damageRate(): number {
    return this.has('spawnShield') ? 0 : 1 - this.amount('shield');
  }

  remove(kind: StatusKind): void {
    this.active.delete(kind);
  }

  /** Any damage wakes a sleeping unit. */
  onDamaged(): void {
    this.active.delete('sleep');
  }

  save(): SavedStatus[] {
    return [...this.active].map(([kind, { left, amount, sinceTick, low }]) => (low ? [kind, left, amount, sinceTick, low] : [kind, left, amount, sinceTick]));
  }

  load(saved: readonly SavedStatus[]): void {
    this.active.clear();
    for (const [kind, left, amount, sinceTick, low] of saved) this.active.set(kind, { left, amount, sinceTick, low });
  }

  clear(): void {
    this.active.clear();
  }

  /** Advances the timers. Returns the HP that poison takes and heal gives in this step, and who poisoned it. */
  step(dt: number): { damage: number; healing: number; source?: Unit } {
    const result = { damage: 0, healing: 0, source: this.active.get('poison')?.source };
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
    const status = this.active.get(kind);
    return (this.isLow(kind) ? status?.low?.amount : status?.amount) ?? 0;
  }
}

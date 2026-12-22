// Attack timing and melee hit rules. Pure, so it is unit-testable.
import type { BasicAttack, MeleeAttack } from '../data/types';
import { segmentHitsBox, type Box, type Circle, type Vec2 } from './collision';

/** Everything an AttackState remembers, as plain data. */
export interface SavedAttack {
  ammo: number;
  recharge: number;
  cooldown: number;
  windup: number;
}

/** Tracks cooldown, windup and ammo for one unit's basic attack. */
export class AttackState {
  ammo: number;
  /** 0 to 1 progress of the shot that is recharging. */
  recharge = 0;
  private cooldown = 0;
  private windup = 0;

  constructor(private readonly attack: BasicAttack) {
    this.ammo = attack.ammo?.max ?? 0;
  }

  save(): SavedAttack {
    const { ammo, recharge, cooldown, windup } = this;
    return { ammo, recharge, cooldown, windup };
  }

  load({ ammo, recharge, cooldown, windup }: SavedAttack): void {
    Object.assign(this, { ammo, recharge, cooldown, windup });
  }

  /** Starts an attack if it is ready. */
  tryStart(): boolean {
    if (this.cooldown > 0 || (this.attack.ammo && this.ammo < 1)) return false;
    if (this.attack.ammo) this.ammo--;
    this.cooldown = this.attack.cooldown;
    this.windup = this.attack.windup;
    return true;
  }

  /** All shots are back at once. */
  refill(): void {
    this.ammo = this.attack.ammo?.max ?? 0;
    this.recharge = 0;
  }

  /** Cancels an attack that has not landed yet. */
  interrupt(): void {
    this.windup = 0;
  }

  /**
   * Returns true on the frame the attack lands or the shot leaves.
   * @param reload multiplies how fast shots reload
   */
  step(dt: number, reload = 1): boolean {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const { ammo } = this.attack;
    if (ammo && this.ammo < ammo.max) {
      this.recharge += (dt * reload) / ammo.rechargeTime;
      if (this.recharge >= 1) {
        this.ammo++;
        this.recharge = this.ammo < ammo.max ? this.recharge - 1 : 0;
      }
    }
    if (this.windup <= 0) return false;
    this.windup -= dt;
    return this.windup <= 0;
  }
}

/** @param dir unit-length direction of the swing */
export function meleeHits(from: Vec2, dir: Vec2, target: Circle, attack: MeleeAttack, walls: readonly Box[]): boolean {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const dist = Math.hypot(dx, dz);
  if (dist - target.r > attack.range) return false;
  const halfArc = ((attack.arc / 2) * Math.PI) / 180;
  // Allow for the target's width: its edge inside the arc counts as a hit.
  const edge = dist > target.r ? Math.asin(target.r / dist) : Math.PI;
  const angle = dist > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, (dx * dir.x + dz * dir.z) / dist))) : 0;
  if (angle > halfArc + edge) return false;
  return !walls.some((w) => segmentHitsBox(from, target, w) !== null);
}

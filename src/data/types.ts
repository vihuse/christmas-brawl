import type { CharacterAsset } from '../assets/manifest';

interface AttackBase {
  damage: number;
  /** How far the attack reaches from the attacker's centre. */
  range: number;
  /** Seconds between the click and the hit or shot. */
  windup: number;
  /** Seconds before the next attack can start. */
  cooldown: number;
  /** Where in the clip to start, and how fast to play it, so it lands with the windup. */
  animFrom: number;
  animSpeed: number;
  /** Shots that recharge one by one. Without it only the cooldown limits attacks. */
  ammo?: { max: number; rechargeTime: number };
}
export interface ProjectileAttack extends AttackBase {
  kind: 'projectile';
  speed: number;
  radius: number;
}
export interface MeleeAttack extends AttackBase {
  kind: 'melee';
  /** Full width of the swing, degrees. */
  arc: number;
}
export type BasicAttack = ProjectileAttack | MeleeAttack;

export interface UnitDef {
  name: string;
  asset: CharacterAsset;
  hp: number;
  speed: number;
  radius: number;
  scale: number;
  basic: BasicAttack;
}

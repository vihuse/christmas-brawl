import type { CharacterAsset } from '../assets/manifest';

/** Ground shape shown while aiming. Each attack and skill picks one. */
export type AimShape =
  | { kind: 'line'; length: number; width: number }
  | { kind: 'cone'; range: number; arc: number }
  /** A spot on the ground up to `castRange` away. */
  | { kind: 'circle'; castRange: number; radius: number }
  /** Around the unit itself; the aim direction does not matter. */
  | { kind: 'self'; radius: number };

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

export interface SkillDef {
  name: string;
  cooldown: number;
  aim: AimShape;
}

export interface UnitDef {
  name: string;
  asset: CharacterAsset;
  hp: number;
  speed: number;
  radius: number;
  scale: number;
  basic: BasicAttack;
  skill?: SkillDef;
}

/** The aim shape of a basic attack follows from its stats. */
export function basicAim(attack: BasicAttack): AimShape {
  return attack.kind === 'projectile'
    ? { kind: 'line', length: attack.range, width: 0.7 }
    : { kind: 'cone', range: attack.range, arc: attack.arc };
}

import type { CharacterAsset } from '../assets/manifest';

/** Ground shape shown while aiming. Each attack and skill picks one. */
export type AimShape =
  | { kind: 'line'; length: number; width: number }
  | { kind: 'cone'; range: number; arc: number }
  /** A spot on the ground up to `castRange` away. */
  | {
      kind: 'circle';
      castRange: number;
      radius: number;
      /** A tap and the middle of the stick put it around the unit itself. Without this a tap goes to the nearest enemy. */
      tapOnSelf?: boolean;
    }
  /** Around the unit itself; the aim direction does not matter. */
  | { kind: 'self'; radius: number };

/** How far from the unit a shape reaches. */
export function aimReach(shape: AimShape): number {
  switch (shape.kind) {
    case 'line':
      return shape.length;
    case 'cone':
      return shape.range;
    case 'circle':
      return shape.castRange + shape.radius;
    case 'self':
      return shape.radius;
  }
}

/**
 * What `amount` means for each status:
 *   stun, root, sleep   not used
 *   poison, heal        HP per second
 *   shield              share of damage blocked, 0 to 1
 *   slow                share of speed lost, 0 to 1
 *   frenzy              share of move and attack speed gained
 *   haste               share of move speed gained, attacks stay the same
 *   strength            share of damage gained
 *   breaker             not used: basic attacks break rocks and bushes
 *   reload              share of reload speed gained, attacks themselves stay the same
 */
/** `spawnShield` blocks everything until its unit attacks. Only the rules give it, no champion. */
export type StatusKind = 'spawnShield' | 'stun' | 'root' | 'sleep' | 'poison' | 'shield' | 'frenzy' | 'haste' | 'strength' | 'reload' | 'breaker' | 'slow' | 'heal';
export interface StatusEffect {
  kind: StatusKind;
  /** Seconds. */
  time: number;
  amount?: number;
  low?: LowHp;
}

/** Another amount while the unit has less than this share of its HP. It changes back and forth with the HP. */
export interface LowHp {
  below: number;
  amount: number;
}

/** Anything that flies. Basic shots and skill shots share these rules. */
export interface Shot {
  damage: number;
  /** How far it flies from the shooter's centre. */
  range: number;
  speed: number;
  /** Size against units. Rocks and walls use a thinner core, so corners do not eat shots. */
  radius: number;
  /** Goes through units, hitting each one once. */
  pierce?: boolean;
  onHit?: StatusEffect;
  /** Draws it big and glowing, and shakes the screen on a hit. */
  heavy?: boolean;
  /** A ball of light instead of a bolt. */
  light?: boolean;
}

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
export interface ProjectileAttack extends AttackBase, Shot {
  kind: 'projectile';
}
export interface MeleeAttack extends AttackBase {
  kind: 'melee';
  /** Full width of the swing, degrees. */
  arc: number;
}
export type BasicAttack = ProjectileAttack | MeleeAttack;

/** What a skill does when it goes off. src/sim/skills.ts has one function per kind. */
export type SkillEffect =
  | { kind: 'shot'; shot: Shot }
  | { kind: 'self'; statuses: readonly StatusEffect[] }
  /** A circle on the floor that lasts. Needs the aim 'circle', which has its size. HP per second: team mates and the unit itself get `heal`, enemies lose `damage`. Each box and barrel in it gets `boxHits` hits once, when it appears. */
  | { kind: 'area'; time: number; heal: number; damage: number; boxHits: number }
  /** Brings `count` skeletons. Of more than `most` the oldest falls. */
  | { kind: 'summon'; count: number; most: number }
  /**
   * Leaves a trap at the aimed spot, so it needs the aim 'circle'. It works after `arm` seconds. The first enemy within `radius` sets it off: all
   * of them within `blast` get the damage and the statuses, but those with a shield. It is gone after `lasts` seconds, and of more than `most` the oldest.
   */
  | { kind: 'trap'; arm: number; radius: number; blast: number; damage: number; lasts: number; most: number; statuses: readonly StatusEffect[] };

export interface SkillDef {
  name: string;
  icon: 'arrow' | 'shield' | 'fury' | 'heal' | 'skull' | 'trap';
  /** Enemies to hit with basic attacks to charge it fully. Using it empties the charge. */
  chargeHits: number;
  /** How many basic hits each enemy hit by the skill itself, or by the skeletons it brings, counts as. 0 for none. */
  specialHitCharge: number;
  /** Seconds between the release and the effect. */
  windup: number;
  aim: AimShape;
  effect: SkillEffect;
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

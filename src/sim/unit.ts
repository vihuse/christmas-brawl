import type { UnitDef } from '../data/types';
import { resolveCollisions, type Box, type Circle, type Vec2 } from './collision';
import { AttackState } from './combat';
import type { BushPatch } from './map';
import { dampAngle } from './movement';

const TURN_RATE = 14;
const ATTACK_TURN_RATE = 35;
/** After an attack, keep facing the target this long before facing the run direction again. */
const ATTACK_FACING_TIME = 0.45;
/** An attack asked for slightly too early still happens if it gets ready within this time. */
const ATTACK_BUFFER = 0.25;
/** How long a body stays in the world. */
export const CORPSE_TIME = 2.2;

export type Team = 'player' | 'enemy';

/**
 * What a unit wants to do this step. The only way to control a unit: touch,
 * mouse, bots and later the network all produce this. Plain data on purpose.
 */
export interface Intent {
  /** Length 0 to 1. */
  move: Vec2;
  /** Unit-length direction to face and attack in; null keeps the current facing. */
  aim: Vec2 | null;
  /** 0 to 1 of the cast range, for skills aimed at a spot on the ground. */
  reach: number;
  attack: boolean;
  skill: boolean;
}

export const IDLE: Intent = { move: { x: 0, z: 0 }, aim: null, reach: 0, attack: false, skill: false };

/** What a unit did in one step, for the World to act on. */
export interface UnitActions {
  attackStarted: boolean;
  attackLanded: boolean;
  skillUsed: boolean;
}

/** State and rules of one character. No rendering in here. */
export class Unit {
  x: number;
  z: number;
  hp: number;
  /** Radians around y; 0 faces +z. */
  facing: number;
  /** Run speed as a share of full speed; negative while stepping backwards. */
  gait = 0;
  /** Direction of the current or last attack. Fixed once the attack starts. */
  attackDir: Vec2;
  readonly attack: AttackState;
  skillCooldown = 0;
  /** The bush patch the unit stands in. Kept up to date by the World. */
  bush: BushPatch | undefined;
  deadTime = 0;
  private buffered: { aim: Vec2; left: number } | null = null;
  private facingTime = 0;

  constructor(
    readonly id: number,
    readonly def: UnitDef,
    readonly team: Team,
    spawn: Vec2,
    facing: Vec2,
  ) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.hp = def.hp;
    this.facing = Math.atan2(facing.x, facing.z);
    this.attackDir = facing;
    this.attack = new AttackState(def.basic);
  }

  get alive(): boolean {
    return this.hp > 0;
  }
  get body(): Circle {
    return { x: this.x, z: this.z, r: this.def.radius };
  }
  get forward(): Vec2 {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  step(intent: Intent, solids: readonly Box[], others: readonly Circle[], dt: number): UnitActions {
    const actions: UnitActions = { attackStarted: false, attackLanded: false, skillUsed: false };
    if (!this.alive) {
      this.deadTime += dt;
      return actions;
    }
    const aim = intent.aim ?? this.forward;

    this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    if (intent.skill && this.def.skill && this.skillCooldown === 0) {
      this.skillCooldown = this.def.skill.cooldown;
      this.faceAttack(aim);
      actions.skillUsed = true;
    }

    if (intent.attack) this.buffered = { aim, left: ATTACK_BUFFER };
    if (this.buffered) {
      if (this.attack.tryStart()) {
        this.faceAttack(this.buffered.aim);
        this.buffered = null;
        actions.attackStarted = true;
      } else if ((this.buffered.left -= dt) <= 0) {
        this.buffered = null;
      }
    }
    actions.attackLanded = this.attack.step(dt);

    this.facingTime = Math.max(0, this.facingTime - dt);
    this.move(intent.move, intent.aim, solids, others, dt);
    return actions;
  }

  private faceAttack(dir: Vec2): void {
    this.attackDir = dir;
    this.facingTime = ATTACK_FACING_TIME;
  }

  private move(dir: Vec2, aim: Vec2 | null, solids: readonly Box[], others: readonly Circle[], dt: number): void {
    const { speed, radius } = this.def;
    const amount = Math.hypot(dir.x, dir.z);
    const to = resolveCollisions(
      { x: this.x + dir.x * speed * dt, z: this.z + dir.z * speed * dt, r: radius },
      solids,
      others,
    );
    this.x = to.x;
    this.z = to.z;

    const attacking = this.facingTime > 0;
    const face = attacking ? this.attackDir : amount > 0 ? dir : aim;
    if (face) {
      this.facing = dampAngle(
        this.facing,
        Math.atan2(face.x, face.z),
        attacking ? ATTACK_TURN_RATE : TURN_RATE,
        dt,
      );
    }
    const backwards = attacking && dir.x * this.attackDir.x + dir.z * this.attackDir.z < -0.3 * amount;
    this.gait = backwards ? -amount : amount;
  }
}

import { PLAYER, type UnitKind } from '../data/helpers';
import { PUSH, REGEN, SPAWN_SHIELD } from '../data/rules';
import type { StatusEffect, UnitDef } from '../data/types';
import { resolveCollisions, type Box, type Circle, type Vec2 } from './collision';
import { AttackState, type SavedAttack } from './combat';
import type { BushPatch } from './map';
import { dampAngle } from './movement';
import { StatusSet, type SavedStatus } from './status';

const TURN_RATE = 14;
const ATTACK_TURN_RATE = 35;
/** After an attack, keep facing the target this long before facing the run direction again. */
const ATTACK_FACING_TIME = 0.45;
/** An attack asked for slightly too early still happens if it gets ready within this time. */
const ATTACK_BUFFER = 0.25;
/** Attacking from a bush or getting hurt in it shows the unit to everyone for this long. */
const REVEAL_TIME = 1;
/** How long a body stays in the world. */
export const CORPSE_TIME = 2.2;

/** 1 to N. Units with the same number are friends, everyone else is an enemy. */
export type Team = number;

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
  skillStarted: boolean;
  skillLanded: boolean;
}

/** Everything that decides what a unit does next, as plain data. */
export interface SavedUnit {
  x: number;
  z: number;
  hp: number;
  facing: number;
  gait: number;
  attackDir: Vec2;
  skillDir: Vec2;
  skillAt: Vec2;
  superCharge: number;
  calmFor: number;
  deadTime: number;
  revealed: number;
  buffered: { aim: Vec2; left: number } | null;
  castLeft: number | null;
  focus: { dir: Vec2; left: number } | null;
  attack: SavedAttack;
  status: SavedStatus[];
}

/** State and rules of one character. No rendering in here. */
export class Unit {
  x: number;
  z: number;
  hp: number;
  /** Radians around y; 0 faces +z. */
  facing: number;
  /** Where it runs, in the same radians, also while it faces an enemy. Null while it stands. */
  heading: number | null = null;
  /** Run speed as a share of full speed; negative while stepping backwards. */
  gait = 0;
  /** Direction of the current or last attack. Fixed once the attack starts. */
  attackDir: Vec2;
  /** The same for the skill. */
  skillDir: Vec2;
  /** The spot it was aimed at. Fixed as well, so that running on does not move it. */
  skillAt: Vec2;
  readonly attack: AttackState;
  readonly status = new StatusSet(() => this.hp / this.def.hp);
  /** 0 to 1. Hits fill it; the skill needs all of it. */
  superCharge = 0;
  /** Seconds since it last attacked or took damage. */
  calmFor = 0;
  /** The bush patch the unit stands in. Kept up to date by the World. */
  bush: BushPatch | undefined;
  /** Id of the last box it hit, not a barrel. Its helpers may help with that one. */
  box: number | null = null;
  deadTime = 0;
  /** Seconds it stays visible in a bush after attacking or getting hurt. */
  revealed = 0;
  /** Only online: the server says that the player's team cannot see it, so its place is unknown. */
  unseen = false;
  private buffered: { aim: Vec2; left: number } | null = null;
  /** Seconds until the skill goes off, or null when not casting. */
  private castLeft: number | null = null;
  /** Attack or skill direction to keep facing for a moment. */
  private focus: { dir: Vec2; left: number } | null = null;
  /** Where `body` puts the numbers, because it is asked for hundreds of times per step. */
  private readonly circle: Circle;

  constructor(
    readonly id: number,
    readonly def: UnitDef,
    readonly team: Team,
    spawn: Vec2,
    facing: Vec2,
    readonly kind: UnitKind = PLAYER,
    /** The unit that a helper belongs to, if there is one. */
    readonly owner: number | null = null,
  ) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.hp = def.hp;
    this.facing = Math.atan2(facing.x, facing.z);
    this.attackDir = this.skillDir = facing;
    this.skillAt = { x: spawn.x, z: spawn.z };
    this.attack = new AttackState(def.basic);
    this.circle = { x: spawn.x, z: spawn.z, r: def.radius };
  }

  save(): SavedUnit {
    const { x, z, hp, facing, gait, attackDir, skillDir, skillAt, superCharge, calmFor, deadTime, revealed, buffered, castLeft, focus } = this;
    return {
      x, z, hp, facing, gait, attackDir, skillDir, skillAt, superCharge, calmFor, deadTime, revealed, castLeft,
      buffered: buffered && { ...buffered },
      focus: focus && { ...focus },
      attack: this.attack.save(),
      status: this.status.save(),
    };
  }

  /** Goes back to a saved state. The bush is not in it: it follows from the position. */
  load({ attack, status, buffered, focus, ...rest }: SavedUnit): void {
    Object.assign(this, rest);
    this.buffered = buffered && { ...buffered };
    this.focus = focus && { ...focus };
    this.attack.load(attack);
    this.status.load(status);
  }

  /** A skill has started but not gone off yet. */
  get casting(): boolean {
    return this.castLeft !== null;
  }
  get alive(): boolean {
    return this.hp > 0;
  }
  /** Always the same object. Copy it to keep it. */
  get body(): Circle {
    this.circle.x = this.x;
    this.circle.z = this.z;
    return this.circle;
  }
  get forward(): Vec2 {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  get skillReady(): boolean {
    return this.def.skill !== undefined && this.superCharge === 1 && !this.casting;
  }
  /** Healing because nothing happened for a while. */
  get regenerating(): boolean {
    return this.alive && this.calmFor >= REGEN.delay && this.hp < this.def.hp;
  }

  /** Can be seen in a bush for a moment. */
  reveal(): void {
    this.revealed = REVEAL_TIME;
  }

  /** Attacked or took damage: healing stops and has to wait again. */
  enterCombat(): void {
    this.calmFor = 0;
  }

  /**
   * An attack of this unit hit an enemy. Call it once per enemy.
   * @param hits how many basic hits it counts as
   */
  charge(hits = 1): void {
    const { skill } = this.def;
    if (!skill || !this.alive) return;
    const charge = this.superCharge + hits / skill.chargeHits;
    // Rounding must not leave it a hair short of full.
    this.superCharge = charge > 1 - 1e-6 ? 1 : charge;
  }

  die(): void {
    this.hp = 0;
    this.interrupt();
    this.status.clear();
    this.superCharge = 0;
    this.box = null;
  }

  /** Back from the dead: as at the start of the match, but without charge. */
  respawn(at: Vec2, facing: number): void {
    const { hp, basic } = this.def;
    Object.assign(this, { x: at.x, z: at.z, facing, hp, gait: 0, heading: null, deadTime: 0, calmFor: 0, revealed: 0 });
    this.attack.load({ ammo: basic.ammo?.max ?? 0, recharge: 0, cooldown: 0, windup: 0 });
  }

  /** Nothing can hurt it for a moment. */
  protect(): void {
    this.status.add({ kind: 'spawnShield', time: SPAWN_SHIELD });
  }

  addStatus(effect: StatusEffect, source?: Unit): void {
    this.status.add(effect, source);
    if (!this.status.canAct) this.interrupt();
  }

  /**
   * @param others everyone it bumps into
   * @param firm those of them that it cannot push away. The same list if it is all of them
   */
  step(intent: Intent, solids: readonly Box[], others: readonly Circle[], dt: number, firm = others): UnitActions {
    const actions: UnitActions = { attackStarted: false, attackLanded: false, skillStarted: false, skillLanded: false };
    if (!this.alive) {
      this.deadTime += dt;
      return actions;
    }
    this.revealed = Math.max(0, this.revealed - dt);
    const { canAct, attackRate, reloadRate } = this.status;
    const aim = intent.aim ?? this.forward;

    this.calmFor += dt;
    if (this.regenerating) this.hp = Math.min(this.def.hp, this.hp + this.def.hp * REGEN.rate * dt);
    if (canAct) {
      this.stepSkill(intent.skill, aim, intent.reach, dt, actions);
      this.stepAttack(intent.attack, aim, dt, actions);
    }
    if (actions.attackStarted || actions.skillStarted) {
      this.enterCombat();
      this.status.remove('spawnShield');
    }
    actions.attackLanded = this.attack.step(dt * attackRate, reloadRate);
    if (Object.values(actions).some(Boolean)) this.reveal();

    if (this.focus && (this.focus.left -= dt) <= 0) this.focus = null;
    this.move(intent.move, canAct ? intent.aim : null, solids, others, firm, dt);
    return actions;
  }

  private stepSkill(wanted: boolean, aim: Vec2, reach: number, dt: number, actions: UnitActions): void {
    const { skill } = this.def;
    if (!skill) return;
    if (wanted && this.skillReady) {
      this.superCharge = 0;
      this.castLeft = skill.windup;
      this.skillDir = aim;
      const far = skill.aim.kind === 'circle' ? skill.aim.castRange * reach : 0;
      this.skillAt = { x: this.x + aim.x * far, z: this.z + aim.z * far };
      if (skill.aim.kind !== 'self') this.focus = { dir: aim, left: skill.windup + ATTACK_FACING_TIME };
      actions.skillStarted = true;
    } else if (this.castLeft !== null) {
      this.castLeft -= dt;
    }
    if (this.castLeft !== null && this.castLeft <= 0) {
      this.castLeft = null;
      actions.skillLanded = true;
    }
  }

  private stepAttack(wanted: boolean, aim: Vec2, dt: number, actions: UnitActions): void {
    if (wanted) this.buffered = { aim, left: ATTACK_BUFFER };
    // Attacks asked for while casting wait until the skill is out.
    if (!this.buffered || this.castLeft !== null) return;
    if (this.attack.tryStart()) {
      this.attackDir = this.buffered.aim;
      this.focus = { dir: this.attackDir, left: ATTACK_FACING_TIME };
      this.buffered = null;
      actions.attackStarted = true;
    } else if ((this.buffered.left -= dt) <= 0) {
      this.buffered = null;
    }
  }

  /** Drops whatever the unit was about to do. A skill that never went off keeps its charge. */
  private interrupt(): void {
    this.attack.interrupt();
    this.buffered = null;
    this.focus = null;
    if (this.castLeft !== null) this.superCharge = 1;
    this.castLeft = null;
  }

  private move(wanted: Vec2, aim: Vec2 | null, solids: readonly Box[], others: readonly Circle[], firm: readonly Circle[], dt: number): void {
    const { speed, radius } = this.def;
    const rate = this.status.moveRate;
    const dir = { x: wanted.x * rate, z: wanted.z * rate };
    const amount = Math.hypot(dir.x, dir.z);
    const toward = (share: number, circles: readonly Circle[]) =>
      resolveCollisions({ x: this.x + dir.x * speed * share * dt, z: this.z + dir.z * speed * share * dt, r: radius }, solids, circles);
    let to = toward(1, others);
    if (firm !== others && amount > 0) {
      // Around them as around everyone, or straight through them, whichever gets it further.
      const gain = (p: Vec2) => (p.x - this.x) * dir.x + (p.z - this.z) * dir.z;
      const pushed = toward(PUSH, firm);
      if (gain(pushed) > gain(to) + 1e-9) to = pushed;
    }
    this.x = to.x;
    this.z = to.z;

    this.heading = amount > 0 ? Math.atan2(dir.x, dir.z) : null;
    const { focus } = this;
    const face = focus ? focus.dir : amount > 0 ? dir : aim;
    if (face) {
      this.facing = dampAngle(this.facing, Math.atan2(face.x, face.z), focus ? ATTACK_TURN_RATE : TURN_RATE, dt);
    }
    const backwards = focus !== null && dir.x * focus.dir.x + dir.z * focus.dir.z < -0.3 * amount;
    this.gait = backwards ? -amount : amount;
  }
}

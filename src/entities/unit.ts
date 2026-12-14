import * as THREE from 'three';
import { instantiateCharacter, type AssetLibrary, type CharacterInstance } from '../assets/loader';
import { animName, COMBAT } from '../assets/manifest';
import type { UnitDef } from '../data/types';
import { resolveCollisions, type Box, type Circle, type Vec2 } from '../systems/collision';
import { AttackState } from '../systems/combat';
import { dampAngle } from '../systems/movement';
import { Animator } from './animator';

const TURN_RATE = 14;
const ATTACK_TURN_RATE = 35;
/** After an attack, keep facing the target this long before facing the run direction again. */
const ATTACK_FACING_TIME = 0.45;
/** Ground speed at which the run clip plays at normal speed without foot sliding. */
const RUN_CLIP_SPEED = 5.5;
/** Longest attack pose, so arms return to running soon after the hit. */
const ATTACK_POSE_TIME = 0.6;
const CORPSE_TIME = 1.4;
const SINK_TIME = 0.8;

export type Team = 'player' | 'enemy';

/** What a unit wants to do this frame. Comes from the player's input or, later, a bot. */
export interface Intent {
  /** Length 0 to 1. */
  move: Vec2;
  /** Unit-length direction to the target. */
  aim: Vec2;
  attack: boolean;
}

/** A character in the arena: moves, collides, attacks, takes damage and dies. */
export class Unit {
  hp: number;
  aim: Vec2;
  readonly attack: AttackState;
  private readonly inst: CharacterInstance;
  private readonly animator: Animator;
  private facingTime = 0;
  private deadTime = 0;

  constructor(
    lib: AssetLibrary,
    readonly def: UnitDef,
    readonly team: Team,
    spawn: Vec2,
    facing: Vec2,
  ) {
    this.hp = def.hp;
    this.aim = facing;
    this.attack = new AttackState(def.basic);
    this.inst = instantiateCharacter(lib, def.asset);
    this.animator = new Animator(lib, this.inst);
    this.root.scale.setScalar(def.scale);
    this.root.position.set(spawn.x, 0, spawn.z);
    this.root.rotation.y = Math.atan2(facing.x, facing.z);
    this.animator.loop(animName(def.asset, 'idle'));
  }

  get root(): THREE.Object3D {
    return this.inst.root;
  }
  get position(): THREE.Vector3 {
    return this.root.position;
  }
  get alive(): boolean {
    return this.hp > 0;
  }
  /** The body has sunk into the floor and can be removed. */
  get gone(): boolean {
    return this.deadTime > CORPSE_TIME + SINK_TIME;
  }
  get body(): Circle {
    return { x: this.position.x, z: this.position.z, r: this.def.radius };
  }

  /** Returns true on the frame its attack lands or its shot leaves. */
  update(intent: Intent, walls: readonly Box[], others: readonly Circle[], dt: number): boolean {
    if (!this.alive) {
      this.deadTime += dt;
      if (this.deadTime > CORPSE_TIME) this.position.y -= (dt / SINK_TIME) * this.def.scale;
      this.animator.update(dt);
      return false;
    }
    this.aim = intent.aim;
    if (intent.attack && this.attack.tryStart()) {
      const { animFrom, animSpeed } = this.def.basic;
      this.animator.act(COMBAT[this.def.asset.basic][0].clip, animFrom, animSpeed, ATTACK_POSE_TIME);
      this.facingTime = ATTACK_FACING_TIME;
    }
    const struck = this.attack.update(dt);
    this.facingTime = Math.max(0, this.facingTime - dt);
    this.move(intent.move, walls, others, dt);
    this.animator.update(dt);
    return struck;
  }

  takeDamage(amount: number): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    if (!this.alive) this.animator.finish(animName(this.def.asset, 'death'));
    else if (!this.animator.busy) this.animator.act(animName(this.def.asset, 'hit'), 0, 1.6);
  }

  /** Takes the unit out of the scene and frees the GPU data only it uses. */
  dispose(): void {
    this.inst.mixer.stopAllAction();
    this.inst.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    });
  }

  private move(dir: Vec2, walls: readonly Box[], others: readonly Circle[], dt: number): void {
    const { speed, radius, scale, asset } = this.def;
    const amount = Math.hypot(dir.x, dir.z);
    const wanted = { x: this.position.x + dir.x * speed * dt, z: this.position.z + dir.z * speed * dt, r: radius };
    const to = resolveCollisions(wanted, walls, others);
    this.position.x = to.x;
    this.position.z = to.z;

    const attacking = this.facingTime > 0;
    const face = attacking || amount === 0 ? this.aim : dir;
    const turnRate = attacking ? ATTACK_TURN_RATE : TURN_RATE;
    this.root.rotation.y = dampAngle(this.root.rotation.y, Math.atan2(face.x, face.z), turnRate, dt);

    if (amount === 0) {
      this.animator.loop(animName(asset, 'idle'));
      return;
    }
    // Moving away from where it faces: run the clip in reverse to step backwards.
    const back = attacking && dir.x * this.aim.x + dir.z * this.aim.z < -0.3 * amount ? -1 : 1;
    this.animator.loop(animName(asset, 'run'), (back * speed * amount) / (RUN_CLIP_SPEED * scale));
  }
}

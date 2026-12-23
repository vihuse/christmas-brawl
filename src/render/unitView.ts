import * as THREE from 'three';
import { findBone, instantiateCharacter, type AssetLibrary, type CharacterInstance } from '../assets/loader';
import { animName, BONES, COMBAT } from '../assets/manifest';
import { damp } from '../sim/movement';
import { CORPSE_TIME, type Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import { Animator } from './animator';
import { SmoothPose, type Pose } from './pose';
import { raysGeometry } from './shapes';
import { ShieldBubble } from './shieldBubble';
import { dressUnit, plainLook } from './unitMaterial';

/** Ground speed at which the run clip plays at normal speed without foot sliding. */
const RUN_CLIP_SPEED = 5.5;
/** Longest attack pose, so arms return to running soon after the hit. */
const ATTACK_POSE_TIME = 0.6;
/** The part of the Healer's special in which the arms go up. */
const RAISE = { from: 0.3, speed: 1.5, time: 0.7 };
/** Stunned units barely breathe. */
const STUNNED_IDLE_SPEED = 0.25;
/** Bodies sink into the floor at the end of their time. */
const SINK_TIME = 0.8;
const HIDE_RATE = 12;
/** Seconds a unit is white after a hit, fading out. */
const FLASH_TIME = 0.14;
/** How green a poisoned unit is, and how much that goes up and down. */
const POISONED = { least: 0.4, more: 0.25, rate: 7, fade: 8 };
/** Seconds in which a unit that comes back grows to its size, and a bit over it on the way. */
const POP_TIME = 0.35;

/** Team ring on the ground. The player's own unit also gets a filled disc. */
const RING = new THREE.RingGeometry(0.8, 0.98, 36).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(0.8, 36).rotateX(-Math.PI / 2);
const RING_HEIGHT = 0.04;
/** Golden rays around the ring of a team mate whose special is ready. They turn and breathe. The dark edge makes them read on the sand. */
const RAYS = raysGeometry(8, 1.1, 1.62);
const RAYS_EDGE = raysGeometry(8, 1.1, 1.62, 0.07);
const READY = { color: 0xffc400, edge: 0x4a2c00, turn: 1.1, beat: 5, grow: 0.07 };

/** Units of one colour share their ring's material. */
const ringMaterials = new Map<string, THREE.Material>();
function ringMaterial(color: number, opacity: number): THREE.Material {
  const key = `${color} ${opacity}`;
  const material = ringMaterials.get(key) ?? new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
  ringMaterials.set(key, material);
  return material;
}

/** Seconds to fade in a unit that comes out of hiding. */
const FADE_IN = 0.2;
/** How quickly a head grows and shrinks. */
const HEAD_RATE = 7;

/** Draws one unit. Only reads the unit, never changes it. */
export class UnitView {
  private readonly inst: CharacterInstance;
  private readonly animator: Animator;
  private readonly head: THREE.Object3D;
  /** How many times as big as normal the head is now. */
  private headSize = 1;
  private readonly bubble = new ShieldBubble();
  private readonly smooth: SmoothPose;
  private readonly look = plainLook();
  private readonly ring = new THREE.Group();
  /** Only of team mates. */
  private rays: THREE.Group | null = null;
  private raysTime = 0;
  /** Where the unit is on screen. The sim's position is up to one step ahead. Always the same object. */
  readonly pose: Pose;
  private seen = true;
  /** It lies on the floor. */
  private fallen = false;
  /** Seconds left of growing after a respawn. */
  private popLeft = 0;

  /**
   * @param own whether this is the player's unit
   * @param mate whether it is a player of the same team: then it shows when its special is ready
   */
  constructor(lib: AssetLibrary, readonly unit: Unit, teamColor: number, own: boolean, mate = false) {
    this.inst = instantiateCharacter(lib, unit.def.asset);
    this.animator = new Animator(lib, this.inst);
    this.head = findBone(this.root, BONES.head)!;
    this.smooth = new SmoothPose(unit);
    this.pose = this.smooth.at(1);
    this.root.scale.setScalar(unit.def.scale);
    dressUnit(this.root, this.look);
    this.buildRing(teamColor, own);
    if (mate) this.buildRays();
    this.root.add(this.bubble.mesh, this.ring);
    this.update(0, 1, true);
  }

  get root(): THREE.Object3D {
    return this.inst.root;
  }

  onEvent(event: SimEvent): void {
    const { asset, basic } = this.unit.def;
    if (event.type === 'hit' && event.amount > 0) this.look.uFlash.value = 1;
    if (event.type === 'attack') {
      this.animator.act(COMBAT[asset.basic][0].clip, basic.animFrom, basic.animSpeed * this.unit.status.attackRate, ATTACK_POSE_TIME);
    } else if (event.type === 'skill' && asset.skill === 'aim_shoot_2h') {
      this.animator.act(COMBAT.aim_shoot_2h[0].clip, 0, 1, 1);
    } else if (event.type === 'skill' && asset.skill === 'spellcast_area') {
      this.animator.act(COMBAT.spellcast_area[0].clip, RAISE.from, RAISE.speed, RAISE.time);
    } else if (event.type === 'skillLanded' && asset.skill === 'aim_shoot_2h') {
      const [, shoot] = COMBAT.aim_shoot_2h;
      this.animator.act(shoot.clip, shoot.from, 1, ATTACK_POSE_TIME);
    } else if (event.type === 'hit' && !this.animator.busy) {
      this.animator.act(animName(asset, 'hit'), 0, 1.6);
    } else if (event.type === 'death') {
      this.fallen = true;
      this.animator.finish(animName(asset, 'death'));
    } else if (event.type === 'respawn') {
      this.fallen = false;
      this.animator.restart();
      this.smooth.reset(this.unit);
      this.popLeft = POP_TIME;
      this.look.uFlash.value = 1;
    } else if (event.type === 'appear') {
      this.fallen = false;
      this.animator.whole(animName(asset, 'spawn'));
      this.smooth.reset(this.unit);
    }
  }

  /** The body is gone. The view stays, for when the unit comes back: making a new one would stutter. */
  hide(): void {
    this.root.visible = false;
  }

  /** Call after every sim step. */
  step(): void {
    this.smooth.step(this.unit);
  }

  /**
   * @param alpha how far the screen is between the last two sim steps
   * @param seen false for enemies that the player's team cannot see
   * @param headSize how many times as big as normal the head should be
   */
  update(dt: number, alpha: number, seen: boolean, headSize = 1): void {
    const { unit } = this;
    const { asset, speed, scale } = unit.def;
    // Out of hiding it appears where it is, instead of sliding there from where it was last seen.
    if (seen && !this.seen) {
      this.smooth.reset(unit);
      this.look.uShow.value = 0;
    }
    this.seen = seen;
    this.look.uShow.value = Math.min(1, this.look.uShow.value + dt / FADE_IN);
    this.smooth.at(alpha);
    const sunk = Math.max(0, unit.deadTime - (CORPSE_TIME - SINK_TIME)) / SINK_TIME;
    this.root.position.set(this.pose.x, -sunk * scale, this.pose.z);
    this.root.rotation.y = this.pose.facing;
    if (this.popLeft > 0) {
      this.popLeft = Math.max(0, this.popLeft - dt);
      const t = 1 - this.popLeft / POP_TIME;
      this.root.scale.setScalar(scale * (t + 0.8 * Math.sin(Math.PI * t) * t));
    }
    this.root.visible = seen;
    this.ring.visible = unit.alive;
    if (this.rays) {
      this.rays.visible = unit.skillReady;
      this.raysTime += dt;
      this.rays.rotation.y = this.raysTime * READY.turn;
      this.rays.scale.setScalar(1 + READY.grow * Math.sin(this.raysTime * READY.beat));
    }
    if (unit.alive) {
      // Nobody saw it rise: online, a skeleton that rose in a bush comes out of it.
      if (this.fallen) this.animator.restart();
      this.fallen = false;
      const shielded = unit.status.has('shield');
      const pose = shielded && asset.skill === 'block' ? COMBAT.block[0].clip : undefined;
      if (unit.gait === 0) this.animator.loop(animName(asset, 'idle'), unit.status.canAct ? 1 : STUNNED_IDLE_SPEED, pose);
      else this.animator.loop(animName(asset, 'run'), (unit.gait * speed) / (RUN_CLIP_SPEED * scale), pose);
    }
    this.animator.update(dt);
    // After the animation, which may set it too.
    this.headSize += (headSize - this.headSize) * damp(HEAD_RATE, dt);
    this.head.scale.setScalar(this.headSize);
    const spawn = unit.alive ? unit.status.left('spawnShield') : 0;
    // That of a new skeleton is only a glow, see `Vfx.status`.
    const shield = unit.alive && unit.kind.player ? unit.status.left('shield') : 0;
    this.bubble.update(spawn || shield, spawn > 0, dt);
    const { uHidden, uFlash, uPoison } = this.look;
    const poison = unit.status.left('poison');
    const green = poison > 0 && unit.alive ? POISONED.least + POISONED.more * Math.sin(poison * POISONED.rate) : 0;
    uPoison.value += (green - uPoison.value) * damp(POISONED.fade, dt);
    uHidden.value += ((unit.bush && unit.alive ? 1 : 0) - uHidden.value) * damp(HIDE_RATE, dt);
    uFlash.value = Math.max(0, uFlash.value - dt / FLASH_TIME);
  }

  /**
   * Frees the GPU data only this unit uses. Its materials have none, and disposing
   * the last one would drop the shader, which then stutters in the next match.
   */
  dispose(): void {
    this.inst.mixer.stopAllAction();
    this.inst.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    });
  }

  private buildRing(color: number, own: boolean): void {
    this.ring.add(new THREE.Mesh(RING, ringMaterial(color, 0.95)));
    if (own) this.ring.add(new THREE.Mesh(DISC, ringMaterial(color, 0.35)));
    this.ring.position.y = RING_HEIGHT;
  }

  private buildRays(): void {
    this.rays = new THREE.Group();
    const gold = new THREE.Mesh(RAYS, ringMaterial(READY.color, 1));
    // Drawn over its edge, which lies a bit lower.
    gold.position.y = 0.01;
    this.rays.add(new THREE.Mesh(RAYS_EDGE, ringMaterial(READY.edge, 0.85)), gold);
    this.ring.add(this.rays);
  }
}

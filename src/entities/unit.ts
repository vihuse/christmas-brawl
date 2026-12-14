import * as THREE from 'three';
import { getClip, instantiateCharacter, type AssetLibrary, type CharacterInstance } from '../assets/loader';
import { animName, type AnimKey, type CharacterAsset } from '../assets/manifest';
import { ARENA, COVER } from '../data/arena';
import { dampAngle, resolveCollisions, type Vec2 } from '../systems/movement';

const FADE = 0.15;
const TURN_RATE = 14;
/** Ground speed at which the run clip plays at normal speed without foot sliding. */
const RUN_CLIP_SPEED = 5.5;

export interface UnitStats {
  speed: number;
  radius: number;
}

/** A character in the arena: moves, collides, and plays idle or run. */
export class Unit {
  private readonly inst: CharacterInstance;
  private readonly actions = new Map<AnimKey, THREE.AnimationAction>();
  private current?: AnimKey;

  constructor(
    private readonly lib: AssetLibrary,
    private readonly asset: CharacterAsset,
    readonly stats: UnitStats,
    spawn: Vec2,
  ) {
    this.inst = instantiateCharacter(lib, asset);
    this.root.position.set(spawn.x, 0, spawn.z);
    this.root.rotation.y = Math.PI; // face away from the camera, into the arena
    this.play('idle');
  }

  get root(): THREE.Object3D {
    return this.inst.root;
  }
  get position(): THREE.Vector3 {
    return this.root.position;
  }

  play(key: AnimKey): void {
    if (key === this.current) return;
    const next = this.action(key);
    next.reset().play();
    if (this.current) this.action(this.current).crossFadeTo(next, FADE, false);
    this.current = key;
  }

  /** @param dir movement direction, length 0 to 1 */
  update(dir: Vec2, dt: number): void {
    const { speed, radius } = this.stats;
    const amount = Math.hypot(dir.x, dir.z);
    if (amount > 0) {
      const moved = resolveCollisions(
        { x: this.position.x + dir.x * speed * dt, z: this.position.z + dir.z * speed * dt, r: radius },
        COVER,
        ARENA.halfWidth,
        ARENA.halfDepth,
      );
      this.position.x = moved.x;
      this.position.z = moved.z;
      this.root.rotation.y = dampAngle(this.root.rotation.y, Math.atan2(dir.x, dir.z), TURN_RATE, dt);
      this.play('run');
      this.action('run').setEffectiveTimeScale((speed * amount) / RUN_CLIP_SPEED);
    } else {
      this.play('idle');
    }
    this.inst.mixer.update(dt);
  }

  private action(key: AnimKey): THREE.AnimationAction {
    let a = this.actions.get(key);
    if (!a) {
      a = this.inst.mixer.clipAction(getClip(this.lib, animName(this.asset, key)));
      this.actions.set(key, a);
    }
    return a;
  }
}

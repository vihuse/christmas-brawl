import * as THREE from 'three';
import { instantiateCharacter, type AssetLibrary, type CharacterInstance } from '../assets/loader';
import { animName, COMBAT } from '../assets/manifest';
import { damp } from '../sim/movement';
import { CORPSE_TIME, type Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import { Animator } from './animator';
import { ShieldBubble } from './shieldBubble';

/** Ground speed at which the run clip plays at normal speed without foot sliding. */
const RUN_CLIP_SPEED = 5.5;
/** Longest attack pose, so arms return to running soon after the hit. */
const ATTACK_POSE_TIME = 0.6;
/** Stunned units barely breathe. */
const STUNNED_IDLE_SPEED = 0.25;
/** Bodies sink into the floor at the end of their time. */
const SINK_TIME = 0.8;

/** Look of a unit inside a bush: see-through and darker green. */
const HIDDEN_OPACITY = 0.6;
const HIDDEN_TINT = new THREE.Color(0.5, 0.68, 0.5);
const WHITE = new THREE.Color(1, 1, 1);
const FADE_RATE = 12;

/** Draws one unit. Only reads the unit, never changes it. */
export class UnitView {
  private readonly inst: CharacterInstance;
  private readonly animator: Animator;
  private readonly bubble = new ShieldBubble();
  private readonly materials: { material: THREE.MeshLambertMaterial; color: THREE.Color }[] = [];
  /** 0 in the open, 1 fully blended into a bush. */
  private hidden = 0;

  constructor(lib: AssetLibrary, readonly unit: Unit) {
    this.inst = instantiateCharacter(lib, unit.def.asset);
    this.animator = new Animator(lib, this.inst);
    this.root.scale.setScalar(unit.def.scale);
    this.ownMaterials();
    this.root.add(this.bubble.mesh);
    this.update(0);
  }

  get root(): THREE.Object3D {
    return this.inst.root;
  }

  onEvent(event: SimEvent): void {
    const { asset, basic } = this.unit.def;
    if (event.type === 'attack') {
      this.animator.act(COMBAT[asset.basic][0].clip, basic.animFrom, basic.animSpeed, ATTACK_POSE_TIME);
    } else if (event.type === 'skill' && asset.skill === 'aim_shoot_2h') {
      this.animator.act(COMBAT.aim_shoot_2h[0].clip, 0, 1, 1);
    } else if (event.type === 'skillLanded' && asset.skill === 'aim_shoot_2h') {
      const [, shoot] = COMBAT.aim_shoot_2h;
      this.animator.act(shoot.clip, shoot.from, 1, ATTACK_POSE_TIME);
    } else if (event.type === 'hit' && !this.animator.busy) {
      this.animator.act(animName(asset, 'hit'), 0, 1.6);
    } else if (event.type === 'death') {
      this.animator.finish(animName(asset, 'death'));
    }
  }

  update(dt: number): void {
    const { unit } = this;
    const { asset, speed, scale } = unit.def;
    const sunk = Math.max(0, unit.deadTime - (CORPSE_TIME - SINK_TIME)) / SINK_TIME;
    this.root.position.set(unit.x, -sunk * scale, unit.z);
    this.root.rotation.y = unit.facing;
    if (unit.alive) {
      const shielded = unit.status.has('shield');
      const pose = shielded && asset.skill === 'block' ? COMBAT.block[0].clip : undefined;
      if (unit.gait === 0) this.animator.loop(animName(asset, 'idle'), unit.status.canAct ? 1 : STUNNED_IDLE_SPEED, pose);
      else this.animator.loop(animName(asset, 'run'), (unit.gait * speed) / (RUN_CLIP_SPEED * scale), pose);
    }
    this.animator.update(dt);
    this.bubble.update(unit.alive ? unit.status.left('shield') : 0, dt);
    this.blend(unit.bush && unit.alive ? 1 : 0, dt);
  }

  /** Frees the GPU data only this unit uses. */
  dispose(): void {
    this.inst.mixer.stopAllAction();
    this.inst.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    this.materials.forEach((m) => m.material.dispose());
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    });
  }

  /** Own copies, so one unit can fade alone. Lambert is much cheaper on phones than the originals. */
  private ownMaterials(): void {
    const copies = new Map<THREE.Material, THREE.MeshLambertMaterial>();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material as THREE.MeshStandardMaterial;
      let copy = copies.get(source);
      if (!copy) {
        // Always 'transparent': switching it later would compile a new shader mid-match.
        copy = new THREE.MeshLambertMaterial({
          map: source.map,
          color: source.color,
          side: source.side,
          transparent: true,
        });
        copies.set(source, copy);
        this.materials.push({ material: copy, color: source.color.clone() });
      }
      mesh.material = copy;
    });
  }

  private blend(target: number, dt: number): void {
    if (this.hidden === target) return;
    this.hidden += (target - this.hidden) * damp(FADE_RATE, dt);
    if (Math.abs(target - this.hidden) < 0.01) this.hidden = target;
    const tint = WHITE.clone().lerp(HIDDEN_TINT, this.hidden);
    for (const { material, color } of this.materials) {
      material.opacity = 1 + (HIDDEN_OPACITY - 1) * this.hidden;
      material.color.copy(color).multiply(tint);
    }
  }
}

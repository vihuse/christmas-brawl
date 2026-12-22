import * as THREE from 'three';
import { getClip, type AssetLibrary, type CharacterInstance } from '../assets/loader';

const FADE = 0.12;
const UPPER_BODY = /^(spine|chest|head|upperarm|lowerarm|wrist|hand|handslot)/;

type Part = 'lower' | 'upper' | 'action';
const partCache = new WeakMap<THREE.AnimationClip, Partial<Record<Part, THREE.AnimationClip>>>();

/**
 * One half of a clip, so legs can run while arms attack.
 * 'action' is the upper half of an attack. Attack clips also turn the hips (the
 * crossbow stance by about 45 degrees); the legs no longer do that, so the turn
 * is added to the spine instead. Without it, shots would point sideways.
 */
function clipPart(clip: THREE.AnimationClip, part: Part): THREE.AnimationClip {
  const parts = partCache.get(clip) ?? {};
  partCache.set(clip, parts);
  return (parts[part] ??= makePart(clip, part));
}

function makePart(clip: THREE.AnimationClip, part: Part): THREE.AnimationClip {
  let tracks = clip.tracks.filter((t) => UPPER_BODY.test(t.name) === (part !== 'lower'));
  const hips = clip.tracks.find((t) => t.name === 'hips.quaternion');
  if (part === 'action' && hips) {
    tracks = tracks.map((t) => (t.name === 'spine.quaternion' ? multiplyTracks(hips, t) : t));
  }
  return new THREE.AnimationClip(`${clip.name}:${part}`, clip.duration, tracks);
}

/** A rotation track equal to parent * child at every key. */
function multiplyTracks(parent: THREE.KeyframeTrack, child: THREE.KeyframeTrack): THREE.KeyframeTrack {
  const times = parent.times.length > child.times.length ? parent.times : child.times;
  const parentAt = rotationSampler(parent);
  const childAt = rotationSampler(child);
  const values = [...times].flatMap((t) => parentAt(t).multiply(childAt(t)).toArray());
  return new THREE.QuaternionKeyframeTrack(child.name, [...times], values);
}

function rotationSampler(track: THREE.KeyframeTrack): (t: number) => THREE.Quaternion {
  const buffer = new Float32Array(4);
  const curve = new THREE.QuaternionLinearInterpolant(track.times, track.values, 4, buffer);
  return (t) => {
    curve.evaluate(t);
    return new THREE.Quaternion(buffer[0], buffer[1], buffer[2], buffer[3]);
  };
}

/** Fades between actions, keeping the weights at 1 in total so no bind pose shows. */
class Layer {
  private readonly fades: { action: THREE.AnimationAction; weight: number }[] = [];
  private current?: THREE.AnimationAction;

  play(action: THREE.AnimationAction): void {
    if (action === this.current) return;
    if (!this.fades.some((f) => f.action === action)) this.fades.push({ action, weight: this.current ? 0 : 1 });
    this.current = action;
    action.play();
  }

  update(dt: number): void {
    let total = 0;
    for (let i = this.fades.length - 1; i >= 0; i--) {
      const fade = this.fades[i];
      const isCurrent = fade.action === this.current;
      fade.weight = THREE.MathUtils.clamp(fade.weight + (isCurrent ? dt : -dt) / FADE, 0, 1);
      if (fade.weight === 0 && !isCurrent) {
        fade.action.stop();
        this.fades.splice(i, 1);
      }
      total += fade.weight;
    }
    for (const { action, weight } of this.fades) action.setEffectiveWeight(total > 0 ? weight / total : 1);
  }

  clear(): void {
    this.fades.length = 0;
    this.current = undefined;
  }
}

/** Plays locomotion on the whole body and attacks on the upper body only. */
export class Animator {
  private readonly lower = new Layer();
  private readonly upper = new Layer();
  private base = '';
  private actionLeft = 0;
  /** Seconds left of a whole-body clip, such as rising out of the floor. */
  private wholeLeft = 0;

  constructor(
    private readonly lib: AssetLibrary,
    private readonly inst: CharacterInstance,
  ) {}

  get busy(): boolean {
    return this.actionLeft > 0;
  }

  /**
   * Looping whole-body clip: idle or run.
   * @param pose clip the upper body loops instead, such as blocking
   */
  loop(name: string, speed = 1, pose?: string): void {
    if (this.wholeLeft > 0) return;
    const legs = this.part(name, 'lower');
    const arms = pose ? this.part(pose, 'action') : this.part(name, 'upper');
    if (name !== this.base) {
      this.base = name;
      this.lower.play(legs);
    }
    if (!this.busy) {
      this.upper.play(arms);
      if (!pose) arms.time = legs.time; // arms and legs stay in step after an attack
    }
    legs.setEffectiveTimeScale(speed);
    arms.setEffectiveTimeScale(pose ? 1 : speed);
  }

  /** One-shot upper-body clip: attack or hit. Restarts if it is already playing. */
  act(name: string, from = 0, speed = 1, maxTime = Infinity): void {
    if (this.wholeLeft > 0) this.restart();
    const action = this.part(name, 'action');
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.time = from;
    action.setEffectiveTimeScale(speed);
    action.play();
    this.upper.play(action);
    this.actionLeft = Math.min((action.getClip().duration - from) / speed - FADE, maxTime);
  }

  /** Whole-body clip that plays once, unless an attack comes. Then idle and run go on. */
  whole(name: string): void {
    this.finish(name);
    this.actionLeft = 0;
    this.wholeLeft = getClip(this.lib, name).duration;
  }

  /** Final whole-body clip that freezes on its last pose. */
  finish(name: string): void {
    this.wholeLeft = 0;
    this.inst.mixer.stopAllAction();
    this.lower.clear();
    this.upper.clear();
    this.actionLeft = Infinity;
    const action = this.inst.mixer.clipAction(getClip(this.lib, name)).reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
  }

  /** Back on its feet after `finish`. */
  restart(): void {
    this.inst.mixer.stopAllAction();
    this.lower.clear();
    this.upper.clear();
    this.base = '';
    this.actionLeft = this.wholeLeft = 0;
  }

  update(dt: number): void {
    if (this.wholeLeft > 0 && (this.wholeLeft -= dt) <= 0) this.restart();
    this.actionLeft = Math.max(0, this.actionLeft - dt);
    this.lower.update(dt);
    this.upper.update(dt);
    this.inst.mixer.update(dt);
  }

  private part(name: string, part: Part): THREE.AnimationAction {
    return this.inst.mixer.clipAction(clipPart(getClip(this.lib, name), part));
  }
}

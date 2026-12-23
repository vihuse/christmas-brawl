import { aimReach, basicAim, type AimShape, type UnitDef } from '../data/types';
import type { AimPreview } from '../render/aimIndicator';
import type { ScreenPoint } from '../render/camera';
import type { Vec2 } from '../sim/collision';
import { autoAim, boxInReach, meleeAssist } from '../sim/targeting';
import { IDLE, type Intent, type Unit } from '../sim/unit';
import type { WorldView } from '../sim/world';
import { KeyboardMouse } from './keyboardMouse';
import type { Holder } from './skillPress';
import type { Release, StickVector } from './stick';
import { TouchControls, type Slot } from './touch';

/** What the screen shows of the player's input. The sim only gets the Intent. */
export interface InputFrame {
  /** Where the camera should lean. Only the mouse uses it; on touch, aiming shifts the camera. */
  look: ScreenPoint;
  aiming: AimPreview | null;
  /** What holds the special while it is aimed on a computer, null otherwise and on touch. */
  heldBy: Holder | null;
}

const CENTRE: ScreenPoint = { x: 0, y: 0 };
const NOTHING: InputFrame = { look: CENTRE, aiming: null, heldBy: null };

/** Screen directions map straight to the ground: right is +x, down is +z. Null without a direction. */
function toDirection(v: StickVector): Vec2 | null {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-6) return null;
  return { x: v.x / len, z: v.y / len };
}

/** How far a spot skill can be cast; 0 for shapes that start at the unit. */
const castRange = (shape: AimShape) => (shape.kind === 'circle' ? shape.castRange : 0);

/** A tap, and the middle of the stick, put it around the unit itself. */
const isOnSelf = (shape?: AimShape) => shape?.kind === 'circle' && shape.tapOnSelf === true;

type AimPoint = (cursor: ScreenPoint) => Vec2 | null;

/**
 * Turns touch or keyboard and mouse into the same Intent. The last device used
 * wins. Call frame() once per frame and intent() once per sim step: taps and
 * releases wait until a step takes them, so none gets lost between frames.
 */
export class Controls {
  private readonly keys: KeyboardMouse;
  private readonly touch: TouchControls;
  private shapes: Record<Slot, AimShape | undefined> | null = null;
  private touchMode = false;

  /** @param forceTouch shows the touch sticks on a computer too, usable with the mouse */
  constructor(surface: HTMLElement, overlay: HTMLElement, forceTouch: boolean) {
    this.setTouchMode(forceTouch || matchMedia('(pointer: coarse)').matches);
    const onPointer = (e: PointerEvent) => this.setTouchMode(forceTouch || e.pointerType !== 'mouse');
    // Capture, so the sticks are already visible when they handle the first touch.
    window.addEventListener('pointerdown', onPointer, { capture: true });
    window.addEventListener('pointermove', onPointer, { capture: true });
    this.keys = new KeyboardMouse(surface);
    this.touch = new TouchControls(overlay, forceTouch);
    this.play(null);
  }

  /** Starts listening for a champion, or stops with null: in menus and after death. */
  play(champion: UnitDef | null): void {
    this.shapes = champion && { attack: basicAim(champion.basic), skill: champion.skill?.aim };
    this.keys.reset();
    this.touch.enabled = champion !== null;
    this.touch.skillMiddleAims = isOnSelf(this.shapes?.skill);
  }

  get isTouch(): boolean {
    return this.touchMode;
  }

  /** @param aimPoint world point under a cursor */
  frame(player: Unit, aimPoint: AimPoint): InputFrame {
    const { shapes } = this;
    if (!shapes) return NOTHING;
    this.touch.skillReady = this.keys.skill.ready = player.skillReady;
    if (!this.touchMode) {
      const shape = shapes.skill;
      if (!this.keys.skill.held || !shape) return { look: this.keys.cursor, aiming: null, heldBy: null };
      const { aim, reach } = this.mouseAim(player, aimPoint);
      return { look: this.keys.cursor, aiming: { slot: 'skill', shape, dir: aim ?? player.forward, reach }, heldBy: this.keys.skill.heldBy };
    }
    this.touch.update();
    const stick = this.touch.aiming;
    const shape = stick && shapes[stick.slot];
    if (!stick || !shape) return NOTHING;
    const { slot, value } = stick;
    return { look: CENTRE, aiming: { slot, shape, dir: toDirection(value) ?? player.forward, reach: Math.hypot(value.x, value.y) }, heldBy: null };
  }

  intent(world: WorldView, player: Unit, aimPoint: AimPoint): Intent {
    if (!this.shapes) return IDLE;
    const { keys, touch } = this;
    if (!this.touchMode) {
      const skill = keys.skill.take();
      const aim = skill === 'tap' && isOnSelf(this.shapes.skill) ? { aim: null, reach: 0 } : this.mouseAim(player, aimPoint);
      const intent = { move: keys.move(), ...aim, attack: keys.takeAttack(), skill: skill !== null };
      const { basic } = player.def;
      // Mouse only. An Intent has a single aim, and a skill in the same step needs the exact one.
      if (intent.attack && !intent.skill && basic.kind === 'melee') {
        intent.aim = meleeAssist(player, intent.aim ?? player.forward, basic.range, world.units, world.solids, world.locate) ?? intent.aim;
      }
      return intent;
    }
    const { moveVector, aiming } = touch;
    const intent: Intent = {
      ...IDLE,
      move: moveVector.x || moveVector.y ? { x: moveVector.x, z: moveVector.y } : keys.move(),
      aim: aiming ? toDirection(aiming.value) : null,
    };
    // One release per step, because an Intent has a single aim. The other waits one step.
    for (const slot of ['skill', 'attack'] as const) {
      const release = touch.take(slot);
      if (release) return { ...intent, [slot]: true, ...this.resolve(release, world, player, slot, this.shapes[slot]) };
    }
    return intent;
  }

  private setTouchMode(on: boolean): void {
    if (on === this.touchMode) return;
    this.touchMode = on;
    document.body.classList.toggle('touch', on);
  }

  private mouseAim(player: Unit, aimPoint: AimPoint): Pick<Intent, 'aim' | 'reach'> {
    const point = aimPoint(this.keys.cursor);
    const dx = (point?.x ?? player.x) - player.x;
    const dz = (point?.z ?? player.z) - player.z;
    const distance = Math.hypot(dx, dz);
    const range = this.shapes?.skill ? castRange(this.shapes.skill) : 0;
    return {
      aim: distance > 0.1 ? { x: dx / distance, z: dz / distance } : null,
      reach: range ? Math.min(1, distance / range) : 0,
    };
  }

  /** A tap aims at the nearest visible enemy, or straight ahead if there is none, or at the unit itself if its special says so. An attack that reaches no enemy goes for a box. */
  private resolve(release: Release, world: WorldView, player: Unit, slot: 'attack' | 'skill', shape?: AimShape): Pick<Intent, 'aim' | 'reach'> {
    if (release.kind === 'aimed') {
      return { aim: toDirection(release.value), reach: Math.hypot(release.value.x, release.value.y) };
    }
    if (isOnSelf(shape)) return { aim: null, reach: 0 };
    const target = autoAim(player, world.units, world.solids, world.locate);
    const reach = shape ? aimReach(shape) : 0;
    if (slot === 'attack' && (!target || target.distance > reach + 1)) {
      const box = boxInReach(player, reach, world.arena);
      if (box) return { aim: box, reach: 0 };
    }
    const range = shape ? castRange(shape) : 0;
    return { aim: target?.dir ?? null, reach: target && range ? Math.min(1, target.distance / range) : 0 };
  }
}

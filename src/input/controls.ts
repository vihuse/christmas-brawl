import { basicAim, type AimShape, type UnitDef } from '../data/types';
import type { AimPreview } from '../render/aimIndicator';
import type { ScreenPoint } from '../render/camera';
import type { Vec2 } from '../sim/collision';
import { autoAim } from '../sim/targeting';
import type { Intent, Unit } from '../sim/unit';
import type { World } from '../sim/world';
import { KeyboardMouse } from './keyboardMouse';
import type { Release, StickVector } from './stick';
import { TouchControls, type Slot } from './touch';

/** One frame of player input: the Intent for the sim, the rest only for the screen. */
export interface InputFrame {
  intent: Intent;
  /** Where the camera should lean. Only the mouse uses it; on touch, aiming shifts the camera. */
  look: ScreenPoint;
  aiming: AimPreview | null;
}

const CENTRE: ScreenPoint = { x: 0, y: 0 };

/** Screen directions map straight to the ground: right is +x, down is +z. */
function toDirection(v: StickVector): Vec2 {
  const len = Math.hypot(v.x, v.y);
  return { x: v.x / len, z: v.y / len };
}

/** How far a spot skill can be cast; 0 for shapes that start at the unit. */
const castRange = (shape: AimShape) => (shape.kind === 'circle' ? shape.castRange : 0);

/** Turns touch or keyboard and mouse into the same Intent. The last device used wins. */
export class Controls {
  private readonly keys: KeyboardMouse;
  private readonly touch: TouchControls;
  private readonly shapes: Record<Slot, AimShape | undefined>;
  private touchMode = false;

  /** @param forceTouch shows the touch sticks on a computer too, usable with the mouse */
  constructor(surface: HTMLElement, overlay: HTMLElement, champion: UnitDef, forceTouch: boolean) {
    this.shapes = { attack: basicAim(champion.basic), skill: champion.skill?.aim };
    this.setTouchMode(forceTouch || matchMedia('(pointer: coarse)').matches);
    const onPointer = (e: PointerEvent) => this.setTouchMode(forceTouch || e.pointerType !== 'mouse');
    // Capture, so the sticks are already visible when they handle the first touch.
    window.addEventListener('pointerdown', onPointer, { capture: true });
    window.addEventListener('pointermove', onPointer, { capture: true });
    this.keys = new KeyboardMouse(surface);
    this.touch = new TouchControls(overlay, forceTouch);
  }

  get isTouch(): boolean {
    return this.touchMode;
  }

  /** @param aimPoint world point under a cursor */
  read(world: World, aimPoint: (cursor: ScreenPoint) => Vec2 | null): InputFrame {
    const { player } = world;
    if (player.def.skill) this.touch.showCooldown(player.skillCooldown, player.def.skill.cooldown);
    return this.touchMode ? this.readTouch(world) : this.readMouse(player, aimPoint);
  }

  takeRestart(): boolean {
    return this.keys.takeRestart();
  }

  private setTouchMode(on: boolean): void {
    if (on === this.touchMode) return;
    this.touchMode = on;
    document.body.classList.toggle('touch', on);
  }

  private readMouse(player: Unit, aimPoint: (cursor: ScreenPoint) => Vec2 | null): InputFrame {
    const { keys } = this;
    const point = aimPoint(keys.cursor);
    const dx = (point?.x ?? player.x) - player.x;
    const dz = (point?.z ?? player.z) - player.z;
    const distance = Math.hypot(dx, dz);
    const aim = distance > 0.1 ? { x: dx / distance, z: dz / distance } : null;
    const shape = this.shapes.skill;
    const reach = shape && castRange(shape) ? Math.min(1, distance / castRange(shape)) : 0;
    return {
      intent: { move: keys.move(), aim, reach, attack: keys.takeAttack(), skill: keys.takeSkill() },
      look: keys.cursor,
      aiming: keys.skillHeld && shape ? { slot: 'skill', shape, dir: aim ?? player.forward, reach } : null,
    };
  }

  private readTouch(world: World): InputFrame {
    const { moveVector, aiming } = this.touch;
    const keyMove = this.keys.move();
    const intent: Intent = {
      move: moveVector.x || moveVector.y ? { x: moveVector.x, z: moveVector.y } : keyMove,
      aim: aiming ? toDirection(aiming.value) : null,
      reach: 0,
      attack: false,
      skill: false,
    };
    const frame: InputFrame = { intent, look: CENTRE, aiming: null };
    if (aiming) {
      const { slot, value } = aiming;
      const shape = this.shapes[slot];
      if (shape) frame.aiming = { slot, shape, dir: intent.aim!, reach: Math.hypot(value.x, value.y) };
    }
    // One release per step, because an Intent has a single aim. The other waits one frame.
    for (const slot of ['skill', 'attack'] as const) {
      const release = this.touch.take(slot);
      if (!release) continue;
      intent[slot] = true;
      Object.assign(intent, this.resolve(release, world, slot));
      break;
    }
    return frame;
  }

  /** A tap aims at the nearest visible enemy, or straight ahead if there is none. */
  private resolve(release: Release, world: World, slot: Slot): Pick<Intent, 'aim' | 'reach'> {
    if (release.kind === 'aimed') {
      return { aim: toDirection(release.value), reach: Math.hypot(release.value.x, release.value.y) };
    }
    const target = autoAim(world.player, world.units, world.solids);
    const shape = this.shapes[slot];
    const range = shape ? castRange(shape) : 0;
    return { aim: target?.dir ?? null, reach: target && range ? Math.min(1, target.distance / range) : 0 };
  }
}

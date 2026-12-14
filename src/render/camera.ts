import * as THREE from 'three';
import type { Vec2 } from '../sim/collision';
import { damp } from '../sim/movement';
import { AIM_CAMERA, CAMERA, SHAKE } from './config';
import { frameAim, halfWidthAt } from './framing';

/** A point on the screen from -1 to 1 on both axes, y up. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** The attack or skill being aimed. */
export interface CameraAim {
  slot: 'attack' | 'skill';
  dir: Vec2;
  range: number;
}

const TILT = THREE.MathUtils.degToRad(CAMERA.tiltDeg);
const OFFSET = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)).multiplyScalar(CAMERA.distance);
/** Covers 95% of the way in the shift time. */
const SHIFT_RATE = 3 / AIM_CAMERA.shiftTime;

const { clamp } = THREE.MathUtils;

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 120);
  /** Follows the player. */
  private readonly base: Vec2 = { x: 0, z: 0 };
  /** Added on top while aiming. */
  private readonly shift: Vec2 = { x: 0, z: 0 };
  private shakeLeft = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));

  constructor(
    start: Vec2,
    private readonly halfWidth: number,
    private readonly halfDepth: number,
  ) {
    this.follow(start, { x: 0, y: 0 }, null, Infinity);
  }

  /** @param look cursor position; stays at the centre on touch screens */
  follow(player: Vec2, look: ScreenPoint, aim: CameraAim | null, dt: number): void {
    const { base, shift } = this;
    const { aspect } = this.camera;
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, this.halfWidth + CAMERA.sideMargin - halfWidthAt(CAMERA.edgeNear, aspect));
    const x = clamp(player.x + look.x * CAMERA.lookAhead.x, -maxX, maxX);
    const z = clamp(
      player.z - look.y * CAMERA.lookAhead.z,
      -Math.max(0, this.halfDepth - CAMERA.edgeFar),
      Math.max(0, this.halfDepth - CAMERA.edgeNear),
    );
    const t = damp(CAMERA.followRate, dt);
    base.x += (x - base.x) * t;
    base.z += (z - base.z) * t;

    const wanted = aim ? this.aimShift(player, aim) : { x: 0, z: 0 };
    const s = damp(SHIFT_RATE, dt);
    shift.x += (wanted.x - shift.x) * s;
    shift.z += (wanted.z - shift.z) * s;

    const focus = new THREE.Vector3(base.x + shift.x, 0, base.z + shift.z);
    this.camera.position.copy(focus).add(OFFSET);
    this.camera.lookAt(focus);
    this.applyShake(dt);
    this.camera.updateMatrixWorld();
  }

  shake(): void {
    this.shakeLeft = SHAKE.time;
  }

  /** The world point under a screen point, on a horizontal plane at the given height. */
  pointUnder(point: ScreenPoint, height: number): Vec2 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), this.camera);
    this.plane.constant = -height;
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }

  /** How far to move so the end of the range is on screen. */
  private aimShift(player: Vec2, { slot, dir, range }: CameraAim): Vec2 {
    const { base } = this;
    const reach = range + AIM_CAMERA.margin;
    // Nothing can be hit outside the arena, so there is no need to show it.
    const target = {
      x: clamp(player.x + dir.x * reach, -this.halfWidth, this.halfWidth),
      z: clamp(player.z + dir.z * reach, -this.halfDepth, this.halfDepth),
    };
    const share = Math.hypot(target.x - player.x, target.z - player.z) / reach;
    const lean = AIM_CAMERA.lean[slot] * share;
    const start = { x: base.x + dir.x * lean, z: base.z + dir.z * lean };
    const focus = frameAim(start, player, target, this.camera.aspect);
    return { x: focus.x - base.x, z: focus.z - base.z };
  }

  private applyShake(dt: number): void {
    if (this.shakeLeft <= 0) return;
    const strength = SHAKE.size * (this.shakeLeft / SHAKE.time);
    this.camera.position.x += Math.sin(this.shakeLeft * 95) * strength;
    this.camera.position.y += Math.cos(this.shakeLeft * 77) * strength;
    this.shakeLeft -= dt;
  }
}

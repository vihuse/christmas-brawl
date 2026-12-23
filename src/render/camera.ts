import * as THREE from 'three';
import { START } from '../data/rules';
import type { Vec2 } from '../sim/collision';
import { damp } from '../sim/movement';
import type { CameraAim } from './aimHold';
import { AIM_CAMERA, CAMERA, SHAKE } from './config';
import { frameAim, halfWidthAt } from './framing';

/** A point on the screen from -1 to 1 on both axes, y up. */
export interface ScreenPoint {
  x: number;
  y: number;
}

const TILT = THREE.MathUtils.degToRad(CAMERA.tiltDeg);
const OFFSET = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)).multiplyScalar(CAMERA.distance);
/** Covers 95% of the way in the shift time. */
const SHIFT_RATE = 3 / AIM_CAMERA.shiftTime;

const NO_SHIFT: Vec2 = { x: 0, z: 0 };

const { clamp } = THREE.MathUtils;

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 120);
  /** Keeps the player clear of the sticks. */
  touch = false;
  /** Follows the player. */
  private readonly base: Vec2 = { x: 0, z: 0 };
  /** Added on top while aiming. */
  private readonly shift: Vec2 = { x: 0, z: 0 };
  private readonly focus = new THREE.Vector3();
  /** From 0 to 1: how far it is from the player to its place at the start of a match, high over the middle of the map. */
  overview = 0;
  /** On its way to another unit: where it comes from, and the seconds left. */
  private readonly from: Vec2 = { x: 0, z: 0 };
  private changeLeft = 0;
  private changeTime = CAMERA.changeTime;
  private shakeLeft = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));

  constructor(
    private readonly halfWidth: number,
    private readonly halfDepth: number,
  ) {}

  /** @param look cursor position; stays at the centre on touch screens */
  follow(player: Vec2, look: ScreenPoint, aim: CameraAim | null, dt: number): void {
    const { base, shift, touch } = this;
    const { aspect } = this.camera;
    const sideMargin = touch ? CAMERA.touch.sideMargin : CAMERA.sideMargin;
    const edgeNear = touch ? CAMERA.touch.edgeNear : CAMERA.edgeNear;
    const edgeFar = touch ? CAMERA.touch.edgeFar : CAMERA.edgeFar;
    const above = touch ? CAMERA.touch.above : 0;
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, this.halfWidth + sideMargin - halfWidthAt(edgeNear, aspect));
    const x = clamp(player.x + look.x * CAMERA.lookAhead.x, -maxX, maxX);
    const z = clamp(
      player.z + above - look.y * CAMERA.lookAhead.z,
      -Math.max(0, this.halfDepth - edgeFar),
      Math.max(0, this.halfDepth - edgeNear),
    );
    const t = damp(CAMERA.followRate, dt);
    if (this.changeLeft > 0 && Number.isFinite(dt)) {
      this.changeLeft = Math.max(0, this.changeLeft - dt);
      const way = THREE.MathUtils.smoothstep(1 - this.changeLeft / this.changeTime, 0, 1);
      base.x = this.from.x + (x - this.from.x) * way;
      base.z = this.from.z + (z - this.from.z) * way;
    } else {
      this.changeLeft = 0;
      base.x += (x - base.x) * t;
      base.z += (z - base.z) * t;
    }

    const wanted = aim ? this.aimShift(player, aim) : NO_SHIFT;
    const s = damp(SHIFT_RATE, dt);
    shift.x += (wanted.x - shift.x) * s;
    shift.z += (wanted.z - shift.z) * s;

    const near = 1 - this.overview;
    const focus = this.focus.set((base.x + shift.x) * near, 0, (base.z + shift.z) * near);
    const further = THREE.MathUtils.lerp(CAMERA.start.distance / CAMERA.distance, 1, near);
    this.camera.position.copy(OFFSET).multiplyScalar(further).add(focus);
    this.camera.lookAt(focus);
    this.applyShake(dt);
    this.camera.updateMatrixWorld();
  }

  /** @param startsIn seconds until the fight, 0 once it is on */
  open(startsIn: number): void {
    const { stays, early } = CAMERA.start;
    const glide = START.count - stays - early;
    this.overview = startsIn > 0 ? THREE.MathUtils.smootherstep((startsIn - early) / glide, 0, 1) : 0;
  }

  /** From now on it follows another unit, and gets there in this many seconds. */
  change(time = CAMERA.changeTime): void {
    this.from.x = this.base.x;
    this.from.z = this.base.z;
    this.changeLeft = this.changeTime = time;
  }

  shake(): void {
    this.shakeLeft = SHAKE.time;
  }

  /** Whether a place on the floor is well inside the screen. */
  shows({ x, z }: Vec2): boolean {
    const point = new THREE.Vector3(x, 0, z).project(this.camera);
    return Math.abs(point.x) < 0.85 && Math.abs(point.y) < 0.8;
  }

  /** The world point under a screen point, on a horizontal plane at the given height. */
  pointUnder(point: ScreenPoint, height: number): Vec2 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), this.camera);
    this.plane.constant = -height;
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }

  /** How far to move so the end of the range is on screen. */
  private aimShift(player: Vec2, { slot, from, dir, range }: CameraAim): Vec2 {
    const { base } = this;
    const reach = range + AIM_CAMERA.margin;
    // Nothing can be hit outside the arena, so there is no need to show it.
    const target = {
      x: clamp(from.x + dir.x * reach, -this.halfWidth, this.halfWidth),
      z: clamp(from.z + dir.z * reach, -this.halfDepth, this.halfDepth),
    };
    const share = Math.hypot(target.x - from.x, target.z - from.z) / reach;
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

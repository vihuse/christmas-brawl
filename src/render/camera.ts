import * as THREE from 'three';
import type { Vec2 } from '../sim/collision';
import { damp } from '../sim/movement';
import { CAMERA } from './config';

/** A point on the screen from -1 to 1 on both axes, y up. */
export interface ScreenPoint {
  x: number;
  y: number;
}

const TILT = THREE.MathUtils.degToRad(CAMERA.tiltDeg);
const OFFSET = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)).multiplyScalar(CAMERA.distance);
/** Half the view height at the arena's near edge, where the visible strip is narrowest. */
const NEAR_HALF_HEIGHT =
  (CAMERA.distance - CAMERA.edgeNear * Math.cos(TILT)) * Math.tan(THREE.MathUtils.degToRad(CAMERA.fov / 2));

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 120);
  private readonly focus = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));

  constructor(
    start: Vec2,
    private readonly halfWidth: number,
    private readonly halfDepth: number,
  ) {
    this.follow(start, { x: 0, y: 0 }, Infinity);
  }

  /** @param look where the player is aiming, as a screen direction */
  follow(target: Vec2, look: ScreenPoint, dt: number): void {
    const t = damp(CAMERA.followRate, dt);
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, this.halfWidth + CAMERA.sideMargin - NEAR_HALF_HEIGHT * this.camera.aspect);
    const x = THREE.MathUtils.clamp(target.x + look.x * CAMERA.lookAhead.x, -maxX, maxX);
    const z = THREE.MathUtils.clamp(
      target.z - look.y * CAMERA.lookAhead.z,
      -Math.max(0, this.halfDepth - CAMERA.edgeFar),
      Math.max(0, this.halfDepth - CAMERA.edgeNear),
    );
    this.focus.x += (x - this.focus.x) * t;
    this.focus.z += (z - this.focus.z) * t;
    this.camera.position.copy(this.focus).add(OFFSET);
    this.camera.lookAt(this.focus);
    this.camera.updateMatrixWorld();
  }

  /** The world point under a screen point, on a horizontal plane at the given height. */
  pointUnder(point: ScreenPoint, height: number): Vec2 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), this.camera);
    this.plane.constant = -height;
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }
}

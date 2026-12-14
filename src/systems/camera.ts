import * as THREE from 'three';
import { ARENA } from '../data/arena';
import { damp, type Vec2 } from './movement';

/** Camera position relative to the point it looks at: high and slightly behind. */
const OFFSET = new THREE.Vector3(0, 17, 10.5);
const FOLLOW_RATE = 7;
const FOV = 38;
/** How far from the centre the view may travel, so it does not show much outside the arena. */
const MAX_Z = ARENA.halfDepth - 5;
/** Half the view height at the arena's near edge, where the visible strip is narrowest. */
const NEAR_HALF_HEIGHT =
  (OFFSET.length() - ((ARENA.halfDepth - MAX_Z) * OFFSET.z) / OFFSET.length()) *
  Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Free space kept beside a unit standing at the arena's side edge. */
const SIDE_MARGIN = 1;

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 120);
  private readonly focus = new THREE.Vector3();

  constructor(start: Vec2) {
    this.follow(start, Infinity);
  }

  follow(target: Vec2, dt: number): void {
    const t = damp(FOLLOW_RATE, dt);
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, ARENA.halfWidth + SIDE_MARGIN - NEAR_HALF_HEIGHT * this.camera.aspect);
    this.focus.x += (THREE.MathUtils.clamp(target.x, -maxX, maxX) - this.focus.x) * t;
    this.focus.z += (THREE.MathUtils.clamp(target.z, -MAX_Z, MAX_Z) - this.focus.z) * t;
    this.camera.position.copy(this.focus).add(OFFSET);
    this.camera.lookAt(this.focus);
  }
}

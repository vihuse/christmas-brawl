import * as THREE from 'three';
import type { Vec2 } from './collision';
import { damp } from './movement';

/** Camera position relative to the point it looks at: high and slightly behind. */
const OFFSET = new THREE.Vector3(0, 17, 10.5);
const FOLLOW_RATE = 7;
const FOV = 38;
/** The view stops this far from the near and far edges, so it does not show much outside the arena. */
const EDGE_Z = 6;
/** Half the view height at the arena's near edge, where the visible strip is narrowest. */
const NEAR_HALF_HEIGHT =
  (OFFSET.length() - (EDGE_Z * OFFSET.z) / OFFSET.length()) * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Free space kept beside a unit standing at the arena's side edge. */
const SIDE_MARGIN = 1;

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 120);
  private readonly focus = new THREE.Vector3();

  constructor(
    start: Vec2,
    private readonly halfWidth: number,
    private readonly halfDepth: number,
  ) {
    this.follow(start, Infinity);
  }

  follow(target: Vec2, dt: number): void {
    const t = damp(FOLLOW_RATE, dt);
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, this.halfWidth + SIDE_MARGIN - NEAR_HALF_HEIGHT * this.camera.aspect);
    const maxZ = Math.max(0, this.halfDepth - EDGE_Z);
    this.focus.x += (THREE.MathUtils.clamp(target.x, -maxX, maxX) - this.focus.x) * t;
    this.focus.z += (THREE.MathUtils.clamp(target.z, -maxZ, maxZ) - this.focus.z) * t;
    this.camera.position.copy(this.focus).add(OFFSET);
    this.camera.lookAt(this.focus);
  }
}

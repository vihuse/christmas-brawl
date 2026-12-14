import * as THREE from 'three';
import type { Vec2 } from './collision';
import type { Cursor } from './input';
import { damp } from './movement';

/** Camera position relative to the point it looks at: 20 units away, tilted 55 degrees. */
const OFFSET = new THREE.Vector3(0, 16.4, 11.5);
/** How far the view shifts towards the cursor when it is at the window's edge. */
const LOOK_AHEAD = { x: 2.2, z: 1.8 };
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
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));

  constructor(
    start: Vec2,
    private readonly halfWidth: number,
    private readonly halfDepth: number,
  ) {
    this.follow(start, { x: 0, y: 0 }, Infinity);
  }

  follow(target: Vec2, cursor: Cursor, dt: number): void {
    const t = damp(FOLLOW_RATE, dt);
    // Narrow windows see less sideways, so there the view has to travel further.
    const maxX = Math.max(0, this.halfWidth + SIDE_MARGIN - NEAR_HALF_HEIGHT * this.camera.aspect);
    const maxZ = Math.max(0, this.halfDepth - EDGE_Z);
    this.focus.x += (THREE.MathUtils.clamp(target.x + cursor.x * LOOK_AHEAD.x, -maxX, maxX) - this.focus.x) * t;
    this.focus.z += (THREE.MathUtils.clamp(target.z - cursor.y * LOOK_AHEAD.z, -maxZ, maxZ) - this.focus.z) * t;
    this.camera.position.copy(this.focus).add(OFFSET);
    this.camera.lookAt(this.focus);
    this.camera.updateMatrixWorld();
  }

  /** The point under the cursor on a horizontal plane at the given height. */
  pointUnder(cursor: Cursor, height: number): Vec2 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(cursor.x, cursor.y), this.camera);
    this.plane.constant = -height;
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }
}

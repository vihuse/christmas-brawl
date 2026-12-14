import * as THREE from 'three';
import { ARENA } from '../data/arena';
import { damp, type Vec2 } from './movement';

/** Camera position relative to the point it looks at: high and slightly behind. */
const OFFSET = new THREE.Vector3(0, 17, 10.5);
const FOLLOW_RATE = 7;
/** How far from the centre the view may travel, so it does not show much outside the arena. */
const MAX_X = ARENA.halfWidth - 8;
const MAX_Z = ARENA.halfDepth - 5;

export class TopDownCamera {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 1, 120);
  private readonly focus = new THREE.Vector3();

  constructor(start: Vec2) {
    this.follow(start, Infinity);
  }

  follow(target: Vec2, dt: number): void {
    const t = damp(FOLLOW_RATE, dt);
    this.focus.x += (THREE.MathUtils.clamp(target.x, -MAX_X, MAX_X) - this.focus.x) * t;
    this.focus.z += (THREE.MathUtils.clamp(target.z, -MAX_Z, MAX_Z) - this.focus.z) * t;
    this.camera.position.copy(this.focus).add(OFFSET);
    this.camera.lookAt(this.focus);
  }
}

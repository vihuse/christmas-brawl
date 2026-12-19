// The rock that falls into the circle of a meteor. See sim/meteors.ts.
import * as THREE from 'three';
import { METEORS } from '../data/arena';
import type { Area } from '../sim/arena';
import { hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

/** Units per second that it comes down, and sideways. */
const FALL = 16;
const DRIFT = 5;

/** There is never more than one, and it is always there, so that nothing has to load during play. */
export class MeteorView {
  readonly mesh: THREE.Mesh;

  constructor() {
    const shape = new THREE.IcosahedronGeometry(METEORS.radius * 0.45, 0);
    this.mesh = new THREE.Mesh(shape, new THREE.MeshToonMaterial({ color: 0x6b4a48, emissive: 0x5a1400, gradientMap: TOON_STEPS }));
    const outline = new THREE.Mesh(hullOf(shape), outlineMaterial(0.06));
    outline.layers.set(OUTLINE_LAYER);
    this.mesh.add(outline);
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  /** @returns where it is, for its trail, or null when there is none */
  update(areas: readonly Area[]): THREE.Vector3 | null {
    const area = areas.find((a) => a.kind === 'meteor');
    this.mesh.visible = area !== undefined;
    if (!area) return null;
    const left = Math.max(0, area.left);
    this.mesh.position.set(area.x + left * DRIFT, 0.5 + left * FALL, area.z - left * DRIFT);
    this.mesh.rotation.set(left * 5, left * 3, 0);
    return this.mesh.position;
  }
}

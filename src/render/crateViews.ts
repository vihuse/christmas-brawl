// The boxes: wooden crates, and red barrels that explode. Made of simple shapes, because the
// asset packs have none.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOXES } from '../data/arena';
import type { Crate } from '../sim/arena';
import { hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

const WOOD = 0xd09452;
const BEAM = 0x8a5a2c;
const RED = 0xe0351f;
const BAND = 0x4a2320;
const FUSE = 0xffc93a;
const OUTLINE = 0.045;
/** Seconds that one takes to appear, and that it shakes after a hit. */
const APPEAR = 0.25;
const SHAKE = 0.25;

/** One part in one colour. */
function part(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  geometry.translate(x, y, z).deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(color);
  const { count } = geometry.attributes.position;
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return geometry;
}

/** 1 wide and 0.9 high. */
function crateShape(): THREE.BufferGeometry {
  const parts = [part(new THREE.BoxGeometry(0.9, 0.82, 0.9), WOOD, 0, 0.43)];
  for (const a of [-0.43, 0.43]) {
    for (const b of [-0.43, 0.43]) parts.push(part(new THREE.BoxGeometry(0.14, 0.9, 0.14), BEAM, a, 0.45, b));
    for (const y of [0.07, 0.83]) {
      parts.push(part(new THREE.BoxGeometry(0.8, 0.14, 0.12), BEAM, 0, y, a), part(new THREE.BoxGeometry(0.12, 0.14, 0.8), BEAM, a, y, 0));
    }
  }
  parts.push(part(new THREE.BoxGeometry(0.16, 0.04, 0.82), BEAM, 0, 0.85));
  return mergeGeometries(parts);
}

/** 1 wide and 1.15 high. */
function barrelShape(): THREE.BufferGeometry {
  const ring = (radius: number, height: number) => new THREE.CylinderGeometry(radius, radius, height, 14);
  return mergeGeometries([
    part(ring(0.46, 1), RED, 0, 0.5),
    part(ring(0.5, 0.12), BAND, 0, 0.22),
    part(ring(0.5, 0.12), BAND, 0, 0.78),
    part(ring(0.36, 0.06), BAND, 0, 1.01),
    part(ring(0.09, 0.2), FUSE, 0, 1.1),
  ]);
}

interface Seen {
  age: number;
  hitAgo: number;
}

/** Draws all crates of a match, two draw calls for each of the two kinds. */
export class CrateViews {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[];
  private readonly seen = new Map<number, Seen>();
  private readonly place = new THREE.Object3D();

  /** @param most how many can be there at once */
  constructor(most: number) {
    const look = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_STEPS });
    this.meshes = [crateShape(), barrelShape()].map((shape) => {
      const mesh = new THREE.InstancedMesh(shape, look, Math.max(1, most));
      const outline = new THREE.InstancedMesh(hullOf(shape), outlineMaterial(OUTLINE), Math.max(1, most));
      outline.instanceMatrix = mesh.instanceMatrix;
      outline.layers.set(OUTLINE_LAYER);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.add(outline);
      for (const m of [mesh, outline]) {
        m.frustumCulled = false;
        m.count = 0;
      }
      this.group.add(mesh);
      return mesh;
    });
  }

  clear(): void {
    this.seen.clear();
  }

  hit(id: number): void {
    const seen = this.seen.get(id);
    if (seen) seen.hitAgo = 0;
  }

  update(crates: readonly Crate[], dt: number): void {
    const counts = [0, 0];
    const { place } = this;
    for (const { id, x, z, explosive, lit } of crates) {
      let seen = this.seen.get(id);
      if (!seen) this.seen.set(id, (seen = { age: 0, hitAgo: SHAKE }));
      seen.age += dt;
      seen.hitAgo = Math.min(SHAKE, seen.hitAgo + dt);
      const shake = (1 - seen.hitAgo / SHAKE) * Math.sin(seen.hitAgo * 60) * 0.12;
      // About to explode: it swells and trembles.
      const swell = lit ? 1.12 + 0.08 * Math.sin(seen.age * 45) : 1;
      place.position.set(x + shake, 0, z);
      place.rotation.set(0, explosive ? 0 : ((id % 5) - 2) * 0.06, shake);
      place.scale.setScalar(BOXES.size * Math.min(1, seen.age / APPEAR) * swell);
      place.updateMatrix();
      const kind = explosive ? 1 : 0;
      this.meshes[kind].setMatrixAt(counts[kind]++, place.matrix);
    }
    this.meshes.forEach((mesh, kind) => {
      mesh.count = (mesh.children[0] as THREE.InstancedMesh).count = counts[kind];
      mesh.visible = counts[kind] > 0;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

import * as THREE from 'three';
import type { Vec2 } from '../sim/collision';
import { SHADED_FLOOR, SUN_DIRECTION } from './ground';

/** Just above the floor, below the rings of the units. */
const HEIGHT = 0.012;

/**
 * The shadows of rocks and bushes: one flat shape per tile, all in one draw call, so that one can
 * go with its tile. In the plain colour of shaded sand, so that two which overlap are not darker.
 */
export class CoverShadows {
  readonly mesh: THREE.Mesh;
  private readonly full: Float32Array;
  /** The vertices of each shape: its first one, and how many. */
  private readonly parts: [start: number, count: number][] = [];

  /** @param things one geometry in many places each. The shapes keep the order of their tiles */
  constructor(things: readonly THREE.InstancedMesh[]) {
    const points: number[] = [];
    const index: number[] = [];
    const matrix = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const thing of things) {
      const { position } = thing.geometry.attributes;
      for (let i = 0; i < thing.count; i++) {
        thing.getMatrixAt(i, matrix);
        const spots: Vec2[] = [];
        for (let k = 0; k < position.count; k++) {
          v.fromBufferAttribute(position, k).applyMatrix4(matrix);
          spots.push({ x: v.x - (SUN_DIRECTION.x / SUN_DIRECTION.y) * v.y, z: v.z - (SUN_DIRECTION.z / SUN_DIRECTION.y) * v.y });
        }
        const edge = hull(spots);
        const start = points.length / 3;
        for (const p of edge) points.push(p.x, HEIGHT, p.z);
        for (let k = 2; k < edge.length; k++) index.push(start, start + k, start + k - 1);
        this.parts.push([start, edge.length]);
      }
    }
    this.full = new Float32Array(points);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.full.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: SHADED_FLOOR, side: THREE.DoubleSide }));
    this.mesh.receiveShadow = true;
  }

  /** @param there for each shape, whether its tile still stands */
  show(there: readonly boolean[]): void {
    const position = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    this.parts.forEach(([start, count], i) => {
      for (let k = start * 3; k < (start + count) * 3; k++) position.array[k] = there[i] ? this.full[k] : 0;
    });
    position.needsUpdate = true;
  }
}

/** The outer points of a cloud of points, in order around it. */
function hull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const side = (all: Vec2[]) => {
    const line: Vec2[] = [];
    for (const p of all) {
      while (line.length > 1) {
        const [a, b] = line.slice(-2);
        if ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) > 1e-6) break;
        line.pop();
      }
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.reverse())];
}

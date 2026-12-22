// The boxes: wooden crates, and red barrels that explode. Made of simple shapes, because the
// asset packs have none.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOXES, type DropKind } from '../data/arena';
import type { Crate } from '../sim/arena';
import { crateState, type CrateState } from '../sim/crates';
import { CAMERA } from './config';
import { badgeGeometry, DROP_ICONS } from './dropIcons';
import { hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

const WOOD = 0xd09452;
const BEAM = 0x8a5a2c;
const RED = 0xe0351f;
const HOT = 0xff6a3a;
const BAND = 0x4a2320;
const FUSE = 0xffc93a;
/** Cracks and holes. */
const DARK = 0x2a1710;
const STATES: readonly CrateState[] = ['whole', 'cracked', 'breaking'];
const OUTLINE = 0.045;
/** Seconds that one takes to appear, and that it shakes after a hit. */
const APPEAR = 0.25;
const SHAKE = 0.25;
/** The sign that shows what is inside: its size, and its middle from that of the box, up and away from the camera. Clear of the damage on the front. */
const BADGE = { size: 1.5, up: 1.85, back: 0.35 };

/** One part in one colour. */
function part(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  geometry.translate(x, y, z).deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(color);
  const { count } = geometry.attributes.position;
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return geometry;
}

/** A plank that hangs or lies at an angle, in radians. */
const plank = (w: number, h: number, d: number, color: number, [x, y, z]: number[], [rx, ry, rz]: number[]) =>
  part(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz), color, x, y, z);

/** A jagged crack on the top, wide enough to see on a phone. */
const topCrack = (y: number, width: number) => [
  plank(0.34, 0.02, width, DARK, [-0.22, y, 0.14], [0, 0.6, 0]),
  plank(0.3, 0.02, width, DARK, [0.04, y, 0.1], [0, -0.7, 0]),
  plank(0.36, 0.02, width, DARK, [0.26, y, 0.06], [0, 0.8, 0]),
];
/** The same on the side towards the camera. */
const frontCrack = (z: number, width: number) => [
  plank(0.34, width, 0.02, DARK, [-0.14, 0.6, z], [0, 0, 0.9]),
  plank(0.3, width, 0.02, DARK, [-0.1, 0.4, z], [0, 0, -0.7]),
  plank(0.3, width, 0.02, DARK, [0.1, 0.36, z], [0, 0, 0.9]),
];

/** 1 wide and 0.9 high. Only the top and the side towards the camera show damage: no one sees the rest. */
function crateShape(state: CrateState): THREE.BufferGeometry {
  const breaking = state === 'breaking';
  const parts = [part(new THREE.BoxGeometry(0.9, 0.82, 0.9), WOOD, 0, 0.43)];
  for (const a of [-0.43, 0.43]) {
    for (const b of [-0.43, 0.43]) {
      if (!breaking || a < 0 || b < 0) parts.push(part(new THREE.BoxGeometry(0.14, 0.9, 0.14), BEAM, a, 0.45, b));
    }
    for (const y of [0.07, 0.83]) {
      const gone = state !== 'whole' && a > 0 && y > 0.5;
      if (!gone) parts.push(part(new THREE.BoxGeometry(0.8, 0.14, 0.12), BEAM, 0, y, a));
      if (!breaking || a < 0) parts.push(part(new THREE.BoxGeometry(0.12, 0.14, 0.8), BEAM, a, y, 0));
    }
  }
  if (state === 'whole') parts.push(part(new THREE.BoxGeometry(0.16, 0.04, 0.82), BEAM, 0, 0.85));
  if (state === 'cracked') {
    // The broken front beam: one half holds, the other hangs.
    parts.push(plank(0.34, 0.14, 0.12, BEAM, [-0.23, 0.83, 0.43], [0, 0, 0]), plank(0.42, 0.13, 0.1, BEAM, [0.2, 0.62, 0.5], [0, 0, -0.75]));
    parts.push(...topCrack(0.85, 0.07), ...frontCrack(0.46, 0.06));
  }
  if (breaking) {
    // A big hole in the top and front, and loose planks around it.
    parts.push(plank(0.6, 0.03, 0.56, DARK, [0.1, 0.84, 0.12], [0, 0.35, 0]), plank(0.5, 0.5, 0.03, DARK, [0.12, 0.5, 0.45], [0, 0, 0.3]));
    parts.push(plank(0.8, 0.07, 0.17, WOOD, [0.06, 0.95, 0.08], [0.1, 0.7, 0.3]), plank(0.62, 0.15, 0.08, BEAM, [0.16, 0.5, 0.52], [0, 0, 1]));
    parts.push(plank(0.7, 0.08, 0.16, WOOD, [0.6, 0.12, 0.24], [0, 1.1, 0.16]), plank(0.16, 0.8, 0.12, BEAM, [0.54, 0.4, 0.5], [0.2, 0, -0.4]));
    parts.push(...topCrack(0.87, 0.08));
  }
  return mergeGeometries(parts);
}

/** 1 wide and 1.15 high. */
function barrelShape(state: CrateState): THREE.BufferGeometry {
  const ring = (radius: number, height: number) => new THREE.CylinderGeometry(radius, radius, height, 14);
  const breaking = state === 'breaking';
  const parts = [
    part(ring(0.46, 1), breaking ? HOT : RED, 0, 0.5),
    part(ring(0.5, 0.12), BAND, 0, 0.22),
    part(ring(0.36, 0.06), BAND, 0, 1.01),
    part(ring(0.09, 0.2), FUSE, 0, 1.1),
  ];
  if (state === 'whole') parts.push(part(ring(0.5, 0.12), BAND, 0, 0.78));
  else {
    // The upper band came loose, and the cracks glow once it is nearly gone.
    parts.push(part(ring(0.5, 0.1).rotateZ(breaking ? 0.4 : 0.22), BAND, 0, 0.74));
    const cracks = [...topCrack(1.05, 0.09), ...frontCrack(0.48, breaking ? 0.11 : 0.08)];
    parts.push(...(breaking ? cracks.map((c) => part(c, FUSE)) : cracks));
  }
  return mergeGeometries(parts);
}

interface Seen {
  age: number;
  hitAgo: number;
}

/** Draws all crates of a match, two draw calls for each kind and state that is there, and one for each thing that boxes hold. */
export class CrateViews {
  readonly group = new THREE.Group();
  /** Crates in each state, then barrels in each state. */
  private readonly meshes: THREE.InstancedMesh[];
  private readonly counts: number[];
  private readonly seen = new Map<number, Seen>();
  private readonly place = new THREE.Object3D();
  private readonly badges: { kind: DropKind; mesh: THREE.InstancedMesh }[];

  /** @param most how many can be there at once */
  constructor(most: number) {
    const look = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_STEPS });
    const shapes = [...STATES.map(crateShape), ...STATES.map(barrelShape)];
    this.meshes = shapes.map((shape) => {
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
    this.counts = shapes.map(() => 0);
    const flat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.badges = (Object.keys(DROP_ICONS) as DropKind[]).map((kind) => {
      const mesh = new THREE.InstancedMesh(badgeGeometry(kind), flat, Math.max(1, most));
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return { kind, mesh };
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
    const { place, counts } = this;
    counts.fill(0);
    for (const { mesh } of this.badges) mesh.count = 0;
    for (const crate of crates) {
      const { id, x, z, explosive, lit } = crate;
      const state = crateState(crate);
      let seen = this.seen.get(id);
      if (!seen) this.seen.set(id, (seen = { age: 0, hitAgo: SHAKE }));
      seen.age += dt;
      seen.hitAgo = Math.min(SHAKE, seen.hitAgo + dt);
      // A short knock after each hit, and a steady tremble when the next one breaks it.
      const tremble = state === 'breaking' ? Math.sin(seen.age * 38) * 0.035 : 0;
      const shake = (1 - seen.hitAgo / SHAKE) * Math.sin(seen.hitAgo * 60) * 0.12 + tremble;
      // About to explode: it swells and trembles.
      const swell = lit ? 1.12 + 0.08 * Math.sin(seen.age * 45) : 1;
      place.position.set(x + shake, 0, z);
      place.rotation.set(0, explosive ? 0 : ((id % 5) - 2) * 0.06, shake);
      place.scale.setScalar(BOXES.size * Math.min(1, seen.age / APPEAR) * swell);
      place.updateMatrix();
      const kind = STATES.indexOf(state) + (explosive ? STATES.length : 0);
      this.meshes[kind].setMatrixAt(counts[kind]++, place.matrix);
      const badge = this.badges.find((b) => b.kind === crate.drop)?.mesh;
      if (!badge) continue;
      // Always turned to the camera, which never turns itself.
      place.position.set(x + shake, BADGE.up, z - BADGE.back);
      place.rotation.set(-THREE.MathUtils.degToRad(CAMERA.tiltDeg), 0, 0);
      place.scale.setScalar(BADGE.size * Math.min(1, seen.age / APPEAR));
      place.updateMatrix();
      badge.setMatrixAt(badge.count++, place.matrix);
    }
    for (const { mesh } of this.badges) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.meshes.forEach((mesh, kind) => {
      mesh.count = (mesh.children[0] as THREE.InstancedMesh).count = counts[kind];
      mesh.visible = counts[kind] > 0;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

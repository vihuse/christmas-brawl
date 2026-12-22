// The traps on the floor: jaws with teeth, made of simple shapes because the packs have none. Those of
// the own team are solid, on a blue disc. One of an enemy is a faint shape, only while it is put.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec2 } from '../sim/collision';
import type { Trap } from '../sim/traps';
import type { Team } from '../sim/unit';
import { hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

/** More at once are not drawn. */
const MOST = 32;
const METAL = 0x565066;
const TOOTH = 0xe9e4f2;
const POISON = 0x6fd62f;
const OWN = 0x2f7dff;
const FAINT = 0.6;
const TEETH = 10;
/** The green circle of an explosion: seconds in which it grows, and in which it fades. */
const BLAST = { grows: 0.12, time: 0.75, most: 6, disc: 0.45, edge: 0.95 };
const VENOM = 0x4fc41c;
/** Seconds in which one opens its jaws, once it works. */
const OPENS = 0.2;
/** How flat it lies before that. */
const FLAT = 0.3;

function part(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(color);
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return flat;
}

/** About as big as the circle in which it catches someone, with a radius of 1. */
function jaws(): THREE.BufferGeometry {
  const parts = [
    part(new THREE.TorusGeometry(0.72, 0.09, 5, 20).rotateX(-Math.PI / 2).translate(0, 0.1, 0), METAL),
    part(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 10).translate(0, 0.08, 0), POISON),
    part(new THREE.BoxGeometry(1.44, 0.06, 0.14).translate(0, 0.04, 0), METAL),
  ];
  for (let i = 0; i < TEETH; i++) {
    const tooth = new THREE.ConeGeometry(0.1, 0.42, 4).rotateX(-0.45).translate(0, 0.3, 0.72);
    parts.push(part(tooth.rotateY((i / TEETH) * Math.PI * 2), TOOTH));
  }
  return mergeGeometries(parts)!;
}

interface Blast {
  group: THREE.Group;
  disc: THREE.MeshBasicMaterial;
  edge: THREE.MeshBasicMaterial;
  radius: number;
  age: number;
}

export class TrapViews {
  readonly group = new THREE.Group();
  private readonly own: THREE.InstancedMesh;
  private readonly discs: THREE.InstancedMesh;
  private readonly faint: THREE.InstancedMesh;
  /** How far each one is open, by its id: 0 to 1. */
  private readonly open = new Map<number, number>();
  private readonly place = new THREE.Object3D();
  /** Used again, the oldest first. */
  private readonly blasts: Blast[] = [];

  constructor() {
    const shape = jaws();
    this.own = new THREE.InstancedMesh(shape, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_STEPS }), MOST);
    const outline = new THREE.InstancedMesh(hullOf(shape), outlineMaterial(0.045), MOST);
    outline.instanceMatrix = this.own.instanceMatrix;
    outline.layers.set(OUTLINE_LAYER);
    this.own.add(outline);
    const clear = { transparent: true, depthWrite: false };
    this.discs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...clear, color: OWN, opacity: 0.25 }), MOST);
    this.faint = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({ ...clear, vertexColors: true, opacity: FAINT }), MOST);
    for (const mesh of [this.own, outline, this.discs, this.faint]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    this.group.add(this.own, this.discs, this.faint);
    const [flat, ring] = [new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2)];
    for (let i = 0; i < BLAST.most; i++) {
      const [disc, edge] = [new THREE.MeshBasicMaterial({ ...clear, color: VENOM }), new THREE.MeshBasicMaterial({ ...clear, color: VENOM })];
      const group = new THREE.Group();
      group.add(new THREE.Mesh(flat, disc), new THREE.Mesh(ring, edge));
      group.visible = false;
      this.blasts.push({ group, disc, edge, radius: 1, age: BLAST.time });
      this.group.add(group);
    }
  }

  clear(): void {
    this.open.clear();
    for (const blast of this.blasts) blast.age = BLAST.time;
  }

  /** Shows how far an explosion reached. */
  explode({ x, z }: Vec2, radius: number): void {
    const blast = this.blasts.shift()!;
    this.blasts.push(blast);
    blast.group.position.set(x, 0.05, z);
    Object.assign(blast, { radius, age: 0 });
  }

  private stepBlasts(dt: number): void {
    for (const blast of this.blasts) {
      const { group, disc, edge, radius } = blast;
      group.visible = blast.age < BLAST.time;
      if (!group.visible) continue;
      group.scale.setScalar(radius * Math.min(1, 0.3 + blast.age / BLAST.grows));
      const left = 1 - Math.max(0, blast.age - BLAST.grows) / (BLAST.time - BLAST.grows);
      disc.opacity = BLAST.disc * left;
      edge.opacity = BLAST.edge * left;
      blast.age += dt;
    }
  }

  /** @param isSeen whether the player's team knows about a trap */
  update(traps: readonly Trap[], mine: Team, isSeen: (trap: Trap) => boolean, dt: number): void {
    this.stepBlasts(dt);
    let [own, faint] = [0, 0];
    for (const trap of traps) {
      if (!isSeen(trap)) continue;
      const { id, x, z, radius, arming, team } = trap;
      const open = arming > 0 ? 0 : Math.min(1, (this.open.get(id) ?? 0) + dt / OPENS);
      this.open.set(id, open);
      this.place.position.set(x, 0.03, z);
      this.place.scale.set(radius, radius * (FLAT + (1 - FLAT) * open), radius);
      this.place.updateMatrix();
      if (team !== mine) {
        if (faint < MOST) this.faint.setMatrixAt(faint++, this.place.matrix);
      } else if (own < MOST) {
        this.own.setMatrixAt(own, this.place.matrix);
        this.discs.setMatrixAt(own++, this.place.matrix);
      }
    }
    for (const [mesh, count] of [[this.own, own], [this.discs, own], [this.faint, faint]] as const) {
      mesh.count = count;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
    (this.own.children[0] as THREE.InstancedMesh).count = own;
  }
}

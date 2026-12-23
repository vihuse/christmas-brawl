// The traps on the floor: jaws with teeth, made of simple shapes because the packs have none. While one is put
// its jaws open and a ring around it fills up, blue for the own team and red for an enemy's. Then it snaps:
// from there on that of an enemy is gone, and that of the own team stays on a blue disc with a full ring.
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
const OWN = new THREE.Color(0x2f7dff);
const ENEMY = new THREE.Color(0xff2b2b);
const FLASH = new THREE.Color(0xffffff);
/** On each of the two jaws. */
const TEETH = 5;
/** How far the jaws are up, in degrees: shut, just before the snap, and set. */
const JAWS = { shut: 82, almost: 28, set: 4 };
/** The ring around one: pieces that come one after the other. */
const PIECES = 24;
/** Seconds of the snap, and how much bigger the trap and the ring get in it. */
const SNAP = { time: 0.3, trap: 0.3, ring: 0.55 };
/** One that an enemy's team loses sight of this far into being put works from now on. Before that something destroyed or hid it. */
const ALMOST = 0.85;
/** The circle of an explosion, in the colour of the ring: seconds in which it grows, and in which it fades. */
const BLAST = { grows: 0.12, time: 0.75, most: 6, disc: 0.45, edge: 0.95 };
/** The jaws that shut in it: seconds until they are shut, how long they stay, how long they shrink, their size, and how far up they get, in degrees: around whoever stands there. */
const BITE = { shuts: 0.1, stays: 0.8, shrinks: 0.2, size: 2.3, up: 62 };
const BITE_TIME = BITE.shuts + BITE.stays + BITE.shrinks;

function part(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(color);
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return flat;
}

/** One jaw, flat on the floor on the side of +z. It turns around the x axis. As big as the circle in which it catches someone, with a radius of 1. */
function jaw(): THREE.BufferGeometry {
  const parts = [part(new THREE.TorusGeometry(0.72, 0.09, 5, 12, Math.PI).rotateX(Math.PI / 2), METAL)];
  for (let i = 0; i < TEETH; i++) {
    // Not in the middle between the ends, so that those of the two jaws fit between each other.
    const a = ((i + 0.3) / TEETH) * Math.PI;
    parts.push(part(new THREE.ConeGeometry(0.11, 0.44, 4).translate(Math.cos(a) * 0.72, 0.2, Math.sin(a) * 0.72), TOOTH));
  }
  return mergeGeometries(parts)!;
}

function plate(): THREE.BufferGeometry {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 10).translate(0, 0.08, 0), POISON),
    part(new THREE.BoxGeometry(1.5, 0.08, 0.16).translate(0, 0.04, 0), METAL),
  ])!;
}

/** Many of the same thing, filled again in every frame. */
class Many {
  readonly mesh: THREE.InstancedMesh;
  private readonly outline: THREE.InstancedMesh | null = null;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly most: number, outlined: boolean) {
    this.mesh = new THREE.InstancedMesh(geometry, material, most);
    this.mesh.frustumCulled = false;
    // Before the shaders compile: they are others with a colour for each.
    if (!outlined) for (let i = 0; i < most; i++) this.mesh.setColorAt(i, OWN);
    this.mesh.count = 0;
    if (!outlined) return;
    this.outline = new THREE.InstancedMesh(hullOf(geometry), outlineMaterial(0.045), most);
    this.outline.instanceMatrix = this.mesh.instanceMatrix;
    this.outline.layers.set(OUTLINE_LAYER);
    this.outline.frustumCulled = false;
    this.outline.count = 0;
    this.mesh.add(this.outline);
  }

  begin(): void {
    this.mesh.count = 0;
  }

  add(matrix: THREE.Matrix4, color?: THREE.Color): void {
    const { mesh } = this;
    if (mesh.count >= this.most) return;
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, matrix);
  }

  end(): void {
    const { mesh, outline } = this;
    if (outline) outline.count = mesh.count;
    if (!mesh.count) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

interface Shown {
  x: number;
  z: number;
  radius: number;
  own: boolean;
  /** How far it is put, 0 to 1. */
  done: number;
  /** Seconds since it works, null before that. */
  snap: number | null;
  /** The player's team knows about it in this frame. */
  seen: boolean;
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
  private readonly jaws: Many;
  private readonly plates: Many;
  private readonly discs: Many;
  private readonly pieces: Many;
  /** By the id of the trap. */
  private readonly shown = new Map<number, Shown>();
  private readonly place = new THREE.Object3D();
  private readonly color = new THREE.Color();
  /** Used again, the oldest first. */
  private readonly blasts: Blast[] = [];

  constructor() {
    const solid = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_STEPS });
    const clear = { transparent: true, depthWrite: false };
    this.jaws = new Many(jaw(), solid, 2 * (MOST + BLAST.most), true);
    this.plates = new Many(plate(), solid, MOST + BLAST.most, true);
    this.discs = new Many(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...clear, opacity: 0.25 }), MOST, false);
    // A little shorter than its share, so that one can see the pieces come.
    const piece = new THREE.RingGeometry(0.94, 1.14, 3, 1, 0, ((Math.PI * 2) / PIECES) * 0.86).rotateX(-Math.PI / 2);
    this.pieces = new Many(piece, new THREE.MeshBasicMaterial({ ...clear, opacity: 0.95 }), MOST * PIECES, false);
    this.group.add(this.discs.mesh, this.pieces.mesh, this.plates.mesh, this.jaws.mesh);
    this.place.rotation.order = 'YXZ';
    const [flat, ring] = [new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2)];
    for (let i = 0; i < BLAST.most; i++) {
      const [disc, edge] = [new THREE.MeshBasicMaterial({ ...clear }), new THREE.MeshBasicMaterial({ ...clear })];
      const group = new THREE.Group();
      group.add(new THREE.Mesh(flat, disc), new THREE.Mesh(ring, edge));
      group.visible = false;
      this.blasts.push({ group, disc, edge, radius: 1, age: BITE_TIME });
      this.group.add(group);
    }
  }

  clear(): void {
    this.shown.clear();
    for (const blast of this.blasts) blast.age = BITE_TIME;
  }

  /**
   * Shows how far an explosion reached, and the trap that shuts in its middle.
   * @param own whether it was a trap of the player's team
   */
  explode({ x, z }: Vec2, radius: number, own: boolean): void {
    for (const [id, trap] of this.shown) if (Math.hypot(trap.x - x, trap.z - z) < 0.05) this.shown.delete(id);
    const blast = this.blasts.shift()!;
    this.blasts.push(blast);
    blast.group.position.set(x, 0.05, z);
    blast.disc.color.copy(own ? OWN : ENEMY);
    blast.edge.color.copy(own ? OWN : ENEMY);
    Object.assign(blast, { radius, age: 0 });
  }

  private stepBlasts(dt: number): void {
    for (const blast of this.blasts) {
      const { group, disc, edge, radius, age } = blast;
      group.visible = age < BLAST.time;
      if (group.visible) {
        group.scale.setScalar(radius * Math.min(1, 0.3 + age / BLAST.grows));
        const left = 1 - Math.max(0, age - BLAST.grows) / (BLAST.time - BLAST.grows);
        disc.opacity = BLAST.disc * left;
        edge.opacity = BLAST.edge * left;
      }
      if (age >= BITE_TIME) continue;
      const share = Math.min(1, age / BITE.shuts);
      const size = BITE.size * Math.min(1, (BITE_TIME - age) / BITE.shrinks);
      this.draw(group.position, size, JAWS.set + (BITE.up - JAWS.set) * share * share);
      blast.age += dt;
    }
  }

  /** @param up how far the jaws are up, in degrees */
  private draw({ x, z }: Vec2, size: number, up: number): void {
    const { place } = this;
    place.position.set(x, 0.03, z);
    place.scale.setScalar(size);
    place.rotation.set(0, 0, 0);
    place.updateMatrix();
    this.plates.add(place.matrix);
    place.position.y = 0.03 + 0.08 * size;
    for (const side of [0, Math.PI]) {
      place.rotation.set(-THREE.MathUtils.degToRad(up), side, 0);
      place.updateMatrix();
      this.jaws.add(place.matrix);
    }
  }

  private drawTrap(trap: Shown): void {
    const { radius, own, done, snap } = trap;
    const { place, color } = this;
    const age = snap === null ? 0 : Math.min(1, snap / SNAP.time);
    const jump = snap === null ? 0 : Math.sin(age * Math.PI);
    const up = snap === null ? JAWS.shut + (JAWS.almost - JAWS.shut) * done : JAWS.almost + (JAWS.set - JAWS.almost) * Math.min(1, age * 4);
    this.draw(trap, radius * (1 + SNAP.trap * jump), up);
    place.rotation.set(0, 0, 0);
    place.position.set(trap.x, 0.03, trap.z);
    place.scale.setScalar(radius);
    place.updateMatrix();
    color.copy(own ? OWN : ENEMY);
    this.discs.add(place.matrix, color);
    color.lerp(FLASH, jump);
    place.position.y = 0.05;
    place.scale.setScalar(radius * (1 + SNAP.ring * jump));
    const pieces = snap === null ? Math.ceil(done * PIECES) : PIECES;
    for (let i = 0; i < pieces; i++) {
      // From the top on, clockwise.
      place.rotation.y = Math.PI / 2 - ((i + 1) / PIECES) * Math.PI * 2;
      place.updateMatrix();
      this.pieces.add(place.matrix, color);
    }
  }

  /** Follows what the player's team knows. */
  private look(traps: readonly Trap[], mine: Team, isSeen: (trap: Trap) => boolean, dt: number): void {
    for (const trap of this.shown.values()) trap.seen = false;
    for (const trap of traps) {
      if (!isSeen(trap)) continue;
      const { id, x, z, radius, arm, arming, team } = trap;
      const works = arming === 0;
      let shown = this.shown.get(id);
      // One that works already does not snap again for who comes back into a match.
      if (!shown) this.shown.set(id, (shown = { x, z, radius, own: team === mine, done: 0, snap: works ? SNAP.time : null, seen: true }));
      shown.seen = true;
      shown.done = 1 - arming / arm;
      if (works) shown.snap ??= 0;
    }
    for (const [id, trap] of this.shown) {
      // That of an enemy goes out of sight in the moment in which it works.
      if (!trap.seen && !trap.own && trap.done >= ALMOST) trap.snap ??= 0;
      if (!trap.seen && (trap.own || trap.snap === null || trap.snap >= SNAP.time)) this.shown.delete(id);
      if (trap.snap !== null) trap.snap += dt;
    }
  }

  /** @param isSeen whether the player's team knows about a trap */
  update(traps: readonly Trap[], mine: Team, isSeen: (trap: Trap) => boolean, dt: number): void {
    const all = [this.jaws, this.plates, this.discs, this.pieces];
    for (const many of all) many.begin();
    this.stepBlasts(dt);
    this.look(traps, mine, isSeen, dt);
    for (const trap of this.shown.values()) this.drawTrap(trap);
    for (const many of all) many.end();
  }
}

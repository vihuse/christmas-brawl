// The glowing circles where someone is about to come back. Everyone sees them, enemies too.
import * as THREE from 'three';
import { MOST_PLACES } from '../data/modes';
import { RESPAWN } from '../data/rules';
import type { Vec2 } from '../sim/collision';
import type { Vfx } from './vfx';

const RADIUS = 1.5;
/** Between the floor and the rings of the units. */
const HEIGHT = 0.035;
const RING = new THREE.RingGeometry(RADIUS - 0.18, RADIUS, 40).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(RADIUS - 0.18, 40).rotateX(-Math.PI / 2);
/** Seconds between two sparks that rise from the edge. */
const SPARK_EVERY = 0.05;

interface Mark {
  group: THREE.Group;
  disc: THREE.Object3D;
  color: THREE.Color;
  /** The unit that comes back here, or -1 if the mark is free. */
  unit: number;
  team: number;
  age: number;
  spark: number;
}

/** Made once, with a mark for every player: nothing is created during play. */
export class SpawnMarks {
  readonly group = new THREE.Group();
  private readonly marks: Mark[] = Array.from({ length: MOST_PLACES }, () => {
    const look = { transparent: true, depthWrite: false };
    const color = new THREE.Color();
    const ring = new THREE.Mesh(RING, new THREE.MeshBasicMaterial(look));
    const disc = new THREE.Mesh(DISC, new THREE.MeshBasicMaterial({ ...look, opacity: 0.5 }));
    ring.material.color = disc.material.color = color;
    const group = new THREE.Group();
    group.add(ring, disc);
    group.position.y = HEIGHT;
    group.visible = false;
    this.group.add(group);
    return { group, disc, color, unit: -1, team: 0, age: 0, spark: 0 };
  });

  constructor(private readonly vfx: Vfx) {}

  show(unit: number, team: number, at: Vec2, color: number): void {
    const mark = this.marks.find((m) => m.unit < 0);
    if (!mark) return;
    Object.assign(mark, { unit, team, age: 0, spark: 0 });
    mark.color.setHex(color);
    mark.group.position.x = at.x;
    mark.group.position.z = at.z;
    mark.group.visible = true;
  }

  /** Where a unit comes back, if that is known. */
  at(unit: number): Vec2 | null {
    return this.marks.find((m) => m.unit === unit)?.group.position ?? null;
  }

  hide(unit: number): void {
    for (const mark of this.marks) if (mark.unit === unit) this.free(mark);
  }

  clear(): void {
    for (const mark of this.marks) this.free(mark);
  }

  /** @param out whether a team has lost: then nobody of it comes back */
  update(dt: number, out: (team: number) => boolean): void {
    for (const mark of this.marks) {
      if (mark.unit < 0) continue;
      mark.age += dt;
      // The news that the unit is back may come late on a bad line, but not this late.
      if (out(mark.team) || mark.age > RESPAWN.telegraph + 1) {
        this.free(mark);
        continue;
      }
      // Full at the moment the unit comes back.
      const full = Math.min(1, mark.age / RESPAWN.telegraph);
      mark.disc.scale.setScalar(0.1 + 0.9 * full);
      mark.group.scale.setScalar(1 + 0.05 * Math.sin(mark.age * 12));
      this.vfx.beacon(mark.group.position, full, mark.color);
      for (mark.spark += dt; mark.spark > SPARK_EVERY; mark.spark -= SPARK_EVERY) {
        this.vfx.rise(mark.group.position, RADIUS, mark.color);
      }
    }
  }

  private free(mark: Mark): void {
    mark.unit = -1;
    mark.group.visible = false;
  }
}

import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { ForestKey } from '../assets/manifest';
import type { Vec2 } from '../systems/collision';
import { bushAt, TILE, type ArenaMap, type BushPatch } from '../systems/map';
import { damp } from '../systems/movement';

// The floor is dull and darker on purpose, so rocks and bushes stand out.
const FLOOR = 0x5a6b62;
const OUTSIDE = 0x3a4640;
const ROCK_COLOR = 0xb3a798;
const BUSH_COLOR = 0xb4e02e;

/** Models are wider than their tile, so a wall shows no gaps that look passable. */
const ROCK_FILL = 1.14;
const BUSH_FILL = 1.25;
const ROCK_HEIGHT = 1.6;
/** Slightly above the waist of a normal-size character (about 0.65). */
const BUSH_HEIGHT = 0.85;

const HIDDEN_OPACITY = 0.4;
const FADE_RATE = 10;
const SWAY_ANGLE = 0.09;
const SWAY_SPEED = 7;

/** The model's geometry, resized to one tile (times `fill`) and standing on y = 0. */
function tileGeometry(lib: AssetLibrary, key: ForestKey, height: number, fill: number): THREE.BufferGeometry {
  let mesh: THREE.Mesh | undefined;
  lib.forest.get(key)!.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`No mesh in ${key}`);
  const geometry = mesh.geometry.clone();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  geometry.translate(-mid.x, -box.min.y, -mid.z);
  geometry.scale((TILE * fill) / size.x, height / size.y, (TILE * fill) / size.z);
  return geometry;
}

/** Repeatable number per tile, so neighbours differ but every load looks the same. */
const tileHash = (p: Vec2) => Math.abs(Math.round(p.x * 7 + p.z * 13));

function buildRocks(lib: AssetLibrary, tiles: Vec2[]): THREE.Object3D[] {
  const keys: ForestKey[] = ['rockA', 'rockB'];
  const stone = new THREE.MeshStandardMaterial({ color: ROCK_COLOR, roughness: 0.9 });
  return keys.map((key, k) => {
    const geometry = tileGeometry(lib, key, ROCK_HEIGHT, ROCK_FILL);
    const mine = tiles.filter((t) => tileHash(t) % 2 === k);
    const mesh = new THREE.InstancedMesh(geometry, stone, mine.length);
    const place = new THREE.Object3D();
    mine.forEach((t, i) => {
      place.position.set(t.x, 0, t.z);
      place.rotation.y = ((tileHash(t) >> 1) % 4) * (Math.PI / 2);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

/** One patch on screen: its own material, so it can fade without the others. */
class BushView {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({ color: BUSH_COLOR, roughness: 0.8, transparent: true });
  private sway = 0;

  constructor(readonly patch: BushPatch, geometry: THREE.BufferGeometry) {
    for (const t of patch.tiles) {
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.position.set(t.x, 0, t.z);
      mesh.rotation.y = (tileHash(t) % 4) * (Math.PI / 2);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  update(occupied: boolean, time: number, dt: number): void {
    const t = damp(FADE_RATE, dt);
    this.material.opacity += ((occupied ? HIDDEN_OPACITY : 1) - this.material.opacity) * t;
    this.sway += ((occupied ? 1 : 0) - this.sway) * t;
    for (const m of this.group.children) {
      const phase = time * SWAY_SPEED + m.position.x + m.position.z;
      m.rotation.x = Math.sin(phase) * SWAY_ANGLE * this.sway;
      m.rotation.z = Math.cos(phase * 0.8) * SWAY_ANGLE * this.sway;
    }
  }
}

/** Draws a map: plain floor, rocks and bushes. */
export class ArenaView {
  readonly group = new THREE.Group();
  private readonly bushes: BushView[];
  private time = 0;

  constructor(lib: AssetLibrary, private readonly map: ArenaMap) {
    const plane = (w: number, d: number, color: number, y: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      return m;
    };
    this.group.add(plane(160, 160, OUTSIDE, -0.03), plane(map.halfWidth * 2, map.halfDepth * 2, FLOOR, 0));
    this.group.add(...buildRocks(lib, map.rockTiles));
    const geometry = tileGeometry(lib, 'bush', BUSH_HEIGHT, BUSH_FILL);
    this.bushes = map.bushes.map((p) => new BushView(p, geometry));
    this.group.add(...this.bushes.map((b) => b.group));
  }

  update(player: Vec2, dt: number): void {
    this.time += dt;
    const inside = bushAt(this.map, player);
    for (const b of this.bushes) b.update(b.patch === inside, this.time, dt);
  }
}

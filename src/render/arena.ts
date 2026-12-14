import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AssetLibrary } from '../assets/loader';
import type { ForestKey } from '../assets/manifest';
import type { Vec2 } from '../sim/collision';
import { TILE, type ArenaMap, type BushPatch } from '../sim/map';
import { damp } from '../sim/movement';

const FLOOR = 0xe6cfa3;
const OUTSIDE = 0xa98f6b;
const WALL_COLOR = 0x4a4860;
const ROCK_COLOR = 0x8c8f99;
const BUSH_COLOR = 0x5cb82e;

/** Models are wider than their tile, so a row shows no gaps that look passable. */
const ROCK_FILL = 1.14;
const BUSH_FILL = 1.25;
const ROCK_HEIGHT = 1.6;
const WALL_HEIGHT = 1.25;
/** Slightly above the waist of a normal-size character (about 0.65). */
const BUSH_HEIGHT = 0.85;

const OCCUPIED_OPACITY = 0.4;
const FADE_RATE = 10;
/** One short squash when the player enters a patch. Bushes are still otherwise. */
const RUSTLE_TIME = 0.3;
const RUSTLE_SIZE = 0.12;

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

/** One draw call for all tiles, each turned by a repeatable quarter turn. */
function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, tiles: readonly Vec2[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, tiles.length);
  const place = new THREE.Object3D();
  tiles.forEach((t, i) => {
    place.position.set(t.x, 0, t.z);
    place.rotation.y = ((tileHash(t) >> 1) % 4) * (Math.PI / 2);
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function buildRocks(lib: AssetLibrary, tiles: readonly Vec2[]): THREE.Object3D[] {
  const keys: ForestKey[] = ['rockA', 'rockB'];
  const stone = new THREE.MeshLambertMaterial({ color: ROCK_COLOR });
  return keys.map((key, k) =>
    instanced(tileGeometry(lib, key, ROCK_HEIGHT, ROCK_FILL), stone, tiles.filter((t) => tileHash(t) % 2 === k)),
  );
}

/** Cut dark stone blocks: regular on purpose, so they read as unbreakable. */
function buildWalls(tiles: readonly Vec2[]): THREE.Object3D {
  const block = new RoundedBoxGeometry(TILE * 0.98, WALL_HEIGHT, TILE * 0.98, 1, 0.14);
  block.translate(0, WALL_HEIGHT / 2, 0);
  const mesh = instanced(block, new THREE.MeshLambertMaterial({ color: 0xffffff }), tiles);
  const color = new THREE.Color();
  tiles.forEach((t, i) => {
    const checker = Math.round((t.x + t.z) / TILE) % 2 === 0;
    mesh.setColorAt(i, color.set(WALL_COLOR).multiplyScalar(checker ? 1 : 1.25));
  });
  return mesh;
}

/** One patch on screen: its own material, so it can fade without the others. */
class BushView {
  readonly mesh: THREE.InstancedMesh;
  private readonly material = new THREE.MeshLambertMaterial({ color: BUSH_COLOR, transparent: true });
  private occupied = false;
  private rustle = 0;

  constructor(readonly patch: BushPatch, geometry: THREE.BufferGeometry) {
    this.mesh = instanced(geometry, this.material, patch.tiles);
    // Units are drawn first, so a faded bush never hides the unit inside it.
    this.mesh.renderOrder = 1;
  }

  update(occupied: boolean, dt: number): void {
    if (occupied && !this.occupied) this.rustle = RUSTLE_TIME;
    this.occupied = occupied;
    this.rustle = Math.max(0, this.rustle - dt);
    this.material.opacity += ((occupied ? OCCUPIED_OPACITY : 1) - this.material.opacity) * damp(FADE_RATE, dt);
    this.mesh.scale.y = 1 - RUSTLE_SIZE * Math.sin((this.rustle / RUSTLE_TIME) * Math.PI);
  }
}

/** Draws a map: plain sand, walls, rocks and bushes. */
export class ArenaView {
  readonly group = new THREE.Group();
  private readonly bushes: BushView[];

  constructor(lib: AssetLibrary, map: ArenaMap) {
    const plane = (w: number, d: number, color: number, y: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ color }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      return m;
    };
    this.group.add(plane(160, 160, OUTSIDE, -0.03), plane(map.halfWidth * 2, map.halfDepth * 2, FLOOR, 0));
    this.group.add(buildWalls(map.walls), ...buildRocks(lib, map.rocks));
    const geometry = tileGeometry(lib, 'bush', BUSH_HEIGHT, BUSH_FILL);
    this.bushes = map.bushes.map((p) => new BushView(p, geometry));
    this.group.add(...this.bushes.map((b) => b.mesh));
  }

  /** @param playerBush the patch the player is hiding in */
  update(playerBush: BushPatch | undefined, dt: number): void {
    for (const b of this.bushes) b.update(b.patch === playerBush, dt);
  }
}

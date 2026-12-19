import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AssetLibrary } from '../assets/loader';
import type { ForestKey } from '../assets/manifest';
import type { Arena } from '../sim/arena';
import type { Vec2 } from '../sim/collision';
import { TILE, type ArenaMap } from '../sim/map';
import { BushView } from './bushes';
import { CoverShadows } from './coverShadows';
import { buildGround } from './ground';
import { hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

const WALL_COLOR = 0x4a4860;
const ROCK_COLOR = 0x8c8f99;

/** Models are wider than their tile, so a row shows no gaps that look passable. */
const ROCK_FILL = 1.14;
const BUSH_FILL = 1.25;
const ROCK_HEIGHT = 1.6;
/** Line around a rock, in world units. */
const ROCK_OUTLINE = 0.045;
const WALL_HEIGHT = 1.25;
/** Slightly above the waist of a normal-size character (about 0.65). */
const BUSH_HEIGHT = 0.85;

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
  return trimmed(geometry);
}

/**
 * Leaves out what the camera can never see, the undersides, and what the plain
 * colours never use, the texture coordinates. Shares the vertices that are equal.
 */
function trimmed(source: THREE.BufferGeometry): THREE.BufferGeometry {
  source.deleteAttribute('uv');
  source.clearGroups();
  const geometry = mergeVertices(source);
  const { position } = geometry.attributes;
  const index = geometry.index!;
  const seen: number[] = [];
  const triangle = new THREE.Triangle();
  const normal = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    triangle.setFromAttributeAndIndices(position, corners[0], corners[1], corners[2]).getNormal(normal);
    if (normal.y > -0.7) seen.push(...corners);
  }
  geometry.setIndex(seen);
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
  // Its own shadow is a flat shape of its own, see coverShadows.ts.
  mesh.receiveShadow = true;
  return mesh;
}

const ROCKS: ForestKey[] = ['rockA', 'rockB'];
/** The tiles that are drawn with the nth rock model. */
const rocksOf = (tiles: readonly Vec2[], nth: number) => tiles.filter((t) => tileHash(t) % 2 === nth);

function buildRocks(lib: AssetLibrary, tiles: readonly Vec2[]): THREE.InstancedMesh[] {
  const stone = new THREE.MeshToonMaterial({ color: ROCK_COLOR, gradientMap: TOON_STEPS });
  return ROCKS.map((key, k) => instanced(tileGeometry(lib, key, ROCK_HEIGHT, ROCK_FILL), stone, rocksOf(tiles, k)));
}

/** A dark line around things that stand in many places, in one more draw call. */
function outlined(mesh: THREE.InstancedMesh, width: number): THREE.InstancedMesh {
  const outline = new THREE.InstancedMesh(hullOf(mesh.geometry), outlineMaterial(width), mesh.count);
  outline.instanceMatrix = mesh.instanceMatrix;
  outline.layers.set(OUTLINE_LAYER);
  return outline;
}

/** Cut dark stone blocks: regular on purpose, so they read as unbreakable. */
function buildWalls(tiles: readonly Vec2[]): THREE.InstancedMesh {
  const block = new RoundedBoxGeometry(TILE * 0.98, WALL_HEIGHT, TILE * 0.98, 1, 0.14);
  block.translate(0, WALL_HEIGHT / 2, 0);
  const mesh = instanced(trimmed(block), new THREE.MeshLambertMaterial({ color: 0xffffff }), tiles);
  const color = new THREE.Color();
  tiles.forEach((t, i) => {
    const checker = Math.round((t.x + t.z) / TILE) % 2 === 0;
    mesh.setColorAt(i, color.set(WALL_COLOR).multiplyScalar(checker ? 1 : 1.25));
  });
  return mesh;
}

/** A tile of cover as it is drawn, and how to hide it. */
interface Cover {
  at: Vec2;
  whole: THREE.Matrix4;
  put(matrix: THREE.Matrix4): void;
}
const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);
const key = ({ x, z }: Vec2) => `${x},${z}`;

/** Draws a map: plain sand, walls, rocks and bushes. Rocks and bushes can break. */
export class ArenaView {
  readonly group = new THREE.Group();
  private readonly bushes: BushView;
  /** In the order of the shapes in `shadows`. */
  private readonly cover: Cover[];
  private readonly shadows: CoverShadows;
  private arena: Arena | null = null;
  private version = -1;

  constructor(lib: AssetLibrary, map: ArenaMap) {
    const rocks = buildRocks(lib, map.rocks);
    const walls = buildWalls(map.walls);
    const geometry = tileGeometry(lib, 'bush', BUSH_HEIGHT, BUSH_FILL);
    const tiles = map.bushes.flatMap((b) => b.tiles);
    this.bushes = new BushView((material) => instanced(geometry, material, tiles));
    const tilesOf = (mesh: THREE.InstancedMesh, places: readonly Vec2[], put: (i: number, m: THREE.Matrix4) => void) =>
      places.map((at, i): Cover => {
        const whole = new THREE.Matrix4();
        mesh.getMatrixAt(i, whole);
        return { at, whole, put: (m) => put(i, m) };
      });
    this.cover = [
      ...rocks.flatMap((mesh, k) =>
        tilesOf(mesh, rocksOf(map.rocks, k), (i, m) => {
          mesh.setMatrixAt(i, m);
          mesh.instanceMatrix.needsUpdate = true;
        }),
      ),
      ...tilesOf(this.bushes.mesh, tiles, (i, m) => this.bushes.place(i, m)),
    ];
    this.shadows = new CoverShadows([...rocks, this.bushes.mesh]);
    const ground = buildGround(map.halfWidth, map.halfDepth, [{ geometry: walls.geometry, places: walls }]);
    this.group.add(ground, this.shadows.mesh, walls, ...rocks, ...rocks.map((r) => outlined(r, ROCK_OUTLINE)), this.bushes.group);
  }

  /**
   * @param arena what stands on the map now
   * @param hider where the player's unit is, if it is in a bush
   */
  update(arena: Arena, hider: Vec2 | null, dt: number): void {
    if (arena !== this.arena || arena.version !== this.version) this.refresh(arena);
    this.bushes.update(hider, dt);
  }

  /** Hides what is broken, and shows the rest again for a new match. */
  private refresh(arena: Arena): void {
    this.arena = arena;
    this.version = arena.version;
    const left = new Set([...arena.map.rocks, ...arena.map.bushes.flatMap((b) => b.tiles)].map(key));
    const there = this.cover.map(({ at }) => left.has(key(at)));
    this.cover.forEach(({ whole, put }, i) => put(there[i] ? whole : NOTHING));
    this.shadows.show(there);
  }
}

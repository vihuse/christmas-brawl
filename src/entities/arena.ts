import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { ForestKey } from '../assets/manifest';
import { ARENA, BUSHES, COVER, type Prop } from '../data/arena';

const GRASS_LIGHT = 0x8fc46a;
const GRASS_DARK = 0x84ba61;
const OUTSIDE = 0x5f9650;
const TILE = 2;

function placeProp(lib: AssetLibrary, p: Prop): THREE.Object3D {
  const o = lib.forest.get(p.model)!.clone();
  o.position.set(p.x, 0, p.z);
  o.rotation.y = p.rot ?? 0;
  o.scale.setScalar(p.scale ?? 1);
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = c.receiveShadow = true;
  });
  return o;
}

/** Faint checker, so movement is easy to read on an open floor. */
function floorTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = `#${((i + (i >> 1)) % 2 ? GRASS_DARK : GRASS_LIGHT).toString(16)}`;
    ctx.fillRect(i % 2, i >> 1, 1, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(ARENA.halfWidth / TILE, ARENA.halfDepth / TILE);
  return tex;
}

/** Repeatable pseudo-random numbers: the border looks the same on every load. */
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Trees and rocks just outside the walkable area. */
function borderProps(): Prop[] {
  const rnd = seededRandom(7);
  const pick = (keys: ForestKey[]) => keys[Math.floor(rnd() * keys.length)];
  const tall: ForestKey[] = ['treeA', 'treeB', 'treeC', 'treeD'];
  // Only low models on the near side, where trees would hide the player.
  const low: ForestKey[] = ['bushA', 'bushC', 'bushD', 'boulder', 'rockRound'];
  const out: Prop[] = [];
  const add = (keys: ForestKey[], x: number, z: number) =>
    out.push({ model: pick(keys), x: x + (rnd() - 0.5) * 0.8, z: z + (rnd() - 0.5) * 0.8, rot: rnd() * Math.PI * 2 });

  const { halfWidth: w, halfDepth: d } = ARENA;
  for (let x = -w - 2; x <= w + 2; x += 2.8) {
    add(tall, x, -d - 2.2);
    add(tall, x + 1.4, -d - 5);
    add(low, x, d + 2);
  }
  for (let z = -d; z <= d; z += 2.8) {
    for (const side of [-1, 1]) {
      add(z > d - 5 ? low : tall, side * (w + 2.4), z);
      add(tall, side * (w + 5.4), z + 1.4);
    }
  }
  return out;
}

function grassTufts(): Prop[] {
  const rnd = seededRandom(21);
  return Array.from({ length: 70 }, () => ({
    model: rnd() < 0.5 ? 'grassA' : 'grassB',
    x: (rnd() * 2 - 1) * (ARENA.halfWidth - 0.5),
    z: (rnd() * 2 - 1) * (ARENA.halfDepth - 0.5),
    rot: rnd() * Math.PI * 2,
  }));
}

export function buildArena(lib: AssetLibrary): THREE.Group {
  const group = new THREE.Group();

  const outside = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: OUTSIDE }));
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = -0.03;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA.halfWidth * 2, ARENA.halfDepth * 2),
    new THREE.MeshStandardMaterial({ map: floorTexture() }),
  );
  floor.rotation.x = -Math.PI / 2;
  outside.receiveShadow = floor.receiveShadow = true;
  group.add(outside, floor);

  for (const p of [...COVER, ...BUSHES, ...borderProps(), ...grassTufts()]) group.add(placeProp(lib, p));
  // Nothing in here moves: compute matrices once.
  group.updateMatrixWorld(true);
  group.traverse((o) => (o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false));
  return group;
}

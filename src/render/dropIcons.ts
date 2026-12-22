// The picture and colour of everything that a box can hold. The same on the floor and on the box.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DropKind } from '../data/arena';
import { boltGeometry, bulletsGeometry, plusGeometry, starGeometry, swordGeometry } from './shapes';

/** Dark enough to make an edge that reads on the sand. */
export const EDGE = 0x2b2430;

export const DROP_ICONS: Record<DropKind, { shape: () => THREE.BufferGeometry; color: number }> = {
  heal: { shape: plusGeometry, color: 0x35d86a },
  speed: { shape: boltGeometry, color: 0xffc21a },
  damage: { shape: swordGeometry, color: 0xff2f6e },
  ammo: { shape: bulletsGeometry, color: 0x12b4c8 },
  special: { shape: starGeometry, color: 0xa04dff },
};

/** One flat layer in one colour. */
function layer(geometry: THREE.BufferGeometry, color: number, size: number, z: number): THREE.BufferGeometry {
  const flat = geometry.scale(size, size, 1).translate(0, 0, z).toNonIndexed().deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(color);
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return flat;
}

/** The sign on a box: the picture on a light disc with a dark edge, 1 unit wide. A drop on the floor has no disc, so the two look different. */
export function badgeGeometry(kind: DropKind): THREE.BufferGeometry {
  const { shape, color } = DROP_ICONS[kind];
  return mergeGeometries([
    layer(new THREE.CircleGeometry(0.5, 28), EDGE, 1, 0),
    layer(new THREE.CircleGeometry(0.5, 28), 0xfffaf0, 0.88, 0.01),
    layer(shape(), EDGE, 0.8, 0.02),
    layer(shape(), color, 0.64, 0.03),
  ]);
}

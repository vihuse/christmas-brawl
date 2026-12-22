// The picture and colour of everything that a box can hold. The same on the floor and on the box.
import * as THREE from 'three';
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

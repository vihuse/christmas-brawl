// Arena layout. Pure data, in world units (1 unit is about 1 m), centred on 0,0.
// +x is right on screen, +z is towards the camera.
import type { ForestKey } from '../assets/manifest';

export interface Prop {
  model: ForestKey;
  x: number;
  z: number;
  /** Rotation around y, radians. */
  rot?: number;
  scale?: number;
}

/** A prop that blocks movement (and, later, shots) with a circle of radius r. */
export interface Cover extends Prop {
  r: number;
}

export const ARENA = { halfWidth: 18, halfDepth: 14 } as const;

export const PLAYER_SPAWN = { x: 0, z: 11 } as const;

/** Adds the copy rotated half a turn around the centre, so both sides are equal. */
function mirrored<T extends Prop>(props: T[]): T[] {
  return props.flatMap((p) => [p, { ...p, x: -p.x, z: -p.z, rot: (p.rot ?? 0) + Math.PI }]);
}

export const COVER: Cover[] = [
  { model: 'boulderBig', x: 0, z: 0, r: 1.35 },
  ...mirrored<Cover>([
    { model: 'rockTall', x: -6.2, z: 3.4, r: 0.95, rot: 0.4 },
    { model: 'rockRound', x: -7.7, z: 3, r: 0.85, rot: 1.2 },
    { model: 'boulder', x: 5.5, z: 5.2, r: 1, rot: 0.8 },
    { model: 'rockWide', x: -11.5, z: -4.5, r: 1, rot: 2 },
    { model: 'treeC', x: 13, z: 7.5, r: 0.5, rot: 0.5 },
    { model: 'treeB', x: -13.5, z: 8.5, r: 0.5, rot: 2.2 },
    { model: 'rockRound', x: -2.5, z: 7.6, r: 0.85, rot: 0.3 },
  ]),
];

/** Walkable hiding spots. */
export const BUSHES: Prop[] = mirrored<Prop>([
  { model: 'bushC', x: -10.2, z: 2.2, rot: 0.3 },
  { model: 'bushB', x: -11.8, z: 3.4, rot: 1.4 },
  { model: 'bushD', x: 8.6, z: 5.6, rot: 0.2 },
  { model: 'bushA', x: 4.6, z: -0.6, rot: 1.6 },
  { model: 'bushC', x: 2.8, z: 10.8, rot: 2.6 },
]);

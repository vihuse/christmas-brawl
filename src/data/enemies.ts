import { ENEMIES } from '../assets/manifest';
import type { UnitDef } from './types';

/** Enemy spawns in a map use these in order. */
export const ENEMY_UNITS: UnitDef[] = [
  {
    name: 'Skeleton Warrior',
    asset: ENEMIES.skeletonWarrior,
    hp: 120,
    speed: 4.4,
    radius: 0.5,
    scale: 1,
    basic: { kind: 'melee', damage: 18, range: 2.1, arc: 100, windup: 0.3, cooldown: 1.1, animFrom: 0.1, animSpeed: 1 },
  },
  {
    name: 'Skeleton Archer',
    asset: ENEMIES.skeletonArcher,
    hp: 80,
    speed: 4.2,
    radius: 0.5,
    scale: 1,
    basic: { kind: 'projectile', damage: 14, range: 10, speed: 15, radius: 0.2, windup: 0.32, cooldown: 1.5, animFrom: 0, animSpeed: 1 },
  },
];

import { CHARACTERS } from '../assets/manifest';
import type { UnitDef } from './types';

export const CHAMPIONS = {
  archer: {
    name: 'Archer',
    asset: CHARACTERS.archer,
    hp: 100,
    speed: 6,
    radius: 0.5,
    scale: 1,
    basic: {
      kind: 'projectile',
      damage: 20,
      range: 11,
      speed: 22,
      radius: 0.2,
      windup: 0.1,
      cooldown: 0.35,
      animFrom: 0.22,
      animSpeed: 1,
      ammo: { max: 3, rechargeTime: 1.3 },
    },
    skill: { name: 'Heavy Arrow', cooldown: 8, aim: { kind: 'line', length: 16, width: 1.4 } },
  },
  tank: {
    name: 'Tank',
    asset: CHARACTERS.tank,
    hp: 220,
    speed: 4.6,
    radius: 0.65,
    scale: 1.25,
    basic: {
      kind: 'melee',
      damage: 34,
      range: 2.6,
      arc: 120,
      windup: 0.18,
      cooldown: 0.75,
      animFrom: 0.16,
      animSpeed: 1.3,
    },
    skill: { name: 'Bulwark', cooldown: 10, aim: { kind: 'self', radius: 1.7 } },
  },
} satisfies Record<string, UnitDef>;
export type ChampionKey = keyof typeof CHAMPIONS;

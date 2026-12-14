import { CHARACTERS } from '../assets/manifest';
import type { UnitDef } from './types';

/** The game warns in the console if a range does not fit on a phone screen (src/render/framing.ts). */
const HEAVY_ARROW_RANGE = 15;

export const CHAMPIONS = {
  archer: {
    name: 'Archer',
    about: 'Shoots from far away. Keep your distance.',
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
    skill: {
      name: 'Heavy Arrow',
      about: 'Goes through enemies and stuns them.',
      cooldown: 8,
      windup: 0.35,
      aim: { kind: 'line', length: HEAVY_ARROW_RANGE, width: 1.4 },
      effect: {
        kind: 'shot',
        shot: {
          damage: 45,
          range: HEAVY_ARROW_RANGE,
          speed: 14,
          radius: 0.6,
          pierce: true,
          heavy: true,
          onHit: { kind: 'stun', time: 1.2 },
        },
      },
    },
  },
  tank: {
    name: 'Tank',
    about: 'Tough, with a wide sword swing. Get close.',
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
    skill: {
      name: 'Bulwark',
      about: 'A shield that blocks most damage for 3\u00a0s.',
      cooldown: 10,
      windup: 0,
      aim: { kind: 'self', radius: 1.7 },
      effect: { kind: 'self', status: { kind: 'shield', time: 3, amount: 0.6 } },
    },
  },
} satisfies Record<string, UnitDef>;
export type ChampionKey = keyof typeof CHAMPIONS;

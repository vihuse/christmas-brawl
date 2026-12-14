import { CHARACTERS } from '../assets/manifest';
import type { UnitDef } from './types';

/*
 * HOW TO TUNE A CHAMPION. Change a number, save, and the open game reloads.
 * Distances are in world units: one map tile is 2, the arena is 46 x 40.
 *
 * Unit
 *   hp            health points
 *   speed         units per second at a full run
 *   radius        body size against rocks, shots and other units, in units
 *   scale         size of the model only, 1 = normal
 *
 * basic (basic attack)
 *   kind          'projectile' flies in a line, 'melee' hits everything in an arc
 *   damage        HP per hit
 *   range         reach from the unit's centre, in units. Must fit on a phone
 *                 (about 15 at most); the console warns if it does not
 *   windup        seconds from the tap to the hit or shot
 *   cooldown      seconds before the next attack can start
 *   ammo.max      shots that can be saved up; leave ammo out for no limit
 *   ammo.rechargeTime  seconds to get one shot back
 *   speed         (projectile) flight speed, units per second
 *   radius        (projectile) size against units, in units
 *   arc           (melee) full width of the swing, in degrees
 *   animFrom      seconds to skip at the start of the attack clip
 *   animSpeed     speed of the clip, 1 = normal. Set both so the hit matches the windup
 *
 * skill
 *   chargeDamage  damage to deal with basic attacks for a full charge:
 *                 basic.damage x the number of hits you want it to take
 *   windup        seconds from the release to the effect
 *   aim           the shape drawn while aiming: line, cone, circle or self
 *   effect 'shot'    a projectile: damage, range, speed, radius as above, and
 *                    pierce (goes through units), onHit (a status), heavy (glow and shake)
 *   effect 'self'    a list of statuses on the unit itself
 *
 * Statuses: time in seconds. amount is a share from 0 to 1 for shield (damage
 * blocked), slow (speed lost), haste (move speed gained) and frenzy (move and
 * attack speed gained), and HP per second for poison and heal.
 *
 * After a change, `npm run balance` plays 200 bot duels and shows who wins.
 *
 * Healing outside combat is the same for everyone: src/data/rules.ts.
 */

/** The game warns in the console if a range does not fit on a phone screen (src/render/framing.ts). */
const HEAVY_ARROW_RANGE = 15;

export const CHAMPIONS = {
  archer: {
    name: 'Archer',
    about: 'Shoots from far away. Keep your distance.',
    asset: CHARACTERS.archer,
    hp: 140,
    speed: 5,
    radius: 0.5,
    scale: 1,
    basic: {
      kind: 'projectile',
      damage: 22,
      range: 11,
      speed: 18,
      radius: 0.2,
      windup: 0.1,
      cooldown: 0.35,
      animFrom: 0.22,
      animSpeed: 1,
      ammo: { max: 3, rechargeTime: 1 },
    },
    skill: {
      name: 'Heavy Arrow',
      about: 'Goes through enemies and stuns them.',
      icon: 'arrow',
      chargeDamage: 88, // 4 hits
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
    hp: 260,
    speed: 5.3,
    radius: 0.65,
    scale: 1.25,
    basic: {
      kind: 'melee',
      damage: 30,
      range: 2.6,
      arc: 120,
      windup: 0.18,
      cooldown: 0.8,
      animFrom: 0.16,
      animSpeed: 1.3,
    },
    skill: {
      name: 'Bulwark',
      about: 'Blocks most damage and runs faster for 3\u00a0s.',
      icon: 'shield',
      chargeDamage: 90, // 3 hits
      windup: 0,
      aim: { kind: 'self', radius: 1.7 },
      effect: {
        kind: 'self',
        statuses: [
          { kind: 'shield', time: 3, amount: 0.6 },
          { kind: 'haste', time: 3, amount: 0.35 },
        ],
      },
    },
  },
} satisfies Record<string, UnitDef>;
export type ChampionKey = keyof typeof CHAMPIONS;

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
 *   ammo.max      shots or swings that can be saved up; leave ammo out for no limit
 *   ammo.rechargeTime  seconds to get one of them back
 *   speed         (projectile) flight speed, units per second
 *   radius        (projectile) size against units, in units
 *   arc           (melee) full width of the swing, in degrees
 *   animFrom      seconds to skip at the start of the attack clip
 *   animSpeed     speed of the clip, 1 = normal. Set both so the hit matches the windup
 *
 * skill
 *   name          what players see; the UI calls every skill the "Special"
 *   chargeHits    hits with basic attacks for a full charge. Every enemy hit counts
 *                 as one, so a swing that hits two counts twice. Shields do not matter,
 *                 and poison ticks do not count
 *   specialHitCharge  how many basic hits each enemy hit by the special itself counts as:
 *                 0.5 with chargeHits 4 and 3 enemies hit fills 1.5 of 4. 0 turns it off
 *   windup        seconds from the release to the effect
 *   aim           the shape drawn while aiming: line, cone, circle or self. A circle has castRange (how far
 *                 away its middle can be) and radius (its size); tapOnSelf: a tap and the middle of
 *                 the stick put it around the unit itself, so that only an X on the screen cancels
 *   effect 'shot'    a projectile: damage, range, speed, radius as above, and
 *                    pierce (goes through units), onHit (a status), heavy (glow and shake)
 *   effect 'self'    a list of statuses on the unit itself
 *   effect 'area'    a circle on the floor, with the size of the aim, for `time` seconds. HP per second: `heal` for
 *                    team mates and the unit itself, `damage` for enemies. They come every half second, in halves.
 *                    Boxes and barrels in it get `boxHits` hits, once, as the circle appears
 *   effect 'summon'  `count` skeletons rise beside the unit. It has `most` at a time: a new one replaces the oldest.
 *                    Their own values are in helpers.ts
 *   effect 'trap'    a trap at the aimed spot, or the nearest place where a unit fits. After `arm` seconds enemies do not
 *                    see it any more, and the first of them closer than `radius` to its middle sets it off: all enemies
 *                    within `blast` without a shield get the `damage` and the `statuses`. After `lasts` seconds it is gone without that. A unit has `most`: a new one replaces the oldest
 *
 * Statuses: time in seconds. amount is a share from 0 to 1 for shield (damage
 * blocked, 1 = immune; stun and other statuses still work), slow (speed lost), haste (move speed gained) and frenzy (move and
 * attack speed gained), and HP per second for poison and heal.
 * low           another amount while the unit has less than `below` of its HP, 0.5 is half. It changes
 *               live, back and forth with the HP. Without it there is one amount only
 *
 * The champion cards are written from these numbers (src/ui/championCard.ts).
 * After a change, `npm run balance` plays 200 bot duels and shows who wins.
 *
 * Healing outside combat is the same for everyone: src/data/rules.ts.
 */

/** The game warns in the console if a range does not fit on a phone screen (src/render/framing.ts). */
const HEAVY_ARROW_RANGE = 15;

export const CHAMPIONS = {
  archer: {
    name: 'HikkenDJ',
    asset: CHARACTERS.archer,
    hp: 160,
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
      ammo: { max: 3, rechargeTime: 1.1 },
    },
    skill: {
      name: 'Stun Arrow',
      icon: 'arrow',
      chargeHits: 4,
      specialHitCharge: 0.5,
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
    name: 'Gregor',
    asset: CHARACTERS.tank,
    hp: 270,
    speed: 5.3,
    radius: 0.65,
    scale: 1.25,
    basic: {
      kind: 'melee',
      damage: 22,
      range: 3,
      arc: 120,
      windup: 0.18,
      cooldown: 0.35,
      animFrom: 0.16,
      animSpeed: 1.3,
      ammo: { max: 3, rechargeTime: 0.8 },
    },
    skill: {
      name: 'Shield',
      icon: 'shield',
      chargeHits: 5,
      specialHitCharge: 0,
      windup: 0,
      aim: { kind: 'self', radius: 1.7 },
      effect: {
        kind: 'self',
        // Immune for a moment. To try instead: time 3, amount 0.7.
        statuses: [{ kind: 'shield', time: 1.5, amount: 1 }],
      },
    },
  },
  barbarian: {
    name: 'L4k3met0',
    asset: CHARACTERS.barbarian,
    hp: 240,
    speed: 5.5,
    radius: 0.6,
    scale: 1.12,
    basic: {
      kind: 'melee',
      damage: 26,
      range: 2.7,
      arc: 110,
      windup: 0.18,
      cooldown: 0.35,
      animFrom: 0.25,
      animSpeed: 1.4,
      ammo: { max: 3, rechargeTime: 0.75 },
    },
    skill: {
      name: 'Frenzy',
      icon: 'fury',
      chargeHits: 4,
      specialHitCharge: 0,
      windup: 0,
      aim: { kind: 'self', radius: 1.6 },
      effect: {
        kind: 'self',
        // Faster running and attacks, not more damage. Two levels: the second one below half of the HP.
        statuses: [{ kind: 'frenzy', time: 4, amount: 0.2, low: { below: 0.5, amount: 0.4 } }],
      },
    },
  },
  healer: {
    name: 'Judini',
    asset: CHARACTERS.healer,
    hp: 170,
    speed: 5,
    radius: 0.5,
    scale: 1,
    basic: {
      kind: 'projectile',
      damage: 17,
      range: 9,
      speed: 15,
      radius: 0.25,
      light: true,
      windup: 0.12,
      cooldown: 0.35,
      animFrom: 0.02,
      animSpeed: 1.5,
      ammo: { max: 3, rechargeTime: 1.1 },
    },
    skill: {
      name: 'Healing Circle',
      icon: 'heal',
      chargeHits: 4,
      specialHitCharge: 0,
      windup: 0.2,
      aim: { kind: 'circle', castRange: 7, radius: 3, tapOnSelf: true },
      effect: { kind: 'area', time: 5, heal: 18, damage: 14, boxHits: 1 },
    },
  },
  necromancer: {
    name: 'MissingNo',
    asset: CHARACTERS.necromancer,
    hp: 150,
    speed: 4.9,
    radius: 0.5,
    scale: 1,
    basic: {
      kind: 'projectile',
      damage: 18,
      range: 9,
      speed: 11,
      radius: 0.3,
      light: true,
      windup: 0.12,
      cooldown: 0.35,
      animFrom: 0.02,
      animSpeed: 1.5,
      ammo: { max: 3, rechargeTime: 1.1 },
    },
    skill: {
      name: 'Skeletons',
      icon: 'skull',
      chargeHits: 3,
      // Each hit of a skeleton on a player.
      specialHitCharge: 1 / 3,
      windup: 0.3,
      aim: { kind: 'self', radius: 1.6 },
      // The skeletons themselves are in helpers.ts.
      effect: { kind: 'summon', count: 1, most: 3 },
    },
  },
  trapper: {
    name: 'Jatems',
    asset: CHARACTERS.trapper,
    hp: 150,
    speed: 6.1,
    radius: 0.5,
    scale: 1,
    basic: {
      kind: 'melee',
      damage: 16,
      range: 2.4,
      arc: 90,
      windup: 0.12,
      cooldown: 0.22,
      animFrom: 0.24,
      animSpeed: 1.75,
      ammo: { max: 4, rechargeTime: 0.5 },
    },
    skill: {
      name: 'Trap',
      icon: 'trap',
      chargeHits: 3,
      specialHitCharge: 0,
      windup: 0.2,
      // As big as the explosion.
      aim: { kind: 'circle', castRange: 4, radius: 2.5, tapOnSelf: true },
      effect: {
        kind: 'trap',
        arm: 1,
        radius: 0.9,
        blast: 2.5,
        damage: 20,
        lasts: 60,
        most: 4,
        statuses: [
          { kind: 'poison', time: 4, amount: 10 },
          { kind: 'slow', time: 2, amount: 0.4 },
        ],
      },
    },
  },
} satisfies Record<string, UnitDef>;
export type ChampionKey = keyof typeof CHAMPIONS;

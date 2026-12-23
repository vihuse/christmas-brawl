/*
 * WHAT HAPPENS ON THE MAP. All values to tweak are here. Change a number, save, and the open game reloads.
 * Distances are in world units: one map tile is 2, an Archer is about 1 wide. Times are in seconds.
 * Shares go from 0 to 1. Rooms with friends use the values of the server: they need `npm run deploy:server`.
 */

/** What a box can leave behind. Whoever walks over it first gets it at once, and so do the mates near them. */
export type DropKind = 'heal' | 'speed' | 'damage' | 'ammo' | 'special';

export const BOXES = {
  /**
   * How many stand there at the start, and at most, and the time until a new one comes while there are fewer. Barrels are
   * the explosive ones, which drop nothing. `hits` is how many break one: every attack and special counts as one hit, whoever does it, and the
   * damage buff changes nothing. Meteors and explosions break it at once. Both kinds use the places marked `o` in the map (14 in arena01).
   */
  normal: { count: 6, newEvery: 15, hits: 3 },
  barrels: { count: 3, newEvery: 15, hits: 3 },
  /** A box never appears closer than this to a living unit. */
  awayFromUnits: 5,
  /** Width. They block the way and shots. */
  size: 1.5,
  /** What a box holds is a surprise until it breaks. How often each thing drops, compared to the others: 2 is twice as often as 1, and 0 is never. */
  dropChances: { heal: 1, speed: 1, damage: 1, ammo: 1, special: 0.5, nothing: 0 } satisfies Record<DropKind | 'nothing', number>,
  /** A unit this close to a drop takes it. */
  pickUpDistance: 1.1,
  /** Living mates of that unit get the same, up to this far from it. Rocks and walls do not matter. 0: nobody else gets it. */
  shareWithin: 8,
  /** HP at once, as a share of full HP. */
  heal: { share: 0.3 },
  /** Runs this much faster, for this long. */
  speed: { share: 0.3, time: 15 },
  /** Attacks and the special do this much more damage, for this long. */
  damage: { share: 0.25, time: 15 },
  /** Refills all shots at once. After that they reload this much faster, for this long: 1 is twice as fast. */
  ammo: { share: 1, time: 15 },
  // `special` charges the special at once and has no values.
  /** Hurts everyone near, also who shot it, and sets off every box it touches. */
  explosion: {
    /** Between the last hit on it and the explosion. The circle on the floor shows it. */
    warning: 0.25,
    radius: 3,
    damage: 60,
    /** Whether it also breaks the rocks and bushes whose middle is in the circle. */
    breaksCover: true,
  },
};

/** What the lucky box can do. */
export type LuckyKind = 'slow' | 'bigHeads' | 'breaker' | 'specials';

/** The pink box with a "?". One at a time, near the middle. The host can switch it off. */
export const LUCKY = {
  /** When the first one comes, after the start. */
  first: 30,
  /** From the moment that one broke until the next one. */
  again: 45,
  /** How many hits break it. Whoever does the last one gets what is in it. A meteor breaks it for nobody. */
  hits: 3,
  /** It takes a place for boxes at most this far from the middle of the map, or the nearest one if none of those is free. */
  near: 10.5,
  /** How often each thing comes, compared to the others. 0 is never. */
  chances: { slow: 1, bigHeads: 1, breaker: 1, specials: 1 } satisfies Record<LuckyKind, number>,
  /** All enemies of that player run this much slower, for this long. */
  slow: { share: 0.3, time: 4 },
  /** Everybody's head is this many times as big, for this long. Only the look. */
  bigHeads: { size: 1.8, time: 10 },
  /** The basic attacks of that player break rocks and bushes, for this long. */
  breaker: { time: 10 },
  // `specials` charges the special of everybody who is alive, and has no values.
  /** What everybody reads, after the name of that player. The first is for a free-for-all, the second for teams. */
  texts: {
    slow: ['everybody else is slow!', 'their enemies are slow!'],
    bigHeads: ['big heads for everybody!', 'big heads for everybody!'],
    breaker: ['breaks rocks and bushes!', 'breaks rocks and bushes!'],
    specials: ['a full special for everybody!', 'a full special for everybody!'],
  } satisfies Record<LuckyKind, [alone: string, teams: string]>,
  /** Seconds that they can read it. */
  textTime: 3.5,
};

/** One falls now and then at a random place. Never two at once. */
export const METEORS = {
  /** When the first one appears, after the start. */
  first: 60,
  /** They come more often from `from` to `to`, in seconds after the start. Before it `between` is as in `start`, after it as in `end`. */
  grow: { from: 60, to: 120 },
  /** From one circle to the next: somewhere between these two. Longer than `warning`, because there is never more than one. */
  between: { start: [8, 12], end: [3, 4] },
  /** Always the same. */
  damage: 60,
  /** How long the circle on the floor shows before it hits. */
  warning: 1.5,
  /** Size of the circle. */
  radius: 2,
  /** Whether it breaks the rocks and bushes whose middle is in the circle. Boxes always break. */
  breaksCover: true,
};

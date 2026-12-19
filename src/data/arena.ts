/*
 * WHAT HAPPENS ON THE MAP. All values to tweak are here. Change a number, save, and the open game reloads.
 * Distances are in world units: one map tile is 2, an Archer is about 1 wide. Times are in seconds.
 * Shares go from 0 to 1. Rooms with friends use the values of the server: they need `npm run deploy:server`.
 */

export const BUSHES = {
  /** Bushes stop hiding anyone this long after the start, so that nobody can drag a match out. null: they always hide. */
  hideFor: 90 as number | null,
};

/** What a box can leave behind. Whoever walks over it first gets it at once. */
export type DropKind = 'heal' | 'speed' | 'damage';

export const BOXES = {
  /** How many stand there at the start, and at most. Their places are the `o` in the map (14 in arena01). */
  count: 6,
  /** Time until a new one comes, while there are fewer than `count`. */
  newEvery: 15,
  /** A box never appears closer than this to a living unit. */
  awayFromUnits: 5,
  /** HP. An Archer bolt does 22 and a Tank swing 30. */
  hp: 60,
  /** Width. They block the way and shots. */
  size: 1.5,
  /** Share of the boxes that are explosive. Those drop nothing. */
  explosiveShare: 0.25,
  /** How often each thing drops, compared to the others: 2 is twice as often as 1, and 0 is never. */
  dropChances: { heal: 1, speed: 1, damage: 1, nothing: 0 } satisfies Record<DropKind | 'nothing', number>,
  /** A unit this close to a drop takes it. */
  pickUpDistance: 1.1,
  /** HP at once, as a share of full HP. */
  heal: { share: 0.3 },
  /** Runs this much faster, for this long. */
  speed: { share: 0.3, time: 6 },
  /** Attacks and the special do this much more damage, for this long. */
  damage: { share: 0.25, time: 6 },
  /** Hurts everyone near, also who shot it, and sets off every box it touches. */
  explosion: {
    /** Between the last hit on it and the explosion. The circle on the floor shows it. */
    warning: 0.5,
    radius: 3,
    damage: 60,
    /** Whether it also breaks rocks and bushes. */
    breaksCover: false,
  },
};

/** One falls now and then at a random place. Never two at once. */
export const METEORS = {
  /** When the first one appears, after the start. */
  first: 30,
  /** Time from one to the next: somewhere between these two. */
  between: [20, 35] as [least: number, most: number],
  /** How long the circle on the floor shows before it hits. */
  warning: 1.5,
  /** Size of the circle. */
  radius: 2,
  damage: 60,
  /** Whether it breaks the rocks and bushes whose middle is in the circle. Boxes always break. */
  breaksCover: true,
};

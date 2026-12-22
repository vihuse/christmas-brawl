// Units that nobody plays: skeletons now, later clones and a boss. The rules ask the table here
// what counts, and never which kind of unit it is.
import { HELPERS } from '../assets/manifest';
import type { UnitDef } from './types';

/** What a kind of unit may do. */
export interface UnitKind {
  /** Somebody's place in a team: it comes back, others come back beside it, and it has a name, an HP bar and a face at the edge. */
  player: boolean;
  /** Its team is not out while it lives. For a helper only `LAST_STAND` seconds once all players of the team are dead. */
  holds: boolean;
  /** A hit on it charges a special. */
  charges: boolean;
  /** Killing one charges the special of the player who did it by this many basic hits. 0: nothing. */
  killCharge: number;
  /** Breaks boxes and barrels, and picks things up. */
  usesThings: boolean;
  /** Helps to break a box that its player has hit, but never starts one, and never touches a barrel. False: it leaves boxes alone. */
  helpsWithBoxes: boolean;
  /** Sees enemies in a bush from near, for its whole team. */
  findsHidden: boolean;
  /** How much of a player it is for a bot that counts friends and enemies. */
  counts: number;
}

export const PLAYER: UnitKind = { player: true, holds: true, charges: true, killCharge: 0, usesThings: true, helpsWithBoxes: false, findsHidden: true, counts: 1 };
export const SKELETON: UnitKind = { player: false, holds: true, charges: false, killCharge: 1 / 3, usesThings: false, helpsWithBoxes: true, findsHidden: false, counts: 0.1 };

/** What skeletons do. Distances in units, times in seconds. */
export const GUARD = {
  /** They rise this far from their player, middle to middle, towards the nearest enemy. Both bodies together are 0.95, so more than that does not touch. */
  riseAt: 1.4,
  /** Never in his way: if he runs towards that enemy, they rise this many degrees to the side of where he runs. */
  riseBeside: 60,
  /** They step out of his way when he runs at them and is this close. Only for the look: he walks through them. */
  makeWay: 3,
  /** Nothing hurts a new one for this long, also if it attacks. It still stops shots. 0: no shield. */
  shield: 1,
  /** While their player lives they attack only enemies this close to him. Infinity: they always hunt. Without him they hunt anyway. */
  distance: 10,
  /** They help with a box this close to them. Whether they help at all is `helpsWithBoxes` above. */
  boxWithin: 8,
  /** While he runs they follow this far behind him, side by side. */
  behind: 2.2,
  /** While he stands they wander: never further from him than this, so many units per walk, at this share of their speed. */
  wander: 2.8,
  walk: [0.8, 2.2],
  pace: 0.45,
  /** And stop in between for this long: somewhere between the two. */
  stop: [0.7, 2.6],
};

/** The values mean the same as in champions.ts. */
export const SKELETON_DEF: UnitDef = {
  name: 'Skeleton',
  asset: HELPERS.skeleton,
  hp: 1,
  speed: 4.6,
  radius: 0.45,
  scale: 0.8,
  basic: { kind: 'melee', damage: 8, range: 1.6, arc: 90, windup: 0.18, cooldown: 1, animFrom: 0.16, animSpeed: 1.3 },
};

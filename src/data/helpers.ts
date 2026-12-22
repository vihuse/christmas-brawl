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
  /** Breaks boxes and barrels, and picks things up. */
  usesThings: boolean;
  /** Sees enemies in a bush from near, for its whole team. */
  findsHidden: boolean;
  /** How much of a player it is for a bot that counts friends and enemies. */
  counts: number;
}

export const PLAYER: UnitKind = { player: true, holds: true, charges: true, usesThings: true, findsHidden: true, counts: 1 };
export const SKELETON: UnitKind = { player: false, holds: true, charges: false, usesThings: false, findsHidden: false, counts: 0.1 };

/** What skeletons do, in units. */
export const GUARD = {
  /** They rise this far in front of their player, middle to middle. Both bodies together are 0.95. */
  riseAt: 1.1,
  /** While their player lives they attack only enemies this close to him. Infinity: they always hunt. Without him they hunt anyway. */
  distance: 10,
  /** Otherwise they come this close to him, and follow once he is further away than `leaveAt`. */
  stopAt: 2.2,
  leaveAt: 3.5,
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

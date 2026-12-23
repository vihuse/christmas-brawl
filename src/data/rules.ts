import type { TeamSize } from './modes';

/** How a match begins. Nobody can do anything or be hurt before the end of `count`, and all other times start after it. */
export const START = {
  /** Seconds, counted down in big numbers. The camera meanwhile: `CAMERA.start` in src/render/config.ts. */
  count: 3,
  /** What everyone reads when it begins, and for how many seconds. */
  text: 'Go Olys go!',
  textTime: 1.2,
  /** Seconds from the moment that everyone in a room is ready until the match opens with that count. */
  room: 1,
};

/** Healing outside combat. Kept low, so that a healer stays worth having. */
export const REGEN = {
  /**
   * Seconds without attacking and without taking damage before it starts. Using a basic
   * attack or the special counts as attacking, hit or miss. Damage that lands later does not.
   */
  delay: 4,
  /** Share of full HP per second. */
  rate: 0.08,
};

/**
 * Who dies comes back beside a living team mate. So a team is only out when all of its members are
 * dead at the same time and none of them has a mark on the ground yet, and in a free-for-all, with teams of one, nobody comes back.
 */
export const RESPAWN = {
  /** Seconds from the death, by the size of the team. Longer than a body stays (`CORPSE_TIME`). */
  delay: { 2: 10, 3: 15 } satisfies Record<Exclude<TeamSize, 1>, number>,
  /**
   * It takes longer in a long match: whoever dies `from` this second of the match on waits `more` seconds on top of `delay`.
   * The last line that fits counts, so keep them in order. The match begins after the count, and a wait never changes once it runs.
   */
  later: [
    { from: 60, more: 5 },
    { from: 120, more: 10 },
  ],
  /**
   * The place is chosen and marked on the ground for everyone this many seconds before. It does not move any more,
   * and from then on the unit comes back even if its last team mate dies.
   */
  telegraph: 1,
  /** From the team mate, in world units. */
  distance: 2.2,
};

/** Who hurt someone this many seconds before their death gets the kill, if they were the last to do so, or an assist. */
export const CREDIT_TIME = 10;

/**
 * The star on the result screen: everyone whose KDA is at most `close` below the best one is as good as that, and of those it goes
 * to who has the most damage and healing together. KDA is kills and assists per death, see `kda` in src/sim/scores.ts.
 */
export const STAR = { close: 0.5 };

/** Who a tap aims at. */
export const TAP = {
  /** false: the nearest enemy, whoever it is. true: a skeleton only if no player is in sight. */
  prefersPlayers: false,
};

/** Seconds without any damage or harmful status at the start and after coming back. Attacking ends it at once. */
export const SPAWN_SHIELD = 3;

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
  /** Seconds from the death. Longer than a body stays (`CORPSE_TIME`). */
  delay: 10,
  /**
   * The place is chosen and marked on the ground for everyone this many seconds before. It does not move any more,
   * and from then on the unit comes back even if its last team mate dies.
   */
  telegraph: 1,
  /** From the team mate, in world units. */
  distance: 2.2,
};

/**
 * Seconds that the skeletons of a team fight on after its last player died. Then they fall and the team is out, so that
 * no match goes on for ever. While a mate lives they stay until something kills them.
 */
export const LAST_STAND = 10;

/** A unit that skeletons of its own team stop pushes them away and gets on with this share of its speed, so that they can never lock it in. */
export const PUSH = 0.5;

/** Who a tap aims at. */
export const TAP = {
  /** false: the nearest enemy, whoever it is. true: a skeleton only if no player is in sight. */
  prefersPlayers: false,
};

/** Seconds without any damage or harmful status at the start and after coming back. Attacking ends it at once. */
export const SPAWN_SHIELD = 3;

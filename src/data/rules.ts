/** Seconds until bushes stop hiding anyone, so that nobody can drag a match out. See docs/m8-plan.md for what may replace it. */
export const BUSHES_HIDE_FOR = 90;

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
  telegraph: 2,
  /** From the team mate, in world units. */
  distance: 2.2,
};

/** Seconds without any damage or harmful status at the start and after coming back. Attacking ends it at once. */
export const SPAWN_SHIELD = 3;

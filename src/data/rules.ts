/** Seconds until bushes stop hiding anyone, so that nobody can drag a match out. A shrinking zone will replace it. */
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

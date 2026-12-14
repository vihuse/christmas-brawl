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

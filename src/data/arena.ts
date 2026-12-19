/*
 * WHAT HAPPENS ON THE MAP. All values to tweak are here. Change a number, save, and the open game reloads.
 * Distances are in world units: one map tile is 2, an Archer is about 1 wide. Times are in seconds.
 */

export const BUSHES = {
  /** Bushes stop hiding anyone this long after the start, so that nobody can drag a match out. null: they always hide. */
  hideFor: 90 as number | null,
};

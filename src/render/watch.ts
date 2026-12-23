// Whom the camera follows for a player who is out and watches.
import { canSee } from '../sim/targeting';
import type { Vec2 } from '../sim/collision';
import type { Team, Unit } from '../sim/unit';

/** A living player whom the team of the watcher sees. Nobody of it lives, so never someone in a bush. */
export const isWatchable = (team: Team, unit: Unit, units: readonly Unit[]): boolean =>
  unit.kind.player && unit.alive && units.includes(unit) && canSee(team, unit, units);

/** The one nearest to a place. Null if nobody can be seen. */
export function nearestToWatch(team: Team, at: Vec2, units: readonly Unit[]): Unit | null {
  let nearest: Unit | null = null;
  let least = Infinity;
  for (const u of units) {
    const distance = Math.hypot(u.x - at.x, u.z - at.z);
    if (distance >= least || !isWatchable(team, u, units)) continue;
    least = distance;
    nearest = u;
  }
  return nearest;
}

/** Who killed a unit, or the player whose skeleton did. Null if nobody did, or if they cannot be watched. @param by the unit that got the credit */
export function killerToWatch(team: Team, dead: Unit, by: number | undefined, all: readonly Unit[], units: readonly Unit[]): Unit | null {
  if (by === undefined) return null;
  const killer = all[all[by].owner ?? by];
  return killer !== dead && isWatchable(team, killer, units) ? killer : null;
}

/** The next one after a unit, by id and round again. Null if nobody else can be seen. */
export function nextToWatch(team: Team, after: number, units: readonly Unit[]): Unit | null {
  let first: Unit | null = null;
  let next: Unit | null = null;
  for (const u of units) {
    if (u.id === after || !isWatchable(team, u, units)) continue;
    if (!first || u.id < first.id) first = u;
    if (u.id > after && (!next || u.id < next.id)) next = u;
  }
  return next ?? first;
}

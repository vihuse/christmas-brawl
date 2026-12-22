// Whom the camera follows for a player who is out and watches.
import { canSee } from '../sim/targeting';
import type { Team, Unit } from '../sim/unit';

/** A living player whom the team of the watcher sees. Nobody of it lives, so never someone in a bush. */
export const isWatchable = (team: Team, unit: Unit, units: readonly Unit[]): boolean =>
  unit.kind.player && unit.alive && units.includes(unit) && canSee(team, unit, units);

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

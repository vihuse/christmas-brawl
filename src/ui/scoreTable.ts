// The rows of the table on the result screen.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { CHAMPION_KEYS } from '../data/picks';
import { points, type Score } from '../sim/scores';
import type { Team, Unit } from '../sim/unit';

export interface ScoreRow extends Score {
  id: number;
  team: Team;
  champion: ChampionKey;
  name: string;
  /** Null while the team still fights. */
  place: number | null;
  me: boolean;
  /** The most points of the match. */
  best: boolean;
}

export const keyOf = (unit: Unit): ChampionKey => CHAMPION_KEYS.find((k) => CHAMPIONS[k] === unit.def)!;

/** By place, those who still fight first, and the best of a team first. */
export function scoreRows(
  { all, places, scores }: { all: readonly Unit[]; places: ReadonlyMap<Team, number>; scores: readonly Score[] },
  names: readonly string[],
  me: Unit,
): ScoreRow[] {
  const most = Math.max(...scores.map(points));
  const best = most > 0 ? scores.findIndex((s) => points(s) === most) : -1;
  return all
    .filter((u) => u.kind.player)
    .map((u): ScoreRow => ({ ...scores[u.id], id: u.id, team: u.team, champion: keyOf(u), name: names[u.id], place: places.get(u.team) ?? null, me: u === me, best: u.id === best }))
    .sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || a.team - b.team || points(b) - points(a) || a.id - b.id);
}

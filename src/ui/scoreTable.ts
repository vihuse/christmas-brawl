// The rows of the table on the result screen.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { CHAMPION_KEYS } from '../data/picks';
import { isEveryoneAlone, points, type Score } from '../sim/scores';
import type { Team, Unit } from '../sim/unit';

export interface ScoreRow extends Score {
  id: number;
  team: Team;
  champion: ChampionKey;
  name: string;
  /** Null while the team still fights. */
  place: number | null;
  me: boolean;
  /** The most points of the match, also below zero. */
  best: boolean;
}

export const keyOf = (unit: Unit): ChampionKey => CHAMPION_KEYS.find((k) => CHAMPIONS[k] === unit.def)!;

/** By place, those who still fight first, and the best of a team first. */
export function scoreRows(
  { all, places, scores }: { all: readonly Unit[]; places: ReadonlyMap<Team, number>; scores: readonly Score[] },
  names: readonly string[],
  me: Unit,
): ScoreRow[] {
  const players = all.filter((u) => u.kind.player);
  const alone = isEveryoneAlone(players.map((u) => u.team));
  const total = scores.map((s) => points(s, alone));
  // Nobody has it before anyone did anything.
  const best = total.some((p) => p !== 0) ? total.indexOf(Math.max(...total)) : -1;
  return players
    .map((u): ScoreRow => ({ ...scores[u.id], id: u.id, team: u.team, champion: keyOf(u), name: names[u.id], place: places.get(u.team) ?? null, me: u === me, best: u.id === best }))
    .sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || a.team - b.team || total[b.id] - total[a.id] || a.id - b.id);
}

// The rows of the table on the result screen.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { CHAMPION_KEYS } from '../data/picks';
import { STAR } from '../data/rules';
import { isEveryoneAlone, kda, work, type Score } from '../sim/scores';
import type { Team, Unit } from '../sim/unit';

export interface ScoreRow extends Score {
  id: number;
  team: Team;
  champion: ChampionKey;
  name: string;
  /** Null while the team still fights. */
  place: number | null;
  me: boolean;
  kda: number;
  /** Has the star. */
  best: boolean;
}

export const keyOf = (unit: Unit): ChampionKey => CHAMPION_KEYS.find((k) => CHAMPIONS[k] === unit.def)!;

/** The index of who gets the star, -1 if nobody did anything. @param ratios their KDA */
function bestOf(scores: readonly Score[], ratios: readonly number[]): number {
  const top = Math.max(...ratios);
  let best = -1;
  scores.forEach((s, i) => {
    const isClose = ratios[i] >= top - STAR.close - 1e-9;
    if (isClose && (ratios[i] > 0 || work(s) > 0) && (best < 0 || work(s) > work(scores[best]))) best = i;
  });
  return best;
}

/** By place, those who still fight first, and the best of a team first. */
export function scoreRows(
  { all, places, scores }: { all: readonly Unit[]; places: ReadonlyMap<Team, number>; scores: readonly Score[] },
  names: readonly string[],
  me: Unit,
): ScoreRow[] {
  const players = all.filter((u) => u.kind.player);
  const alone = isEveryoneAlone(players.map((u) => u.team));
  const ratios = scores.map((s) => kda(s, alone));
  const best = bestOf(scores, ratios);
  return players
    .map((u): ScoreRow => ({ ...scores[u.id], id: u.id, team: u.team, champion: keyOf(u), name: names[u.id], place: places.get(u.team) ?? null, me: u === me, kda: ratios[u.id], best: u.id === best }))
    .sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || a.team - b.team || b.kda - a.kda || work(b) - work(a) || a.id - b.id);
}

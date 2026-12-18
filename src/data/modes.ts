// What kind of match it is: how many may play, and in teams of how many.
import type { ChampionPick } from './picks';

/** Sizes of the teams of one match: [2, 2] is two against two. A team may be empty. */
export interface TeamList {
  teams: readonly number[];
  /** What the bots of each team play. Random where nothing is said. */
  bots?: readonly (readonly ChampionPick[])[];
}

export const TEAM_SIZES = [1, 2, 3] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

/** What the host picks. Everyone against everyone is teams of 1. */
export interface Setup {
  /** How many may play, people and bots. */
  places: number;
  teamSize: TeamSize;
}

export const FEWEST_PLACES = 2;
export const MOST_PLACES = 8;

/** The numbers of places that fill whole teams, and at least two of them. */
export function placesFor(teamSize: TeamSize): number[] {
  const all: number[] = [];
  for (let n = Math.max(FEWEST_PLACES, 2 * teamSize); n <= MOST_PLACES; n += teamSize) all.push(n);
  return all;
}

/** The setup with this team size that is closest to the places asked for. */
export function fitSetup(teamSize: TeamSize, places: number): Setup {
  const all = placesFor(teamSize);
  return { teamSize, places: all.find((n) => n >= places) ?? all.at(-1)! };
}

export const isSetup = (v: { places?: unknown; teamSize?: unknown }): v is Setup =>
  TEAM_SIZES.includes(v.teamSize as TeamSize) && placesFor(v.teamSize as TeamSize).includes(v.places as number);

/** The size of each team when all places are taken. */
export const fullTeams = ({ places, teamSize }: Setup): TeamSize[] => Array<TeamSize>(places / teamSize).fill(teamSize);

/** "1 v 1", "2 v 2", "Free-for-all of 5". */
export function matchName(teams: readonly number[]): string {
  const there = teams.filter((size) => size > 0);
  if (there.length > 2 && there.every((size) => size === 1)) return `Free-for-all of ${there.length}`;
  return there.join(' v ');
}

/** For the URL: `?mode=teams2v2` starts at once, with bots. */
export const PRESETS: Record<string, Setup> = {
  duel: { places: 2, teamSize: 1 },
  teams2v2: { places: 4, teamSize: 2 },
  teams3v3: { places: 6, teamSize: 3 },
  duos: { places: 8, teamSize: 2 },
  ffa: { places: 4, teamSize: 1 },
  ffa6: { places: 6, teamSize: 1 },
  ffa8: { places: 8, teamSize: 1 },
};

import type { Team } from '../sim/unit';

/** Blue is always your side. Every other team gets its own warm colour, never blue. */
const MINE = 0x2f7dff;
const ENEMIES = [0xff3b30, 0xb63cf0, 0xe86a00, 0xd8267f];

/** Colour of a team's rings and HP bars, as seen by someone in team `mine`. */
export function teamColor(team: Team, mine: Team): number {
  if (team === mine) return MINE;
  const nth = team < mine ? team - 1 : team - 2;
  return ENEMIES[nth % ENEMIES.length];
}

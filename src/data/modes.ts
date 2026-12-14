/** A match is only a list of team sizes: [2, 2] is two against two. */
export interface ModeDef {
  name: string;
  about: string;
  teams: readonly number[];
}

export const MODES = {
  duel: { name: '1 v 1', about: 'You against one bot', teams: [1, 1] },
  teams2v2: { name: '2 v 2', about: 'You and a bot against two bots', teams: [2, 2] },
  ffa: { name: 'Free-for-all', about: 'Four fighters, last one standing', teams: [1, 1, 1, 1] },
} satisfies Record<string, ModeDef>;
export type ModeKey = keyof typeof MODES;

/** Old names that still work in the URL. "Duos" will be a mode of its own: 2 v 2 v 2 v 2. */
export const MODE_ALIASES: Record<string, ModeKey> = { duos: 'teams2v2' };

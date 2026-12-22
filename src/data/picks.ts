// What someone picks before a match: a champion, or a surprise.
import { CHAMPIONS, type ChampionKey } from './champions';

/** 'random' becomes a champion when the match starts. Until then nobody knows which. */
export type ChampionPick = ChampionKey | 'random';

export const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
export const PICKS: readonly ChampionPick[] = [...CHAMPION_KEYS, 'random'];
/** Those that friends cannot play with yet: the messages of a room do not know skeletons. In a room with others nobody can pick them, and random never gives them. */
export const BOTS_ONLY: readonly ChampionPick[] = ['necromancer'];
export const mayPlayOnline = (pick: ChampionPick) => !BOTS_ONLY.includes(pick);
export const ONLINE_KEYS: readonly ChampionKey[] = CHAMPION_KEYS.filter(mayPlayOnline);
export const isPick = (v: unknown): v is ChampionPick => PICKS.includes(v as ChampionPick);

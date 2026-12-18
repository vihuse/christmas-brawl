// What someone picks before a match: a champion, or a surprise.
import { CHAMPIONS, type ChampionKey } from './champions';

/** 'random' becomes a champion when the match starts. Until then nobody knows which. */
export type ChampionPick = ChampionKey | 'random';

export const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
export const PICKS: readonly ChampionPick[] = [...CHAMPION_KEYS, 'random'];
export const isPick = (v: unknown): v is ChampionPick => PICKS.includes(v as ChampionPick);

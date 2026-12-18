// The numbers of the last matches on this device, for playtests: nobody has to copy them in time.
import { storage } from './storage';

const MOST = 10;
const KEY = 'matches';

export interface SavedMatch {
  /** When it ended, in ms. */
  at: number;
  /** Such as "Victory!". */
  result: string;
  lines: string[];
}

export function lastMatches(): SavedMatch[] {
  try {
    const found: unknown = JSON.parse(storage.get(KEY) ?? '[]');
    if (!Array.isArray(found)) return [];
    return found.filter((m) => typeof m?.at === 'number' && typeof m.result === 'string' && Array.isArray(m.lines));
  } catch {
    return [];
  }
}

/** Newest first. */
export function saveMatch(match: SavedMatch): void {
  storage.set(KEY, JSON.stringify([match, ...lastMatches()].slice(0, MOST)));
}

export const matchTime = (at: number): string =>
  new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Everything, to paste into a message. */
export function matchesText(matches: readonly SavedMatch[], device: readonly string[]): string {
  return [...matches.map((m) => `${matchTime(m.at)}: ${m.result}\n${m.lines.join('\n')}`), device.join('\n')].join('\n\n');
}

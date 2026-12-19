import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../data/botNames';
import { MOST_PLACES } from '../data/modes';
import { matchNames } from './names';
import { seededRandom } from './random';

const bots = (n: number): null[] => Array(n).fill(null);

describe('names', () => {
  it('of bots are short, and enough for a full match', () => {
    for (const name of BOT_NAMES) expect(name.trim().length, name).toBeGreaterThan(0);
    for (const name of BOT_NAMES) expect(name.length, name).toBeLessThanOrEqual(12);
    expect(new Set(BOT_NAMES.map((n) => n.toLowerCase())).size).toBeGreaterThanOrEqual(MOST_PLACES);
  });
  it('are never the same twice, also not that of a person, and the same for the same seed', () => {
    const person = BOT_NAMES[0].toUpperCase();
    const play = (seed: number) => matchNames([person, ...bots(MOST_PLACES - 1)], seededRandom(seed));
    for (let seed = 0; seed < 200; seed++) {
      const names = play(seed);
      expect(names[0]).toBe(person);
      expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(MOST_PLACES);
      expect(play(seed)).toEqual(names);
    }
    expect(play(1)).not.toEqual(play(2));
  });
  it('do not run out when the list is too short or has one twice', () => {
    expect(matchNames(bots(3), () => 0, ['Bo', 'bo'])).toEqual(['Bo', 'Bot 1', 'Bot 2']);
  });
});

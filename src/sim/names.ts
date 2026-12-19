// What everyone in a match is called. Only for the screen: no rule looks at it.
import { BOT_NAMES } from '../data/botNames';
import type { Random } from './random';

const same = (name: string) => name.trim().toLowerCase();

/**
 * A name for every unit.
 * @param people the names of the people, and null for each bot. Bots never get one that is in the match already
 */
export function matchNames(people: readonly (string | null)[], random: Random, list: readonly string[] = BOT_NAMES): string[] {
  const taken = new Set(people.flatMap((name) => (name === null ? [] : [same(name)])));
  const free = list.filter((name) => !taken.has(same(name)) && taken.add(same(name)));
  let extra = 0;
  return people.map((name) => {
    if (name !== null) return name;
    // Only if the list got too short.
    if (!free.length) return `Bot ${++extra}`;
    return free.splice(Math.floor(random() * free.length), 1)[0];
  });
}

// One match: who plays in which team, with bots in the places nobody took.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import type { TeamList } from '../data/modes';
import { Bot } from './bot';
import type { ArenaMap } from './map';
import { seededRandom } from './random';
import type { Intent, Team } from './unit';
import { World, type SimEvent } from './world';

/** A person in the match. Teams count from 1. */
export interface Person {
  team: Team;
  champion: ChampionKey;
}

export class Match {
  readonly world: World;
  /** Unit id of each person, in the order they were given. */
  readonly people: number[];
  private readonly bots = new Map<number, Bot>();

  /** The same seed and the same Intents always give the same match. */
  constructor(map: ArenaMap, { teams }: TeamList, people: readonly Person[], private readonly seed: number) {
    const random = seededRandom(seed);
    const keys = Object.keys(CHAMPIONS) as ChampionKey[];
    const waiting = [...people];
    const slots = teams.flatMap((size, i) => {
      const team = i + 1;
      const taken: ChampionKey[] = [];
      return Array.from({ length: size }, () => {
        const found = waiting.findIndex((p) => p.team === team);
        const person = found < 0 ? undefined : waiting.splice(found, 1)[0];
        // Bots take a champion their team does not have yet.
        const free = keys.filter((k) => !taken.includes(k));
        const options = free.length ? free : keys;
        const champion = person?.champion ?? options[Math.floor(random() * options.length)];
        taken.push(champion);
        return { team, champion, person };
      });
    });
    if (waiting.length) throw new Error(`No place for ${waiting.length} of the players`);
    this.world = new World(map, slots.map(({ team, champion }) => ({ team, def: CHAMPIONS[champion] })));
    for (const unit of this.world.units) unit.protect();
    this.people = people.map((p) => slots.findIndex((s) => s.person === p));
    slots.forEach((s, id) => {
      if (!s.person) this.bots.set(id, new Bot(id, Math.floor(random() * 2 ** 31)));
    });
  }

  /** Lets a bot play the unit of a person who is away, or gives it back to them. */
  botPlays(unitId: number, on: boolean): void {
    if (!on) this.bots.delete(unitId);
    else if (!this.bots.has(unitId)) this.bots.set(unitId, new Bot(unitId, this.seed + unitId));
  }

  /**
   * @param intents of the people, by unit id. Bots add their own.
   * @param onBot sees what every bot decided, for tests and debugging
   */
  step(intents: ReadonlyMap<number, Intent>, onBot?: (unitId: number, intent: Intent) => void): SimEvent[] {
    const all = new Map(intents);
    // All bots look at the same moment, before anyone moves.
    if (!this.world.over) {
      for (const bot of this.bots.values()) {
        const intent = bot.think(this.world);
        onBot?.(bot.unitId, intent);
        all.set(bot.unitId, intent);
      }
    }
    return this.world.step(all);
  }
}

// One match: who plays in which team, with bots in the places nobody took.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import type { TeamList } from '../data/modes';
import { CHAMPION_KEYS, type ChampionPick } from '../data/picks';
import type { UnitDef } from '../data/types';
import { Bot } from './bot';
import type { Plan } from './botPlan';
import type { ArenaMap } from './map';
import { matchNames } from './names';
import { seededRandom, type Random } from './random';
import { SkeletonBrain } from './skeletonBrain';
import type { Intent, Team } from './unit';
import { World, type HelperSlot, type SimEvent, type WorldExtras } from './world';

/** A person in the match. Teams count from 1. */
export interface Person {
  team: Team;
  champion: ChampionPick;
  /** What the others see over the unit. */
  name?: string;
}

/** The helpers that a match keeps in reserve, for the server and for each page: both have to count the same ids. */
export function reserve(slots: readonly { team: Team; champion: ChampionKey }[]): HelperSlot[] {
  // One more than can live at once, so that one can still fall while the next one rises.
  return slots.flatMap(({ team, champion }, owner) => {
    const effect = (CHAMPIONS[champion] as UnitDef).skill?.effect;
    return Array<HelperSlot>(effect?.kind === 'summon' ? effect.most + 1 : 0).fill({ team, owner, def: SKELETON_DEF, kind: SKELETON });
  });
}

/**
 * Which team starts where, by chance: the starts that so many teams use, in another order. They are chosen so that
 * they are as far from each other as can be, so nobody gets one of the others.
 */
export function shuffledStarts(teams: number, random: Random): number[] {
  const starts = Array.from({ length: teams }, (_, i) => i + 1);
  for (let i = teams - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [starts[i], starts[other]] = [starts[other], starts[i]];
  }
  return starts;
}

export class Match {
  readonly world: World;
  /** The start that each team got, see `WorldExtras`. */
  readonly starts: readonly number[];
  /** Unit id of each person, in the order they were given. */
  readonly people: number[];
  /** By unit id. They stay for the whole match, also when a bot plays on for someone. */
  readonly names: readonly string[];
  private readonly bots = new Map<number, Bot>();
  /** Of the helpers, also of those in reserve. */
  private readonly brains: readonly SkeletonBrain[];

  /**
   * Boxes are there in every real match; only tests and the balance tool leave them out.
   * `champions` are those that random may give, all if nothing is said.
   * The same seed and the same Intents always give the same match.
   */
  constructor(map: ArenaMap, { teams, bots, boxes = true, champions = CHAMPION_KEYS, ...extras }: TeamList & WorldExtras & { champions?: readonly ChampionKey[] }, people: readonly Person[], private readonly seed: number) {
    const random = seededRandom(seed);
    const waiting = [...people];
    const slots = teams.flatMap((size, i) => {
      const team = i + 1;
      const picks = [...(bots?.[i] ?? [])];
      const places = Array.from({ length: size }, () => {
        const found = waiting.findIndex((p) => p.team === team);
        const person = found < 0 ? undefined : waiting.splice(found, 1)[0];
        return { person, pick: person ? person.champion : (picks.shift() ?? 'random') };
      });
      const taken = places.map((p) => p.pick).filter((pick) => pick !== 'random');
      return places.map(({ person, pick }) => {
        if (pick !== 'random') return { team, champion: pick, person };
        // A surprise for a person is any champion. Bots take one that their team does not have yet.
        const free = person ? [] : champions.filter((k) => !taken.includes(k));
        const options = free.length ? free : champions;
        const champion: ChampionKey = options[Math.floor(random() * options.length)];
        taken.push(champion);
        return { team, champion, person };
      });
    });
    if (waiting.length) throw new Error(`No place for ${waiting.length} of the players`);
    const helpers = reserve(slots);
    this.starts = extras.starts ?? shuffledStarts(teams.filter((size) => size > 0).length, seededRandom(seed + 4));
    this.world = new World(map, slots.map(({ team, champion }) => ({ team, def: CHAMPIONS[champion] })), { boxes, helpers, ...extras, starts: this.starts }, seed);
    this.brains = this.world.all.slice(slots.length).map((u) => new SkeletonBrain(u.id, seed));
    for (const unit of this.world.players) unit.protect();
    this.people = people.map((p) => slots.findIndex((s) => s.person === p));
    // Random numbers of their own, so that names change nothing else in the match.
    this.names = matchNames(slots.map((s) => (s.person ? (s.person.name ?? 'Player') : null)), seededRandom(seed + 3));
    slots.forEach((s, id) => {
      if (!s.person) this.bots.set(id, new Bot(id, Math.floor(random() * 2 ** 31)));
    });
  }

  /** What a bot is up to, for tests and debugging. */
  planOf(unitId: number): Plan {
    return this.bots.get(unitId)?.plan ?? 'fight';
  }

  /** Lets a bot play the unit of a person who is away, or gives it back to them. */
  botPlays(unitId: number, on: boolean): void {
    if (!on) this.bots.delete(unitId);
    else if (!this.bots.has(unitId)) this.bots.set(unitId, new Bot(unitId, this.seed + unitId));
  }

  /**
   * @param intents of the people, by unit id. Bots add their own.
   * @param onBot sees what every bot and helper decided, for tests and debugging
   */
  step(intents: ReadonlyMap<number, Intent>, onBot?: (unitId: number, intent: Intent) => void): SimEvent[] {
    const all = new Map(intents);
    // All bots look at the same moment, before anyone moves.
    if (!this.world.over && !this.world.startsIn) {
      for (const mind of [...this.bots.values(), ...this.brains]) {
        const intent = mind.think(this.world);
        onBot?.(mind.unitId, intent);
        all.set(mind.unitId, intent);
      }
    }
    return this.world.step(all);
  }
}

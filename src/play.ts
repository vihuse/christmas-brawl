// One match as the Game sees it. Offline the sim runs here; online it runs on a server.
import { FixedClock } from './sim/clock';
import type { Match } from './sim/match';
import type { Intent, Team, Unit } from './sim/unit';
import type { SimEvent, WorldView } from './sim/world';

/** What a match asks of the rest of the client, once per sim step. */
export interface PlayHooks {
  intent(): Intent;
  /** The state has moved on by one step. */
  stepped(): void;
}

export interface Play {
  readonly world: WorldView;
  /** The player's unit. The same object for the whole match. */
  readonly me: Unit;
  readonly online: boolean;
  /** The team of every unit that the match began with. */
  readonly slots: readonly Team[];
  /** What every unit is called, by its id. */
  readonly names: readonly string[];
  /**
   * @param dt seconds since the last frame, 0 while the picture stands still. Online time never waits
   * @param events gets what happened, for animations and effects
   * @returns 0 to 1, how far the screen is from the previous step to the latest one
   */
  advance(dt: number, events: SimEvent[]): number;
}

export class OfflinePlay implements Play {
  readonly online = false;
  readonly me: Unit;
  readonly slots: readonly Team[];
  readonly names: readonly string[];
  private readonly clock = new FixedClock();
  private readonly intents = new Map<number, Intent>();
  /** Where the events of this frame go. */
  private events: SimEvent[] = [];
  private readonly step = () => {
    this.intents.clear();
    this.intents.set(this.me.id, this.hooks.intent());
    for (const event of this.match.step(this.intents)) this.events.push(event);
    this.hooks.stepped();
  };

  constructor(private readonly match: Match, private readonly hooks: PlayHooks) {
    this.me = match.world.units[match.people[0]];
    this.slots = match.world.units.map((u) => u.team);
    this.names = match.names;
  }

  get world(): WorldView {
    return this.match.world;
  }

  advance(dt: number, events: SimEvent[]): number {
    this.events = events;
    return this.clock.advance(dt, this.step);
  }
}

// One room on the server: friends join it, pick, and the host starts matches. During a match it
// takes Intents and sends each player what their team may see. Runs in a page (?net=local) and
// in a Cloudflare Durable Object (server/worker.ts), so it knows neither.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MODES, type ModeKey } from '../data/modes';
import type { UnitDef } from '../data/types';
import { canSee } from '../sim/targeting';
import type { ArenaMap } from '../sim/map';
import { Match } from '../sim/match';
import type { Intent, Team, Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import { InputQueue } from './inputQueue';
import {
  readClientMessage,
  SNAPSHOT_EVERY,
  type RoomPlayer,
  type ServerMessage,
  type Snapshot,
  type WireShot,
  type WireUnit,
} from './messages';

const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits;
const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
/** The biggest mode has 4 places. */
export const MOST_PLAYERS = 4;
/** Steps after the end of a match before the room is free again, so the last hit is seen. */
const END_STEPS = 60;
/**
 * Steps without any input from anyone before a match ends anyway: 60 s. Phones that were locked
 * would otherwise keep the server awake for nothing, and the free plan counts that time.
 */
const IDLE_STEPS = 60 * 30;

/** What a room must remember of a player while its server sleeps (Cloudflare's hibernation). */
export type SavedPlayer = RoomPlayer;

/** Someone in the room. */
interface Player extends RoomPlayer {
  send: (message: ServerMessage) => void;
  /** Their unit in this match, or null if they joined during it. The same object until it ends. */
  unit: Unit | null;
  inputs: InputQueue;
  events: Snapshot['events'];
}

/** The way into a room for one connection. */
export interface Seat {
  /** Takes a message as it came over the line. Ignores anything that makes no sense. */
  receive(text: string): void;
  leave(): void;
  /** For hibernation: what to give `join` to get this seat back. */
  saved(): SavedPlayer;
}

export class Room {
  private readonly players: Player[] = [];
  private nextId = 1;
  private mode: ModeKey = 'duel';
  private match: Match | null = null;
  private matchId = 0;
  /** By unit id, also of units that are gone. */
  private defs: UnitDef[] = [];
  private tick = 0;
  private endIn = -1;
  /** The step of the last input from any player. */
  private heard = 0;

  /** @param random only picks the seed of each match */
  constructor(private readonly map: ArenaMap, private readonly random: () => number = Math.random) {}

  /**
   * @param saved a player of this room before its server slept
   * @returns null when the room is full
   */
  join(send: (text: string) => void, saved?: SavedPlayer): Seat | null {
    if (!saved && this.players.length >= MOST_PLAYERS) {
      send(JSON.stringify({ t: 'full' } satisfies ServerMessage));
      return null;
    }
    const id = saved?.id ?? this.nextId;
    this.nextId = Math.max(this.nextId, id + 1);
    const player: Player = {
      id,
      name: saved?.name ?? `Player ${id}`,
      champion: saved?.champion ?? 'archer',
      team: saved?.team ?? this.freeTeam(),
      send: (m) => send(JSON.stringify(m)),
      unit: null,
      inputs: new InputQueue(),
      events: [],
    };
    this.players.push(player);
    this.players.sort((a, b) => a.id - b.id);
    if (saved) return this.seat(player);
    // A third friend in a duel: all of them fit in a free-for-all.
    if (this.players.length > places(this.mode) && !this.match) {
      this.mode = 'ffa';
      this.placeAll();
    }
    this.tell();
    return this.seat(player);
  }

  private seat(player: Player): Seat {
    return {
      receive: (text) => this.receive(player, text),
      leave: () => this.leave(player),
      saved: () => ({ id: player.id, name: player.name, champion: player.champion, team: player.team }),
    };
  }

  /** The mode, to keep while the server sleeps. */
  get savedMode(): ModeKey {
    return this.mode;
  }
  set savedMode(mode: ModeKey) {
    this.mode = mode;
  }

  /** A match is on: call `step` 30 times per second until it is over. */
  get playing(): boolean {
    return this.match !== null;
  }

  /** The running match, for tests. */
  get current(): Match | null {
    return this.match;
  }

  step(): void {
    const { match } = this;
    if (!match) return;
    this.tick++;
    const intents = new Map<number, Intent>();
    for (const { unit, inputs } of this.players) {
      const intent = inputs.take(this.tick);
      if (unit) intents.set(unit.id, intent);
    }
    const events = match.step(intents);
    const { units } = match.world;
    for (const player of this.players) {
      const { unit } = player;
      if (!unit) continue;
      for (const e of events) if (mayKnow(unit, e, units)) player.events.push([this.tick, e]);
      if (this.tick % SNAPSHOT_EVERY === 0) this.sendSnapshot(player, unit, match);
    }
    if (this.endIn < 0 && (this.decided(match) || this.tick - this.heard > IDLE_STEPS)) this.endIn = END_STEPS;
    if (this.endIn >= 0 && this.endIn-- === 0) this.end();
  }

  private receive(player: Player, text: string): void {
    const message = readClientMessage(text);
    if (!message) return;
    const host = player === this.players[0];
    switch (message.t) {
      case 'ping':
        return player.send({ t: 'pong', id: message.id });
      case 'input':
        if (message.match !== this.matchId || !player.unit) return;
        for (const wire of message.i) player.inputs.add(wire, this.tick + 1);
        this.heard = this.tick;
        if (message.p !== undefined) player.send({ t: 'pong', id: message.p });
        return;
      case 'hello':
        player.name = message.name;
        return this.tell();
      case 'pick':
        player.champion = message.champion;
        return this.tell();
      case 'team':
        if (message.team > MODES[this.mode].teams.length || this.room(message.team) <= 0) return;
        player.team = message.team;
        return this.tell();
      case 'mode':
        if (!host || this.match || this.players.length > places(message.mode)) return;
        this.mode = message.mode;
        this.placeAll();
        return this.tell();
      case 'start':
        if (host && !this.match && this.players.length <= places(this.mode)) this.start();
        return;
      case 'leave':
        // Back to the room screen: the unit stands still until the match is over.
        player.unit = null;
        return;
    }
  }

  private leave(player: Player): void {
    const at = this.players.indexOf(player);
    if (at < 0) return;
    this.players.splice(at, 1);
    if (!this.players.some((p) => p.unit)) this.end();
    else this.tell();
  }

  private start(): void {
    const { mode } = this;
    this.placeAll();
    const people = this.players.map(({ team, champion }) => ({ team, champion }));
    const match = new Match(this.map, MODES[mode], people, Math.floor(this.random() * 2 ** 31));
    this.match = match;
    this.matchId++;
    this.tick = 0;
    this.heard = 0;
    this.endIn = -1;
    const { units } = match.world;
    this.defs = units.map((u) => u.def);
    const slots = units.map(({ team, def }) => ({ team, champion: CHAMPION_KEYS.find((k) => CHAMPIONS[k] === def)! }));
    this.players.forEach((player, i) => {
      const you = match.people[i];
      Object.assign(player, { unit: units[you], inputs: new InputQueue(), events: [] });
      player.send({ t: 'start', match: this.matchId, mode, slots, you });
    });
    this.tell();
  }

  /** Over when every team with a person in it has its result. Bots may still fight on. */
  private decided({ world }: Match): boolean {
    return this.players.every((p) => !p.unit || world.resultFor(p.unit.team) !== 'playing');
  }

  private end(): void {
    this.match = null;
    for (const p of this.players) Object.assign(p, { unit: null, events: [] });
    this.tell();
  }

  /** How many more fit into a team. */
  private room(team: Team, without?: Player): number {
    const size = MODES[this.mode].teams[team - 1] ?? 0;
    return size - this.players.filter((p) => p.team === team && p !== without).length;
  }

  /** The team with the most room, the first of them if several. */
  private freeTeam(without?: Player): Team {
    const teams = MODES[this.mode].teams.map((_, i) => i + 1);
    return teams.reduce((best, t) => (this.room(t, without) > this.room(best, without) ? t : best), 1);
  }

  /** After a change of mode: everyone in a team that exists and has a place for them. */
  private placeAll(): void {
    const placed: Player[] = [];
    for (const p of this.players) {
      const size = MODES[this.mode].teams[p.team - 1] ?? 0;
      if (placed.filter((q) => q.team === p.team).length >= size) p.team = 0;
      else placed.push(p);
    }
    for (const p of this.players) {
      if (p.team) continue;
      p.team = this.freeTeam(p);
      placed.push(p);
    }
  }

  /** Tells everyone who is in the room. */
  private tell(): void {
    const players = this.players.map(({ id, name, champion, team }) => ({ id, name, champion, team }));
    const host = this.players[0]?.id ?? 0;
    for (const p of this.players) p.send({ t: 'room', you: p.id, host, mode: this.mode, players, playing: this.match !== null });
  }

  private sendSnapshot(player: Player, me: Unit, { world }: Match): void {
    const { units, projectiles, places } = world;
    player.send({
      t: 'snap',
      match: this.matchId,
      tick: this.tick,
      got: player.inputs.takeArrivals(),
      // The rule that matters most here: what a team cannot see never leaves the server.
      units: units.filter((u) => u !== me && canSee(me.team, u, units)).map(packUnit),
      shots: projectiles.map(({ id, owner, shot, x, z, dir, left }): WireShot => {
        const special = this.defs[owner].basic !== shot;
        return [id, owner, special ? 1 : 0, round(x), round(z), round(dir.x, 5), round(dir.z, 5), round(left)];
      }),
      events: player.events,
      places: [...places],
      me: units.includes(me) ? me.save() : null,
    });
    player.events = [];
  }
}

/** How many people a mode has places for. */
const places = (mode: ModeKey) => MODES[mode].teams.reduce((a, b) => a + b, 0);

/** Deaths are known to all, like the places. Everything else only if the team sees the unit. */
function mayKnow(me: Unit, event: SimEvent, units: readonly Unit[]): boolean {
  if (event.type === 'death' || event.unit === me.id) return true;
  const unit = units.find((u) => u.id === event.unit);
  return unit !== undefined && canSee(me.team, unit, units);
}

function packUnit({ id, x, z, facing, gait, hp, regenerating, status }: Unit): WireUnit {
  return [
    id, round(x), round(z), round(facing), round(gait, 2),
    // Rounded up, or someone with a sliver of HP left would look dead.
    Math.ceil(hp * 10) / 10,
    regenerating ? 1 : 0,
    status.save().map(([kind, left, amount]) => [kind, round(left, 2), amount]),
  ];
}

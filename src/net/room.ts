// One room on the server: friends join it, pick and say that they are ready. During a match it
// takes Intents and sends each player what their team may see. Runs in a page (?net=local) and
// in a Cloudflare Durable Object (server/worker.ts), so it knows neither.
//
// Rules that keep a room usable whatever people do:
//  - a player is known by the secret key of their device. Who comes back gets the same place,
//    and their unit if it still fights; a bot plays it meanwhile
//  - there is always a host who is really there, as long as anyone is
//  - a match that no person plays for 60 s ends, and a room that nobody is in for 10 min expires
//  - a match starts a moment after everyone who is there is ready, once none of them still plays
//  - who looks at something else for 15 s, such as to send the link, does not count as there. They
//    keep their place, and a bot plays for them if a match starts
//  - a match that a bug stops, or a restart of the server, ends without a result. The room goes on
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { matchName } from '../data/modes';
import type { ChampionPick } from '../data/picks';
import { START } from '../data/rules';
import type { UnitDef } from '../data/types';
import { canSee, seesTrap } from '../sim/targeting';
import type { ArenaMap } from '../sim/map';
import { Match } from '../sim/match';
import type { Intent, Unit } from '../sim/unit';
import { isArenaEvent, STEP, type SimEvent, type World } from '../sim/world';
import { ActivityWatch, IDLE_LIMIT } from './idle';
import { InputQueue } from './inputQueue';
import { Lobby, type LobbyPlan } from './lobby';
import {
  PROTOCOL,
  readClientMessage,
  readIntent,
  SNAPSHOT_EVERY,
  type ClientMessage,
  type Goodbye,
  type LostMatch,
  type RoomPlayer,
  type ServerMessage,
  type Snapshot,
  type WireScore, type WireTrap,
  type WireShot,
  type WireUnit,
} from './messages';

const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits;
const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
const keyOf = (def: UnitDef) => CHAMPION_KEYS.find((k) => CHAMPIONS[k] === def)!;

/** Steps after the end of a match before the room is free again, so the last hit is seen. */
const END_STEPS = 60;
/**
 * Steps without any person doing anything before a match ends anyway. Phones that were locked or
 * put down would otherwise keep the server awake for nothing, and the free plan counts that time.
 */
const IDLE_STEPS = IDLE_LIMIT * 30;
/** Steps without input before a bot plays someone's unit: 3 s. */
const BOT_AFTER = 3 * 30;
/** Steps without input before nobody waits for a player any more: 10 s. */
const GIVEN_UP = 10 * 30;

/** All in ms. A lost line keeps its place this long, and who left can come back as the same player. */
const KEEP_PLACE = 60_000;
/** A host whose line is lost stays host for this long. */
const KEEP_HOST = 10_000;
/** Nobody waits any more for a player whose page is hidden for this long. */
export const HIDDEN = 15_000;
/** Such a host stays host for this long, also if their phone closes the line. */
const KEEP_HIDDEN_HOST = 60_000;
/** From the moment that everyone is ready. The match itself counts down again, see `START`. */
export const COUNTDOWN = START.room * 1000;
/** A room keeps its code for this long after the last sign of life from a person. */
const KEEP_ROOM = 10 * 60_000;
/** How often to look for lines that died without a word, while people wait in the room. */
const LOOK_EVERY = 60_000;
/** Lines give a sign of life every 30 s. After this long without one they count as lost. */
const SILENT = 75_000;

/** More messages than this in 5 s are not a person playing: about 17 per second are normal. */
const MOST_MESSAGES = 400;
const FLOOD_WINDOW = 5000;

/** A connection as the room sees it. */
export interface Line {
  send(text: string): void;
  close(): void;
  /** When the line last gave a sign of life that the room did not see, in ms. */
  heard?(): number;
}

/** The room's end of one connection. */
export interface Seat {
  /** Takes a message as it came over the line. Ignores anything that makes no sense. */
  receive(text: string): void;
  /** The line is gone. */
  closed(): void;
  /** Id of the player on it, once they said hello. */
  readonly player: number | null;
}

interface Player extends Omit<RoomPlayer, 'away' | 'champion'> {
  champion: ChampionPick;
  key: string;
  /** Not a person: only host while nobody else is there. */
  guest: boolean;
  line: Line | null;
  /** When the last message came. */
  heard: number;
  /** Since when their line is gone or silent, or null. */
  awaySince: number | null;
  /** Since when their page is hidden, or null. */
  hiddenSince: number | null;
  /** It has been hidden for so long that nobody waits for them. */
  asleep: boolean;
  /** The match started while their page was hidden: they come into it when they are back. */
  missed: boolean;
  /** Their unit in this match, or null. The same object until it ends. */
  unit: Unit | null;
  /** On the screen of the match, not in the room. */
  playing: boolean;
  /** The step of the last input. */
  lastInput: number;
  inputs: InputQueue;
  activity: ActivityWatch;
  events: Snapshot['events'];
  /** The last scores that they got, as text. */
  scored: string;
  /** The traps as last sent, likewise. */
  trapped: string;
}

type SavedPlayer = Pick<Player, 'id' | 'key' | 'guest' | 'name' | 'champion' | 'team' | 'awaySince' | 'hiddenSince' | 'asleep' | 'ready' | 'heard'>;

/** What survives a sleep or a restart of the server. Not the match: that keeps the server awake. */
export interface SavedRoom {
  /** The protocol of the server that wrote it. Another version cannot read it. */
  v: number;
  plan: LobbyPlan;
  host: number;
  nextId: number;
  matchId: number;
  emptySince: number | null;
  startAt: number | null;
  looked: number;
  /** A match was on. It is lost if this is ever read. */
  playing: boolean;
  lost: LostMatch | null;
  players: SavedPlayer[];
  left: SavedPlayer[];
}

export interface RoomOptions {
  /** Only picks the seed of each match. */
  random?: () => number;
  /** In ms. */
  now?: () => number;
  /** Seconds that a match counts down before the fight, if not as in the data. For tests. */
  count?: number;
  /** Gets one line about every match, without names. */
  log?: (line: string) => void;
  /** Gets an error that stopped a match; the room goes on. Without it the error is thrown, so that tests see it. */
  failed?: (error: unknown) => void;
}

export class Room {
  private lobby = new Lobby<Player>();
  /** Who left a moment ago. */
  private left: Player[] = [];
  /** Someone made the room, and it has not been empty for too long since. */
  private exists = false;
  private host = 0;
  private nextId = 1;
  /** Since when no person has a line here. */
  private emptySince: number | null = null;
  private looked = 0;
  /** When the next match starts, if everyone stays ready. */
  private startAt: number | null = null;
  private match: Match | null = null;
  private matchId = 0;
  /** Of the players' units by id, also of those that are gone. Helpers are not in it: they have no shots. */
  private defs: UnitDef[] = [];
  private teams: number[] = [];
  private tick = 0;
  private endIn = -1;
  /** The step at which a person last did something. */
  private heard = 0;
  private wasBusy = false;
  private lostMatch: LostMatch | null = null;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly count: number;
  private readonly log: (line: string) => void;
  private readonly failed?: (error: unknown) => void;

  constructor(private readonly map: ArenaMap, { random = Math.random, now = Date.now, count = START.count, log = () => {}, failed }: RoomOptions = {}) {
    this.random = random;
    this.now = now;
    this.count = count;
    this.log = log;
    this.failed = failed;
  }

  /** A new line. Its player gets a place with the first message, the hello. */
  connect(line: Line): Seat {
    return this.seat(line, null);
  }

  /** For tests and for the server: a match is on, so call `step` 30 times per second. */
  get playing(): boolean {
    return this.match !== null;
  }
  get current(): Match | null {
    return this.match;
  }

  step(): void {
    try {
      this.advance();
    } catch (error) {
      if (!this.failed) throw error;
      this.failed(error);
      // Nothing of the broken match is read again: that could fail too.
      this.lostMatch = { match: this.matchId, why: 'error' };
      this.free();
    }
  }

  private advance(): void {
    const { match } = this;
    if (!match) return;
    this.tick++;
    const intents = new Map<number, Intent>();
    for (const p of this.players) {
      if (!p.unit) continue;
      const intent = p.inputs.take(this.tick);
      const here = p.playing && this.tick - p.lastInput <= BOT_AFTER;
      match.botPlays(p.unit.id, !here);
      if (here) intents.set(p.unit.id, intent);
    }
    const events = match.step(intents);
    const { units } = match.world;
    for (const player of this.players) {
      const { unit } = player;
      if (!unit || !player.playing || !player.line) continue;
      for (const e of events) if (mayKnow(unit, e, units)) player.events.push([this.tick, asKnown(unit, e, match.world)]);
      if (this.tick % SNAPSHOT_EVERY === 0) this.sendSnapshot(player, unit, match);
    }
    if (this.endIn < 0 && (this.decided() || this.tick - this.heard > IDLE_STEPS)) this.endIn = END_STEPS;
    if (this.endIn >= 0 && this.endIn-- === 0) return this.end();
    if (this.tick % 30 === 0 || this.startAt !== null) this.upkeep();
    if (this.busy !== this.wasBusy) this.tell();
  }

  /**
   * Everything that happens just because time passes. Call it when `due` has come.
   */
  upkeep(): void {
    const now = this.now();
    let changed = false;
    this.left = this.left.filter((p) => now - p.awaySince! < KEEP_PLACE || this.stillFights(p));
    if (!this.match && now - this.looked >= LOOK_EVERY) {
      this.looked = now;
      for (const p of this.players) {
        if (!p.line) continue;
        const heard = lastHeard(p);
        const silent = now - heard > SILENT;
        if (silent === (p.awaySince !== null)) continue;
        p.awaySince = silent ? heard : null;
        changed = true;
      }
    }
    for (const p of this.players) {
      if (p.asleep || p.hiddenSince === null || now - p.hiddenSince < HIDDEN) continue;
      p.asleep = changed = true;
    }
    for (const p of [...this.players]) {
      if (p.line || p.awaySince === null || now - p.awaySince < KEEP_PLACE || this.stillFights(p)) continue;
      this.lobby.leave(p);
      changed = true;
    }
    // Lines of sleeping phones can stay open for hours. A room must not wait for them, nor for fake players.
    const sign = this.lastSign;
    if (sign !== null && now - sign >= KEEP_ROOM) {
      for (const p of this.players) if (p.line) this.bye(p.line, 'gone');
      this.clear();
    }
    if (this.findHost() || changed) this.tell();
    if (this.startAt !== null && now >= this.startAt) {
      this.start();
      this.tell();
    }
  }

  /** When `upkeep` has something to do next, in ms, or null. During a match `step` takes care of it. */
  get due(): number | null {
    if (this.match || !this.exists) return null;
    const times = this.left.map((p) => p.awaySince! + KEEP_PLACE);
    if (this.startAt !== null) times.push(this.startAt);
    for (const p of this.players) {
      if (p.awaySince !== null && !p.line) times.push(p.awaySince + KEEP_PLACE);
      if (p.hiddenSince !== null && !p.asleep) times.push(p.hiddenSince + HIDDEN);
      // Only worth waking up for if someone else could be host.
      if (p.id === this.host && hostUntil(p) < Infinity && this.players.some((o) => o !== p && isHere(o))) times.push(hostUntil(p));
    }
    if (this.lastSign !== null) times.push(this.lastSign + KEEP_ROOM);
    if (this.players.filter((p) => p.line).length > 1) times.push(this.looked + LOOK_EVERY);
    return times.length ? Math.min(...times) : null;
  }

  /** Null for a room that nobody made, or that has expired. */
  save(): SavedRoom | null {
    if (!this.exists) return null;
    const pack = ({ id, key, guest, name, champion, team, awaySince, hiddenSince, asleep, ready, heard }: Player): SavedPlayer => ({
      id, key, guest, name, champion, team, awaySince, hiddenSince, asleep, ready, heard,
    });
    return {
      v: PROTOCOL,
      plan: this.lobby.plan,
      host: this.host,
      nextId: this.nextId,
      matchId: this.matchId,
      emptySince: this.emptySince,
      startAt: this.startAt,
      looked: this.looked,
      playing: this.playing,
      lost: this.lostMatch,
      players: this.players.map(pack),
      left: this.left.map(pack),
    };
  }

  /**
   * Makes the room what it was before the server slept.
   * @param lines that are still open, with the player on each
   */
  load(saved: SavedRoom, lines: readonly { line: Line; player: number }[]): Seat[] {
    const now = this.now();
    const unpack = (p: SavedPlayer) => this.player(p);
    this.exists = true;
    this.lobby = new Lobby(saved.plan, saved.players.map(unpack));
    this.left = saved.left.map(unpack);
    Object.assign(this, { host: saved.host, nextId: saved.nextId, matchId: saved.matchId, emptySince: saved.emptySince, startAt: saved.startAt ?? null, looked: saved.looked ?? now });
    this.lostMatch = saved.playing ? { match: saved.matchId, why: 'restart' } : (saved.lost ?? null);
    const seats = lines.map(({ line, player }) => {
      const p = this.players.find((q) => q.id === player) ?? null;
      if (p) p.line = line;
      return this.seat(line, p);
    });
    for (const p of this.players) if (!p.line) p.awaySince ??= now;
    if (!this.hasPerson) this.emptySince ??= now;
    return seats;
  }

  /** When a person last gave a sign of life. Null if there never was one. */
  private get lastSign(): number | null {
    const signs = this.players.filter((p) => p.line && !p.guest).map(lastHeard);
    if (this.emptySince !== null) signs.push(this.emptySince);
    return signs.length ? Math.max(...signs) : null;
  }

  private get players(): Player[] {
    return this.lobby.people;
  }

  private player(saved: SavedPlayer): Player {
    return { ...saved, heard: saved.heard ?? this.now(), hiddenSince: saved.hiddenSince ?? null, asleep: saved.asleep ?? false, missed: false, line: null, unit: null, playing: false, lastInput: 0, inputs: new InputQueue(), activity: new ActivityWatch(), events: [], scored: '', trapped: '' };
  }

  private seat(line: Line, player: Player | null): Seat {
    let me = player;
    let count = 0;
    let since = this.now();
    const room = this;
    return {
      get player() {
        return me?.id ?? null;
      },
      receive: (text) => {
        const now = room.now();
        if (now - since > FLOOD_WINDOW) [since, count] = [now, 0];
        if (++count > MOST_MESSAGES) return room.bye(line, 'flood');
        const message = readClientMessage(text);
        if (!message) return;
        if (message.t === 'hello') me ??= room.hello(line, message);
        // Not any more if the player went on with another line, or left.
        else if (me?.line === line) room.receive(me, message);
      },
      closed: () => {
        if (me?.line === line) room.lost(me);
      },
    };
  }

  private bye(line: Line, why: Goodbye): null {
    line.send(JSON.stringify({ t: 'bye', why } satisfies ServerMessage));
    line.close();
    return null;
  }

  private hello(line: Line, { v, key, name, champion, plan, guest = false }: Extract<ClientMessage, { t: 'hello' }>): Player | null {
    if (v !== PROTOCOL) return this.bye(line, 'old');
    this.upkeep();
    let me = this.players.find((p) => p.key === key);
    if (!me) {
      if (!this.exists && !plan) return this.bye(line, 'gone');
      const back = this.left.find((p) => p.key === key);
      // A new room must not land in one that is in use. Who made it and comes back is in `left`.
      if (this.exists && plan && !back && this.players.length) return this.bye(line, 'taken');
      if (plan && !back) {
        this.clear();
        this.lobby.change(plan);
        this.exists = true;
      }
      me = back ?? this.player({ id: this.nextId, key, guest, name, champion, team: 0, awaySince: null, hiddenSince: null, asleep: false, ready: false, heard: this.now() });
      const host = this.players.find((p) => p.id === this.host);
      if (!this.lobby.join(me, me.team, host?.team)) return this.bye(line, 'full');
      this.players.sort((a, b) => a.id - b.id);
      this.nextId = Math.max(this.nextId, me.id + 1);
      this.left = this.left.filter((p) => p !== me);
    } else if (me.line && me.line !== line) {
      // The same device with a new line: the old one is dead, or another tab.
      const old = me.line;
      me.line = null;
      this.bye(old, 'moved');
    }
    Object.assign(me, { line, name, champion, awaySince: null, hiddenSince: null, asleep: false, heard: this.now() });
    me.ready = false;
    if (!me.guest) this.emptySince = null;
    this.looked ||= this.now();
    this.findHost();
    // Back into the match, if their unit has lived on with the bot.
    if (this.stillFights(me)) this.enter(me);
    this.tell();
    return me;
  }

  private receive(player: Player, message: ClientMessage): void {
    player.heard = this.now();
    if (player.awaySince !== null) {
      player.awaySince = null;
      this.findHost();
      this.tell();
    }
    if (message.t === 'hidden' && message.on) {
      player.hiddenSince ??= this.now();
      return;
    }
    // Whatever else comes, such as a tap, is from someone who sees the page.
    if (message.t !== 'ping' && player.hiddenSince !== null) this.shown(player);
    const isHost = player.id === this.host;
    switch (message.t) {
      case 'ping':
        return this.send(player, { t: 'pong', id: message.id });
      case 'input':
        if (message.match !== this.matchId || !player.unit || !player.playing) return;
        for (const wire of message.i) player.inputs.add(wire, this.tick + 1);
        player.lastInput = this.tick;
        // Who only watches their skeletons can do nothing, but is there.
        if (!player.guest && this.match && !this.match.world.hasPlayer(player.unit.team)) this.heard = this.tick;
        // Every one of them, so that the watch knows the last aim.
        for (const wire of message.i) if (player.activity.active(readIntent(wire)) && !player.guest) this.heard = this.tick;
        if (message.p !== undefined) this.send(player, { t: 'pong', id: message.p });
        return;
      case 'pick':
        player.champion = message.champion;
        return this.tell();
      case 'team':
        if (this.lobby.move(player, message.team)) this.startAt = null;
        return this.tell();
      case 'botPick':
        if (isHost) this.lobby.pickBot(message.team, message.nth, message.champion);
        return this.tell();
      case 'turn':
      case 'plan':
        if (isHost) {
          if (message.t === 'plan') this.lobby.change(message.plan);
          else this.lobby.turn(message.team, message.on);
          // The countdown begins again, so that everyone sees the change.
          this.startAt = null;
        }
        // Also when refused, so that the screen shows what is true.
        return this.tell();
      case 'ready':
        player.ready = message.on;
        return this.tell();
      case 'leave':
        player.playing = false;
        return this.tell();
      case 'return':
        if (this.stillFights(player)) this.enter(player);
        return this.tell();
      case 'quit':
        return this.quit(player);
    }
  }

  /** Someone looks at the page again. */
  private shown(player: Player): void {
    const { asleep, missed } = player;
    Object.assign(player, { hiddenSince: null, asleep: false, missed: false });
    if (missed && this.stillFights(player)) this.enter(player);
    if (this.findHost() || asleep || missed) this.tell();
  }

  private quit(player: Player): void {
    const { line } = player;
    Object.assign(player, { line: null, playing: false, awaySince: this.now(), ready: false });
    if (player.unit) this.match?.botPlays(player.unit.id, true);
    this.lobby.leave(player);
    this.left.push(player);
    line?.close();
    this.gone();
  }

  /** The line broke. The place stays theirs for a while. */
  private lost(player: Player): void {
    // The minute starts now, also after a long silence: a phone may close the line late.
    Object.assign(player, { line: null, playing: false, awaySince: this.now(), ready: false });
    this.gone();
  }

  private get hasPerson(): boolean {
    return this.players.some((p) => p.line && !p.guest);
  }

  private gone(): void {
    if (!this.hasPerson) this.emptySince ??= this.now();
    this.findHost();
    this.tell();
  }

  private clear(): void {
    if (this.match) this.end();
    // Whoever is left must not go on talking to the next room.
    for (const p of this.players) p.line = null;
    this.lobby = new Lobby<Player>();
    this.left = [];
    this.exists = false;
    this.host = 0;
    this.emptySince = null;
    this.startAt = null;
    this.lostMatch = null;
  }

  /** Someone who is there has to be host. Who was host stays it through a short break. */
  private findHost(): boolean {
    const host = this.players.find((p) => p.id === this.host);
    const here = this.players.filter(isHere);
    const person = here.find((p) => !p.guest);
    const stays = host && this.now() < hostUntil(host);
    if (stays && !(host.guest && person)) return false;
    const next = person ?? here[0] ?? host ?? this.players[0];
    const changed = (next?.id ?? 0) !== this.host;
    this.host = next?.id ?? 0;
    return changed;
  }

  /** Also while their unit waits for its respawn. */
  private stillFights({ unit }: Player): boolean {
    return this.match !== null && unit !== null && this.endIn < 0 && this.match.world.resultFor(unit.team) === 'playing';
  }

  /** Someone who is there has not got their result yet. */
  private get busy(): boolean {
    const { match } = this;
    if (!match || this.endIn >= 0) return false;
    return this.players.some(
      (p) => p.playing && p.unit && this.tick - p.lastInput <= GIVEN_UP && match.world.resultFor(p.unit.team) === 'playing',
    );
  }

  /** Every person who is there wants to play, and can. Nobody waits for who is away. */
  private get allReady(): boolean {
    const here = this.players.filter(isHere);
    return here.some((p) => !p.guest) && here.every((p) => p.ready) && !this.busy;
  }

  private start(): void {
    for (const p of this.players) p.ready = false;
    this.startAt = null;
    if (this.match) this.end();
    const people = this.players.map(({ team, champion, name }) => ({ team, champion, name }));
    this.lostMatch = null;
    const match = new Match(this.map, { ...this.lobby.game, countdown: this.count }, people, Math.floor(this.random() * 2 ** 31));
    this.match = match;
    this.matchId++;
    this.tick = 0;
    this.heard = 0;
    this.endIn = -1;
    this.defs = match.world.players.map((u) => u.def);
    this.teams = match.world.players.map((u) => u.team);
    this.players.forEach((player, i) => {
      // Who is away gets a unit too. A bot plays it until they are back.
      const sees = player.line !== null && player.hiddenSince === null;
      Object.assign(player, { unit: match.world.players[match.people[i]], lastInput: sees ? 0 : -BOT_AFTER, missed: !sees });
      if (sees) this.enter(player);
    });
  }

  /** Shows a player the match, from its start or in the middle of it. */
  private enter(player: Player): void {
    const { teams } = this;
    Object.assign(player, { playing: true, missed: false, inputs: new InputQueue(), events: [], scored: '', trapped: '' });
    this.send(player, {
      t: 'start',
      match: this.matchId,
      tick: this.tick,
      begins: Math.round(this.count / STEP),
      slots: this.defs.map((def, id) => ({ team: teams[id], champion: keyOf(def), name: this.match!.names[id] })),
      starts: this.match!.starts,
      you: player.unit!.id,
      // Nothing about helpers: the page makes the same reserve, and snapshots show those that this team sees.
      gone: this.match!.world.players.filter((u) => !u.alive).map((u) => [u.id, round(u.deadTime), u.respawnDelay]),
      arena: this.match!.world.arena.saved(),
    });
  }

  /** Over when everyone who is there has their result. Bots may still fight on. */
  private decided(): boolean {
    const { world } = this.match!;
    const there = this.players.filter((p) => p.playing && p.unit);
    if (there.length) return there.every((p) => world.resultFor(p.unit!.team) !== 'playing');
    // Only lost lines and hidden pages: they may come back. Without them it plays for nobody.
    return world.over || !this.players.some((p) => (!p.line || p.missed) && this.stillFights(p));
  }

  private end(): void {
    const { match } = this;
    if (!match) return;
    this.log(this.summary(match));
    this.free();
  }

  /** The match is gone, and everyone is back in the room. */
  private free(): void {
    this.match = null;
    this.endIn = -1;
    const now = this.now();
    this.looked = now;
    for (const p of this.players) {
      Object.assign(p, { unit: null, playing: false, missed: false, events: [] });
      // The minute to come back starts now.
      if (p.awaySince !== null && !p.line) p.awaySince = now;
    }
    for (const p of this.left) p.unit = null;
    this.tell();
  }

  /** For balance later: what was played, by whom (person or bot), and who won. No names. */
  private summary({ world }: Match): string {
    const people = new Set([...this.players, ...this.left].map((p) => p.unit?.id));
    const { teams } = this;
    const units = this.defs.map((def, id) => {
      const place = world.places.get(teams[id]);
      return `${keyOf(def)} ${people.has(id) ? 'person' : 'bot'} team ${teams[id]} place ${place ?? '?'}`;
    });
    return `match: ${matchName(sizes(teams))}, ${Math.round(this.tick * STEP)} s, ${units.join(', ')}`;
  }

  /** Tells everyone who is in the room. */
  private tell(): void {
    const now = this.now();
    if (!this.allReady) this.startAt = null;
    else this.startAt ??= now + COUNTDOWN;
    const startsIn = this.startAt === null ? null : Math.max(0, Math.round(this.startAt - now));
    // What the other teams picked never leaves the server before the match: nobody can pick against it.
    const playersFor = (me: Player): RoomPlayer[] =>
      this.players.map(({ id, name, champion, team, awaySince, asleep, ready }) => ({
        id, name, champion: team === me.team ? champion : null, team, away: awaySince !== null || asleep, ready,
      }));
    const { plan } = this.lobby;
    const busy = (this.wasBusy = this.busy);
    for (const p of this.players) {
      this.send(p, { t: 'room', you: p.id, host: this.host, plan, players: playersFor(p), busy, startsIn, playing: p.playing, canReturn: !p.playing && this.stillFights(p), ...(this.lostMatch && { lost: this.lostMatch }) });
    }
  }

  private send(player: Player, message: ServerMessage): void {
    player.line?.send(JSON.stringify(message));
  }

  private sendSnapshot(player: Player, me: Unit, { world }: Match): void {
    const { units, projectiles, places } = world;
    // Those of the others only after the end: they would tell what happens where nobody of this team looks.
    const isOut = world.resultFor(me.team) !== 'playing';
    const scores = world.scores.flatMap((s, id): WireScore[] => (isOut || id === me.id ? [[id, s.kills, s.deaths, s.assists, Math.round(s.damage), Math.round(s.healing)]] : []));
    const scored = JSON.stringify(scores);
    const isNew = scored !== player.scored;
    player.scored = scored;
    // Who is out may watch, and tell others what they see.
    const traps = (isOut ? [] : world.traps).filter((t) => seesTrap(me.team, t, units)).map(({ id, owner, x, z, arming }): WireTrap => [id, owner, round(x), round(z), round(arming, 2)]);
    // Not again only because time goes by: the page counts too.
    const trapped = traps.map(([id, , , , arming]) => (arming > 0 ? id : -id)).join();
    const otherTraps = trapped !== player.trapped;
    player.trapped = trapped;
    const ready = world.players.filter((u) => u !== me && u.team === me.team && u.alive && u.skillReady).map((u) => u.id);
    this.send(player, {
      t: 'snap',
      match: this.matchId,
      tick: this.tick,
      got: player.inputs.takeArrivals(),
      // The rule that matters most here: what a team cannot see never leaves the server. After the end everyone sees the winners.
      units: units.filter((u) => u !== me && (world.over || canSee(me.team, u, units))).map(packUnit),
      shots: projectiles.map(({ id, owner, shot, x, z, dir, left }): WireShot => {
        const special = this.defs[owner].basic !== shot;
        return [id, owner, special ? 1 : 0, round(x), round(z), round(dir.x, 5), round(dir.z, 5), round(left)];
      }),
      events: player.events,
      places: [...places],
      ...(ready.length && { ready }),
      ...(isNew && { scores }),
      ...(otherTraps && { traps }),
      me: units.includes(me) ? me.save() : null,
    });
    player.events = [];
  }
}

/** Others wait for them, and they can be host. */
const isHere = (p: Player) => p.awaySince === null && !p.asleep;

/** When this host has to give the role to someone who is there, in ms. */
function hostUntil({ awaySince, hiddenSince }: Player): number {
  if (hiddenSince !== null) return hiddenSince + KEEP_HIDDEN_HOST;
  return awaySince === null ? Infinity : awaySince + KEEP_HOST;
}

/** Cloudflare answers keep-alives without waking the room, so the line may know of a later one. */
const lastHeard = (p: Player) => Math.max(p.heard, p.line?.heard?.() ?? 0);

/** How many units each team has, from the team of each unit. */
const sizes = (teams: readonly number[]) => Array.from({ length: Math.max(...teams) }, (_, i) => teams.filter((t) => t === i + 1).length);

/** The map, deaths and respawns are known to all, like the places. So is the mark where someone comes back. Everything else, such as a new skeleton, only if the team sees the unit. */
function mayKnow(me: Unit, event: SimEvent, units: readonly Unit[]): boolean {
  if (isArenaEvent(event)) return true;
  if (event.type === 'death' || event.type === 'respawn' || event.type === 'respawnSoon' || event.type === 'trapBlast' || event.unit === me.id) return true;
  const unit = units.find((u) => u.id === event.unit);
  return unit !== undefined && canSee(me.team, unit, units);
}

/** Everyone may see a trap go off, but only its owner learns about victims whom their team does not see, and not once they are out. */
function asKnown(me: Unit, event: SimEvent, world: World): SimEvent {
  if (event.type !== 'trapBlast' || (event.unit === me.id && world.resultFor(me.team) === 'playing')) return event;
  return { ...event, caught: event.caught.filter((id) => canSee(me.team, world.all[id], world.units)) };
}

function packUnit({ id, x, z, facing, gait, hp, regenerating, status }: Unit): WireUnit {
  return [
    id, round(x), round(z), round(facing), round(gait, 2),
    // Rounded up, or someone with a sliver of HP left would look dead.
    Math.ceil(hp * 10) / 10,
    regenerating ? 1 : 0,
    status.save().map(([kind, left, amount, , low]) => (low ? [kind, round(left, 2), amount, low] : [kind, round(left, 2), amount])),
  ];
}

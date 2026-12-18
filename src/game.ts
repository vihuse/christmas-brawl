import type * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { arena01 } from './data/maps/arena01';
import { matchName, type Setup } from './data/modes';
import { Controls } from './input/controls';
import type { ScreenPoint } from './render/camera';
import { rangeProblems } from './render/framing';
import { MatchView, type ShownUnit } from './render/matchView';
import { OnlineClient } from './net/client';
import type { Connection } from './net/connection';
import { FIRST_PLAN, Lobby, type LobbyPlan } from './net/lobby';
import type { Goodbye, RoomPlayer } from './net/messages';
import type { OnlineMatch } from './net/onlineMatch';
import { SocketConnection } from './net/socket';
import { OfflinePlay, type Play, type PlayHooks } from './play';
import { parseMap } from './sim/map';
import { Match } from './sim/match';
import type { SimEvent } from './sim/world';
import { deviceKey } from './ui/deviceKey';
import { lastMatches, matchesText, saveMatch } from './ui/lastMatches';
import { DamageNumbers } from './ui/damageNumbers';
import { Hud } from './ui/hud';
import { MatchReport, type FrameWindow } from './ui/matchReport';
import { copyText } from './ui/perf';
import { Screens, type LobbyActions, type LobbyView, type Portraits } from './ui/screens';
import { storage } from './ui/storage';
import { SkillIcon } from './ui/skillIcon';

const KEYS =
  'Move: <b>WASD</b> | Aim: <b>mouse</b> | Attack: <b>left click</b> | Special: <b>E</b> or <b>right click</b> | Restart: <b>R</b> | Menu: <b>Esc</b>';
/** Seconds at the start of a match without network numbers for the report. */
const NET_SETTLES = 1;

/** The URL options that make the line slow, such as "lag=100 jitter=40". */
function lineOptions(): string {
  const params = new URLSearchParams(location.search);
  return ['lag', 'jitter', 'stall'].filter((name) => params.has(name)).map((name) => `${name}=${params.get(name)}`).join(' ');
}

/** The champion picked last time, if any. */
function pickedChampion(): ChampionKey | undefined {
  const key = storage.get('champion');
  return key && Object.hasOwn(CHAMPIONS, key) ? (key as ChampionKey) : undefined;
}

/** Time to see the last unit fall before the result covers it. */
const RESULT_DELAY = 1.3;
const NO_UNITS: readonly ShownUnit[] = [];
const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

/**
 * Behind the menus and the lobby nothing moves; during a match and its result the sim runs.
 * The lobby is a room with friends, or the same screen for a game against bots.
 */
type Phase = 'menu' | 'lobby' | 'playing' | 'result';

/** Letters of room codes: no I and O, which look like 1 and 0. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
/** Seconds between tries after the line is lost: at once, then 1, 2, 4, 8, then 10. */
const MOST_WAIT = 10;
/** After this many tries the server may have used up its free time of the day. */
const MANY_TRIES = 4;
/** An empty room keeps its code this long, in ms. Then the menu has no way back to it. */
const ROOM_LASTS = 10 * 60_000;

/** Why the server sent this player away, in their words. A code that is taken gets a new try. */
const GOODBYES: Record<Exclude<Goodbye, 'taken'>, (code: string) => string> = {
  full: (code) => `Room ${code} is full.`,
  gone: (code) => `Room ${code} has closed. Ask for a new code, or create a game.`,
  moved: (code) => `You opened room ${code} in another window.`,
  old: () => 'There is a new version of the game. Reload the page.',
  flood: () => 'The server closed the line. Try again.',
};

/** The free server starts its day at 00:00 UTC. @returns that time here, such as "01:00" */
function serverDay(): string {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 0);
  return next.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** The game the player set up last time. */
function savedPlan(): LobbyPlan {
  try {
    const plan = JSON.parse(storage.get('plan') ?? 'null') as LobbyPlan | null;
    const me = { team: 1 };
    const lobby = new Lobby(undefined, [me]);
    if (plan && Array.isArray(plan.bots) && lobby.change(plan)) return lobby.plan;
  } catch {
    // Written by another version.
  }
  return FIRST_PLAN;
}

/** The room this device was in a moment ago, if it may still be there. */
function lastRoom(): string | null {
  const [code, at] = (storage.get('room') ?? '').split(' ');
  return /^[A-Z]{4}$/.test(code) && Date.now() - Number(at) < ROOM_LASTS ? code : null;
}

/** This page with ?room=CODE, or without a room for null. Keeps other options, such as ?perf. */
function roomUrl(code: string | null, clean = false): string {
  const url = new URL(location.href);
  if (clean) url.search = '';
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  return url.href;
}

/**
 * Connects the parts of the client: Controls make an Intent, the Play (here or on a
 * server) applies it, MatchView and Hud show it, Screens lead from one match to the next.
 * Rules belong in src/sim.
 */
export class Game {
  private readonly map = parseMap(arena01);
  private readonly controls: Controls;
  private readonly view: MatchView;
  private readonly hud: Hud;
  private readonly numbers: DamageNumbers;
  private readonly skillIcon: SkillIcon;
  private readonly screens: Screens;
  private phase: Phase = 'menu';
  /** The game against bots that the player sets up, and where a room with friends starts from. */
  private readonly solo: Lobby<{ team: number }>;
  private champion: ChampionKey = pickedChampion() ?? 'archer';
  private play: Play;
  private readonly report = new MatchReport();
  /** Sizes of the teams of this match, without empty ones. */
  private teams: number[] = [];
  /** The match on the server that the report is about, such as "ABCD 3". */
  private reported = '';
  private playedFor = 0;
  /** Called as a match begins. */
  onBegin = () => {};
  /** Copies the match report with these lines about the device. */
  device: () => string[] = () => [];
  /** The line of this match or room: the page's own server (?net=local), a room, or none. */
  private online: OnlineClient | null;
  /** With ?net=local, the client for the server inside the page. */
  private readonly local: OnlineClient | null;
  /** The room this page is in, while it is in one. */
  private room: { code: string; name: string; plan?: LobbyPlan } | null = null;
  /** The player types their name or picks a champion, so the lobby must not cover that. */
  private editing = false;
  /** What the result screen shows, to draw it again when someone else becomes host. */
  private redrawResult: (() => void) | null = null;
  private socket: SocketConnection | null = null;
  private tries = 0;
  private retry = 0;
  private endedFor = 0;
  /** Seconds left of a hit stop. Only the picture waits: taps are kept for the next step. */
  private frozen = 0;
  private status?: string;
  /** Reused every frame, so that playing makes little garbage. */
  private readonly events: SimEvent[] = [];
  private readonly aimPoint = (cursor: ScreenPoint) => this.view.aimPoint(cursor);
  private readonly hooks: PlayHooks = {
    intent: () => this.controls.intent(this.play.world, this.play.me, this.aimPoint),
    stepped: () => this.view.step(),
  };

  constructor(
    lib: AssetLibrary,
    scene: THREE.Scene,
    surface: HTMLElement,
    overlay: HTMLElement,
    portraits: Portraits,
    forceTouch: boolean,
    private readonly setStatus: (html: string) => void,
    /** Plays every match over this line, for ?net=local. Without it they run here. */
    connection: Connection | undefined,
    /** The online server, such as wss://christmas-brawl.christmas-brawl.workers.dev */
    private readonly server: string,
  ) {
    for (const problem of rangeProblems(Object.values(CHAMPIONS))) console.warn(problem);
    const me = { team: 1 };
    this.solo = new Lobby(FIRST_PLAN, [me]);
    this.solo.change(savedPlan());
    this.play = this.newPlay();
    this.local = connection ? this.client(connection) : null;
    this.online = this.local;
    this.controls = new Controls(surface, overlay, forceTouch);
    this.view = new MatchView(lib, scene, this.play.world, this.play.me.id);
    this.hud = new Hud(overlay);
    this.numbers = new DamageNumbers(overlay);
    this.skillIcon = new SkillIcon(overlay);
    this.screens = new Screens(overlay, portraits);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || this.phase === 'menu') return;
      if (e.code === 'KeyR' && this.phase !== 'lobby') this.rematch();
      if (e.code === 'Escape') this.back();
    });
    // Back from another app, or on another network: find out at once whether the line still works.
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.wake());
    window.addEventListener('online', () => this.wake());
  }

  /** Numbers about the connection, for the perf panel. */
  get netStats(): [name: string, value: string][] {
    return (this.play.online || this.phase === 'lobby') && this.online ? this.online.stats : [];
  }

  /** Every half second of frames, from the perf line. */
  measured(window: FrameWindow): void {
    if (this.phase !== 'playing') return;
    this.playedFor += window.time / 1000;
    // The clocks need a moment to agree with the server's.
    // Once the match is decided, no more snapshots come.
    const { world, me } = this.play;
    const live = this.play.online && this.playedFor > NET_SETTLES && world.resultFor(me.team) === 'playing';
    const net = live ? (this.online?.numbers ?? null) : null;
    this.report.frameWindow(window, net);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  menu(): void {
    this.leaveRoom();
    this.numbers.clear();
    this.controls.play(null);
    this.setPhase('menu');
    const code = lastRoom();
    this.screens.menu({
      create: () => this.create(),
      join: () => this.join(),
      matches: () => this.matches(),
      ...(code && { back: { code, go: () => this.join(code) } }),
    });
  }

  /** The ✕ and Esc: from a match to the lobby, from there to the menu. */
  back(): void {
    if (this.phase === 'lobby' && this.editing) this.lobby();
    else if (this.phase === 'lobby') this.menu();
    else this.toLobby();
  }

  private matches(): void {
    const matches = lastMatches();
    this.screens.matches(matches, () => copyText(matchesText(matches, this.device())), () => this.menu());
  }

  /** The lobby without a room: a game against bots, or the start of one with friends. */
  private create(): void {
    this.leaveRoom();
    this.setPhase('lobby');
    this.lobby();
  }

  /** Starts at once against bots, for the URL. */
  quick(setup: Setup | undefined, champion: ChampionKey | undefined): void {
    if (setup) {
      this.solo.change({ ...setup, bots: [] });
      this.solo.change(this.solo.fill(true));
    }
    this.champion = champion ?? this.champion;
    this.rematch();
  }

  /** Into a room: asks for the code, and for a name the first time. */
  join(code = '', problem = ''): void {
    this.leaveRoom();
    this.setPhase('menu');
    this.controls.play(null);
    const name = storage.get('name') ?? '';
    if (code && name && !problem) return this.enterRoom(code, name);
    this.screens.ask('Join game', name, code, (typed, asked) => this.enterRoom(asked, typed), () => this.menu(), problem);
  }

  /** Makes a room with the game that is set up here. */
  private invite(): void {
    const name = storage.get('name');
    if (name) return this.enterRoom(newCode(), name, this.solo.plan);
    this.askName(() => this.invite());
  }

  private askName(then: () => void): void {
    this.editing = true;
    const go = (name: string) => {
      storage.set('name', name);
      if (this.room) {
        this.room.name = name;
        this.online?.setName(name);
      }
      then();
    };
    this.screens.ask('What do friends call you?', storage.get('name') ?? '', null, go, () => this.lobby());
  }

  /** @param plan makes the room; without one it has to be there */
  private enterRoom(code: string, name: string, plan?: LobbyPlan): void {
    storage.set('name', name);
    this.room = { code, name, plan };
    this.tries = 0;
    history.replaceState(null, '', roomUrl(code));
    this.setPhase('lobby');
    this.controls.play(null);
    this.waiting('Connecting...');
    void this.connect();
  }

  private async connect(): Promise<void> {
    const { room } = this;
    clearTimeout(this.retry);
    const key = await deviceKey();
    if (!room || this.room !== room || this.socket) return;
    const socket = new SocketConnection(`${this.server}/room/${room.code}`);
    const online = this.client(socket);
    this.socket = socket;
    this.online = online;
    online.hello({ key, name: room.name, champion: this.champion }, room.plan);
    socket.onClose = () => {
      if (this.socket !== socket) return;
      // The server may have said why.
      online.poll(performance.now() / 1000);
      if (this.socket === socket) this.lost();
    };
  }

  /** The line broke: tries again, the first time at once. A match against bots goes on meanwhile. */
  private lost(): void {
    this.socket = null;
    this.online = null;
    const wait = this.tries === 0 ? 0 : Math.min(MOST_WAIT, 2 ** (this.tries - 1));
    this.tries++;
    const playing = this.phase === 'playing' && this.play.online;
    if (this.phase === 'lobby' || (playing && this.tries > 1)) {
      this.controls.play(null);
      this.setPhase('lobby');
      const why = this.tries > MANY_TRIES ? ` If friends cannot connect either, the free server may be used up for today; it is back at ${serverDay()}.` : '';
      this.waiting(`Connection lost. Trying again${wait ? ` in ${wait} s` : ''}...${why}`);
    }
    this.retry = window.setTimeout(() => void this.connect(), wait * 1000);
  }

  private wake(): void {
    if (this.socket) this.socket.check();
    else if (this.room) void this.connect();
  }

  private waiting(text: string): void {
    this.editing = false;
    this.screens.waitingRoom(this.room?.code ?? '', text, () => this.menu());
  }

  /** Out of the room for good. The server keeps the player for a minute, in case it was a mistake. */
  private leaveRoom(): void {
    clearTimeout(this.retry);
    if (!this.room) {
      if (this.play.online && this.phase !== 'menu') this.local?.leave();
      return;
    }
    this.online?.quit();
    this.forgetRoom();
  }

  private forgetRoom(): void {
    const { socket, room } = this;
    if (room) storage.set('room', `${room.code} ${Date.now()}`);
    this.room = null;
    this.socket = null;
    socket?.close();
    this.online = this.local;
    history.replaceState(null, '', roomUrl(null));
  }

  /** A client for a line, with the room and its matches shown here. */
  private client(connection: Connection): OnlineClient {
    const client = new OnlineClient(this.map, connection, this.hooks);
    let match: OnlineMatch | null = null;
    client.onRoom = (room) => {
      if (!this.room) return;
      this.tries = 0;
      // For the way back, also after the page was closed.
      storage.set('room', `${this.room.code} ${Date.now()}`);
      // From now on a new line finds the room; it must not be made again.
      this.room.plan = undefined;
      const me = room.players.find((p) => p.id === room.you);
      if (me) this.champion = me.champion;
      // Back after a lost line, but the match is over or this player is out of it.
      if (this.phase === 'playing' && this.play.online && this.play !== match) this.toLobby();
      else if (this.phase === 'lobby' && !this.editing) this.lobby();
      else if (this.phase === 'result') this.redrawResult?.();
    };
    client.onMatch = (started) => {
      match = started;
      this.begin(started, this.room ? `${this.room.code} ${started.id}` : '');
    };
    client.onBye = (why) => {
      const { room } = this;
      if (!room) return;
      const { code, plan } = room;
      this.forgetRoom();
      if (why === 'taken') return this.enterRoom(newCode(), room.name, plan);
      storage.set('room', '');
      this.join(code, GOODBYES[why](code));
    };
    return client;
  }

  /** Draws the lobby: the room as the server knows it, or the game against bots. */
  private lobby(): void {
    this.editing = false;
    const room = this.room ? this.online?.room : null;
    if (this.room && !room) return this.waiting('Connecting...');
    const me: RoomPlayer = {
      id: 1,
      name: storage.get('name') ?? 'You',
      champion: this.champion,
      team: this.solo.people[0].team,
      away: false,
    };
    const view: LobbyView = room
      ? { ...room, code: this.room!.code }
      : { code: null, you: 1, host: 1, plan: this.solo.plan, players: [me], busy: false, canReturn: false };
    this.screens.lobby(view, this.lobbyActions(room ? this.online : null));
  }

  /** @param online the room to tell, or null for the game against bots */
  private lobbyActions(online: OnlineClient | null): LobbyActions {
    const { solo } = this;
    const setSolo = (change: () => unknown) => {
      change();
      storage.set('plan', JSON.stringify(solo.plan));
      this.lobby();
    };
    return {
      plan: (plan) => (online ? online.setPlan(plan) : setSolo(() => solo.change(plan))),
      team: (team) => (online ? online.setTeam(team) : setSolo(() => solo.move(solo.people[0], team))),
      champion: () => {
        this.editing = true;
        this.screens.champions((champion) => {
          this.champion = champion;
          storage.set('champion', champion);
          this.online?.pick(champion);
          this.lobby();
        }, () => this.lobby());
      },
      name: () => this.askName(() => this.lobby()),
      start: () => this.rematch(),
      comeBack: () => online?.comeBack(),
      invite: () => this.invite(),
      share: () => void this.share(),
      leave: () => this.menu(),
    };
  }

  /** From a match back to the lobby. A match on the server goes on with a bot in the player's place. */
  private toLobby(): void {
    if (this.play.online) this.online?.leave();
    this.numbers.clear();
    this.controls.play(null);
    this.setPhase('lobby');
    this.lobby();
  }

  private async share(): Promise<void> {
    const code = this.room?.code;
    if (!code) return;
    const url = roomUrl(code, true);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Christmas Brawl', text: `Play with me: room ${code}`, url });
        return;
      } catch {
        // Closed without sharing, or not allowed: copy instead.
      }
    }
    this.screens.shareNote((await copyText(url)) ? 'Link copied' : url);
  }

  /** Nobody else is in the room, or there is none: the match runs here and costs no server time. */
  private get alone(): boolean {
    return !this.room || this.online?.room?.players.length === 1;
  }

  /** The next match, with what the lobby says now. */
  rematch(): void {
    if (!this.alone) {
      if (this.mayStart) this.online?.startMatch();
    } else if (!this.room && this.local) void this.startLocal(this.local);
    else if (new Lobby(this.plan, [{ team: this.team }]).ready) this.begin(this.newPlay());
  }

  /** With ?net=local every match runs on the server in the page. */
  private async startLocal(local: OnlineClient): Promise<void> {
    local.hello({ key: await deviceKey(), name: 'Player', champion: this.champion }, this.solo.plan);
    local.pick(this.champion);
    local.setPlan(this.solo.plan);
    local.setTeam(this.team);
    local.startMatch();
  }

  /** @param id of a match on the server, the same when the player comes back into it */
  private begin(play: Play, id = ''): void {
    this.play = play;
    this.endedFor = 0;
    this.frozen = 0;
    this.redrawResult = null;
    this.numbers.clear();
    this.view.show(play.world, play.me.id);
    this.screens.hide();
    this.controls.play(play.me.def);
    this.setPhase('playing');
    if (!id || id !== this.reported) {
      const sizes = new Map<number, number>();
      for (const team of play.slots) sizes.set(team, (sizes.get(team) ?? 0) + 1);
      this.teams = [...sizes.values()];
      this.report.begin(`${matchName(this.teams)}, ${play.me.def.name}${play.online ? ', online' : ''}`, lineOptions());
    }
    this.reported = id;
    this.playedFor = 0;
    this.onBegin();
  }

  /** While a prompt covers the game: a phone held upright in the lobby is still in the room. */
  idle(): void {
    if (this.phase !== 'playing') this.online?.poll(performance.now() / 1000);
  }

  update(frameTime: number): void {
    this.online?.poll(performance.now() / 1000);
    if (this.online?.dead) this.socket?.lose();
    const { play } = this;
    const dt = this.frozen > 0 ? 0 : frameTime;
    this.frozen -= frameTime;
    this.events.length = 0;
    let alpha = 1;
    if (this.phase === 'playing' || this.phase === 'result') {
      alpha = play.advance(dt, this.events);
      this.followMatch(dt);
    }
    const { look, aiming } = this.controls.frame(play.me, this.aimPoint);
    this.view.touch = this.controls.isTouch;
    this.view.update(this.events, look, aiming, dt, alpha);
    if (this.view.hitStop) this.frozen = this.view.hitStop;
    this.numbers.update(this.view.hits, this.camera, dt);
    const inMatch = this.phase === 'playing' || this.phase === 'result';
    this.hud.update(inMatch ? this.view.shown : NO_UNITS, this.camera);
    this.skillIcon.update(this.phase === 'playing' && play.me.alive ? play.me : null);
    this.updateStatus();
  }

  /** Hides the controls once the player is out, and shows the result when it is decided. */
  private followMatch(dt: number): void {
    if (this.phase !== 'playing') return;
    const { world, me } = this.play;
    if (!me.alive) this.controls.play(null);
    if (world.resultFor(me.team) === 'playing') return;
    this.endedFor += dt;
    if (this.endedFor >= RESULT_DELAY) this.showResult();
  }

  private showResult(): void {
    const { world, me } = this.play;
    const result = world.resultFor(me.team);
    const title = result === 'won' ? 'Victory!' : result === 'draw' ? 'Draw' : 'Defeat';
    const place = world.places.get(me.team)!;
    const detail = this.teams.length > 2 ? `You finished ${PLACES[place - 1]} of ${this.teams.length}` : matchName(this.teams);
    this.setPhase('result');
    this.controls.play(null);
    const { report } = this;
    const { lines } = report;
    saveMatch({ at: Date.now(), result: `${title} ${detail}.`, lines: report.allLines });
    const draw = () => {
      const { mayStart } = this;
      const room = this.alone ? null : this.online?.room;
      const others = room?.busy ? '. The others still play.' : '';
      this.screens.result({
        title,
        detail: detail + others,
        rematch: mayStart ? () => this.rematch() : null,
        back: () => this.toLobby(),
        backLabel: this.room ? 'Room' : 'Change game',
        stats: { lines, copy: () => copyText(report.text(this.device())) },
      });
      return mayStart + others;
    };
    let shown = draw();
    // Another host, or the others are done: only then, so that a tap on Copy stays visible.
    this.redrawResult = () => {
      const room = this.online?.room;
      const next = this.mayStart + (!this.alone && room?.busy ? '. The others still play.' : '');
      if (next !== shown) shown = draw();
    };
  }

  /** In a room the host starts the next match for everyone, once nobody plays any more. */
  private get mayStart(): boolean {
    if (this.alone) return true;
    const room = this.online?.room;
    return !!room && room.host === room.you && !room.busy;
  }

  /** What the lobby says now, and the player's team in it. */
  private get plan(): LobbyPlan {
    return (this.room && this.online?.room?.plan) || this.solo.plan;
  }
  private get team(): number {
    const room = this.room && this.online?.room;
    return (room && room.players.find((p) => p.id === room.you)?.team) || this.solo.people[0].team;
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    document.body.classList.toggle('playing', phase === 'playing');
    // Only in the menus may the page reload itself for a new build; in a room it would leave it.
    document.body.classList.toggle('in-menu', phase === 'menu' && !this.room);
    document.body.classList.toggle('in-room', phase === 'lobby');
    document.body.classList.toggle('with-friends', this.room !== null);
  }

  private newPlay(): Play {
    const { plan, team, champion } = this;
    const { teams } = new Lobby(plan, [{ team }]);
    const match = new Match(this.map, { teams }, [{ team, champion }], Math.floor(Math.random() * 2 ** 31));
    return new OfflinePlay(match, this.hooks);
  }

  private updateStatus(): void {
    let html = '';
    if (this.online?.waiting) html = 'Connecting...';
    else if (this.phase === 'playing' && this.play.online && this.room && !this.socket) html = 'Connection lost. Reconnecting...';
    else if (this.phase === 'playing') {
      const { world, me } = this.play;
      const watching = !me.alive && world.resultFor(me.team) === 'playing';
      const friends = this.room && !this.play.online ? (this.online?.room?.players ?? []).filter((p) => p.id !== this.online!.room!.you) : [];
      if (friends.length) html = `${friends.map((p) => p.name).join(', ')} joined your room.`;
      else if (watching) html = 'You are out. Watching your team.';
      else if (!world.bushesHide) html = 'Bushes no longer hide anyone!';
      else if (!this.controls.isTouch) html = KEYS;
    }
    if (html === this.status) return;
    this.status = html;
    this.setStatus(html);
  }
}

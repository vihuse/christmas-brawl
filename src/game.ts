import type * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { arena01 } from './data/maps/arena01';
import { MODES, type ModeKey } from './data/modes';
import { Controls } from './input/controls';
import type { ScreenPoint } from './render/camera';
import { rangeProblems } from './render/framing';
import { MatchView, type ShownUnit } from './render/matchView';
import { OnlineClient } from './net/client';
import type { Connection } from './net/connection';
import type { RoomMessage } from './net/messages';
import type { OnlineMatch } from './net/onlineMatch';
import { SocketConnection } from './net/socket';
import { OfflinePlay, type Play, type PlayHooks } from './play';
import { parseMap } from './sim/map';
import { Match } from './sim/match';
import type { Team } from './sim/unit';
import type { SimEvent } from './sim/world';
import { DamageNumbers } from './ui/damageNumbers';
import { Hud } from './ui/hud';
import { MatchReport, type FrameWindow } from './ui/matchReport';
import { copyText } from './ui/perf';
import { Screens, type Portraits, type RoomActions } from './ui/screens';
import { storage } from './ui/storage';
import { SkillIcon } from './ui/skillIcon';

const KEYS =
  'Move: <b>WASD</b> | Aim: <b>mouse</b> | Attack: <b>left click</b> | Special: <b>E</b> or <b>right click</b> | Restart: <b>R</b> | Menu: <b>Esc</b>';
/** The player's team against bots. The menu background also looks from here. */
const TEAM = 1;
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
const PLACES = ['1st', '2nd', '3rd', '4th'];

/** Behind the menus and the room nothing moves; during a match and its result the sim runs. */
type Phase = 'menu' | 'room' | 'playing' | 'result';

/** Letters of room codes: no I and O, which look like 1 and 0. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
/** Seconds between tries after the line is lost: 1, 2, 4, 8, then 10. */
const MOST_WAIT = 10;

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
  private choice: { mode: ModeKey; champion: ChampionKey } = { mode: 'ffa', champion: 'archer' };
  private play: Play;
  private readonly report = new MatchReport();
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
  private room: { code: string; name: string } | null = null;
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
    this.play = this.newPlay();
    this.local = connection ? this.client(connection) : null;
    this.online = this.local;
    this.choice.champion = pickedChampion() ?? this.choice.champion;
    this.controls = new Controls(surface, overlay, forceTouch);
    this.view = new MatchView(lib, scene, this.play.world, this.play.me.id);
    this.hud = new Hud(overlay);
    this.numbers = new DamageNumbers(overlay);
    this.skillIcon = new SkillIcon(overlay);
    this.screens = new Screens(overlay, portraits);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || this.phase === 'menu') return;
      if (e.code === 'KeyR') this.rematch();
      if (e.code === 'Escape') this.back();
    });
  }

  /** Numbers about the connection, for the perf panel. */
  get netStats(): [name: string, value: string][] {
    return this.online?.stats ?? [];
  }

  /** Every half second of frames, from the perf line. */
  measured(window: FrameWindow): void {
    if (this.phase !== 'playing') return;
    this.playedFor += window.time / 1000;
    // The clocks need a moment to agree with the server's.
    // Once the match is decided, no more snapshots come.
    const { world, me } = this.play;
    const live = this.playedFor > NET_SETTLES && world.resultFor(me.team) === 'playing';
    const net = live ? (this.online?.numbers ?? null) : null;
    this.report.frameWindow(window, net);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  menu(): void {
    this.leaveRoom();
    this.online?.leave();
    this.numbers.clear();
    this.setPhase('menu');
    this.controls.play(null);
    this.screens.modes(
      (mode) => this.pickChampion(mode),
      () => this.friends(),
    );
  }

  /** The ✕ and Esc: from a match in a room back to the room, otherwise to the menu. */
  back(): void {
    if (this.room && (this.phase === 'playing' || this.phase === 'result')) this.toRoom();
    else this.menu();
  }

  /** Name and room code. @param code of a shared link */
  friends(code = '', problem = ''): void {
    this.leaveRoom();
    this.setPhase('menu');
    this.controls.play(null);
    const name = storage.get('name') ?? '';
    this.screens.friends(name, code, (typed, asked) => this.joinRoom(asked ?? newCode(), typed), () => this.menu(), problem);
  }

  private joinRoom(code: string, name: string): void {
    storage.set('name', name);
    this.room = { code, name };
    this.tries = 0;
    history.replaceState(null, '', roomUrl(code));
    this.connect();
  }

  private connect(): void {
    const { room } = this;
    if (!room) return;
    const socket = new SocketConnection(`${this.server}/room/${room.code}`);
    const online = this.client(socket);
    this.socket = socket;
    this.online = online;
    online.hello(room.name);
    online.pick(this.choice.champion);
    socket.onClose = () => {
      if (this.socket === socket) this.lost();
    };
    this.setPhase('room');
    this.controls.play(null);
    this.screens.waitingRoom(room.code, 'Connecting...', () => this.menu());
  }

  /** The line broke: back to the room screen, and try again in a moment. */
  private lost(): void {
    const { room } = this;
    this.socket = null;
    this.online = null;
    if (!room) return;
    const wait = Math.min(MOST_WAIT, 2 ** this.tries++);
    this.setPhase('room');
    this.controls.play(null);
    this.screens.waitingRoom(room.code, `Connection lost. Trying again in ${wait} s...`, () => this.menu());
    this.retry = window.setTimeout(() => this.connect(), wait * 1000);
  }

  private leaveRoom(): void {
    clearTimeout(this.retry);
    if (!this.room) return;
    const { socket } = this;
    this.room = null;
    this.socket = null;
    socket?.close();
    this.online = this.local;
    history.replaceState(null, '', roomUrl(null));
  }

  /** A client for a line, with the room and its matches shown here. */
  private client(connection: Connection): OnlineClient {
    const client = new OnlineClient(this.map, connection, this.hooks);
    client.onRoom = (room) => {
      this.tries = 0;
      if (this.phase === 'room') this.showRoom(room);
    };
    client.onMatch = (match) => this.beginOnline(client, match);
    client.onFull = () => {
      const code = this.room?.code ?? '';
      this.leaveRoom();
      this.friends('', `Room ${code} is full.`);
    };
    return client;
  }

  private showRoom(room: RoomMessage): void {
    const { online } = this;
    if (!this.room || !online) return;
    const actions: RoomActions = {
      mode: (mode) => online.setMode(mode),
      pick: (champion) => {
        this.choice.champion = champion;
        storage.set('champion', champion);
        online.pick(champion);
      },
      team: (team: Team) => online.setTeam(team),
      start: () => online.startMatch(),
      share: () => void this.share(),
      leave: () => this.menu(),
    };
    this.screens.room(this.room.code, room, actions);
  }

  /** From a match back to the room screen. The match goes on without the player's input. */
  private toRoom(): void {
    this.online?.leave();
    this.numbers.clear();
    this.controls.play(null);
    this.setPhase('room');
    const room = this.online?.room;
    if (room) this.showRoom(room);
    else if (this.room) this.screens.waitingRoom(this.room.code, 'Connecting...', () => this.menu());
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

  private beginOnline(client: OnlineClient, match: OnlineMatch): void {
    const room = client.room;
    const me = room?.players.find((p) => p.id === room.you);
    if (room && me) this.choice = { mode: room.mode, champion: me.champion };
    this.begin(match);
  }

  start(mode: ModeKey, champion: ChampionKey): void {
    this.choice = { mode, champion };
    this.rematch();
  }

  rematch(): void {
    const { mode, champion } = this.choice;
    if (this.room) {
      if (this.isHost) this.online?.startMatch();
    } else if (this.online) this.online.start(mode, champion, (play) => this.begin(play));
    else this.begin(this.newPlay());
  }

  private begin(play: Play): void {
    this.play = play;
    this.endedFor = 0;
    this.frozen = 0;
    this.numbers.clear();
    this.view.show(play.world, play.me.id);
    this.screens.hide();
    this.controls.play(play.me.def);
    this.setPhase('playing');
    const { mode, champion } = this.choice;
    this.report.begin(`${MODES[mode].name}, ${CHAMPIONS[champion].name}${this.online ? ', online' : ''}`, lineOptions());
    this.playedFor = 0;
    this.onBegin();
  }

  update(frameTime: number): void {
    this.online?.poll(performance.now() / 1000);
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
    const teams = MODES[this.choice.mode].teams.length;
    const detail = teams > 2 ? `You finished ${PLACES[world.places.get(me.team)! - 1]} of ${teams}` : MODES[this.choice.mode].name;
    this.setPhase('result');
    this.controls.play(null);
    const { report } = this;
    const stats = { lines: report.lines, copy: () => copyText(report.text(this.device())) };
    if (!this.room) return this.screens.result(title, detail, () => this.rematch(), () => this.menu(), stats);
    // In a room the host starts the next match for everyone, from here or from the room.
    const rematch = this.isHost ? () => this.rematch() : null;
    this.screens.result(title, detail, rematch, () => this.toRoom(), stats, { rematch: 'Rematch', back: 'Room' });
  }

  private get isHost(): boolean {
    const room = this.online?.room;
    return room !== null && room !== undefined && room.host === room.you;
  }

  private pickChampion(mode: ModeKey): void {
    this.screens.champions(mode, (champion) => this.start(mode, champion), () => this.menu());
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    document.body.classList.toggle('playing', phase === 'playing');
    // Only in the menus may the page reload itself for a new build; in a room it would leave it.
    document.body.classList.toggle('in-menu', phase === 'menu' && !this.room);
    document.body.classList.toggle('in-room', phase === 'room');
    document.body.classList.toggle('with-friends', this.room !== null);
  }

  private newPlay(): Play {
    const { mode, champion } = this.choice;
    const match = new Match(this.map, MODES[mode], [{ team: TEAM, champion }], Math.floor(Math.random() * 2 ** 31));
    return new OfflinePlay(match, this.hooks);
  }

  private updateStatus(): void {
    let html = '';
    if (this.online?.waiting) html = 'Connecting...';
    else if (this.phase === 'playing') {
      const { world, me } = this.play;
      const watching = !me.alive && world.resultFor(me.team) === 'playing';
      if (watching) html = 'You are out. Watching your team mate.';
      else if (!world.bushesHide) html = 'Bushes no longer hide anyone!';
      else if (!this.controls.isTouch) html = KEYS;
    }
    if (html === this.status) return;
    this.status = html;
    this.setStatus(html);
  }
}

import type * as THREE from 'three';
import type { AssetLibrary } from './assets/loader';
import { CHAMPIONS, type ChampionKey } from './data/champions';
import { arena01 } from './data/maps/arena01';
import { extrasOf, FIRST_EXTRAS, matchName, type Setup } from './data/modes';
import { isPick, type ChampionPick } from './data/picks';
import { Controls } from './input/controls';
import { onGameKey } from './input/gameKeys';
import type { ScreenPoint } from './render/camera';
import { CAMERA } from './render/config';
import { rangeProblems } from './render/framing';
import { MatchView, type ShownMate, type ShownUnit } from './render/matchView';
import { OnlineClient } from './net/client';
import type { Connection } from './net/connection';
import { ActivityWatch, IDLE_LIMIT } from './net/idle';
import { botsPlan, FIRST_PLAN, Lobby, type LobbyPlan } from './net/lobby';
import { isPlan, type Goodbye, type LostMatch, type RoomPlayer } from './net/messages';
import type { OnlineMatch } from './net/onlineMatch';
import { START } from './data/rules';
import { SocketConnection } from './net/socket';
import { OfflinePlay, type Play, type PlayHooks } from './play';
import { parseMap } from './sim/map';
import { Match } from './sim/match';
import { STEP, type SimEvent } from './sim/world';
import { keepAwake } from './ui/awake';
import { deviceKey } from './ui/deviceKey';
import { lastMatches, matchesText, saveMatch } from './ui/lastMatches';
import { CancelNote } from './ui/cancelNote';
import { DamageNumbers } from './ui/damageNumbers';
import { Hud } from './ui/hud';
import { KillFeed } from './ui/killFeed';
import { LuckyNote } from './ui/luckyNote';
import { MateFaces } from './ui/mateFaces';
import { MatchReport, type FrameWindow } from './ui/matchReport';
import { copyText } from './ui/perf';
import { RespawnCount } from './ui/respawnCount';
import { StartCount } from './ui/startCount';
import { ScoreLine } from './ui/scoreLine';
import { scoreRows } from './ui/scoreTable';
import { TrapNote } from './ui/trapNote';
import { WatchBar } from './ui/watchBar';
import { canShare, placeName, Screens, type LobbyActions, type LobbyView, type ReadyButton } from './ui/screens';
import { storage } from './ui/storage';
import { SkillIcon } from './ui/skillIcon';

/** Seconds at the start of a match without network numbers for the report. */
const NET_SETTLES = 1;

/** The URL options that make the line slow, such as "lag=100 jitter=40". */
function lineOptions(): string {
  const params = new URLSearchParams(location.search);
  return ['lag', 'jitter', 'stall'].filter((name) => params.has(name)).map((name) => `${name}=${params.get(name)}`).join(' ');
}

/** The champion picked last time, if any. */
function pickedChampion(): ChampionPick | undefined {
  const pick = storage.get('champion');
  return isPick(pick) ? pick : undefined;
}

const NOBODY_PLAYED = 'The match ended, because nobody played for a minute.';
const LOST: Record<LostMatch['why'], string> = {
  restart: 'The server restarted. The match is lost.',
  error: 'Something broke on the server. The match is lost.',
};
/** Seconds that everyone sees the last kill and then the winners before the table covers them. */
const RESULT_DELAY = CAMERA.finale.lastKill + CAMERA.finale.glide + CAMERA.finale.winner;
/** Seconds that the place of a player who is out stays big. Taps do nothing meanwhile: they were meant for the fight. */
const PLACE_TIME = 2;
const NO_UNITS: readonly ShownUnit[] = [];
const NO_MATES: readonly ShownMate[] = [];
/** Seconds between two looks at the scores of a match that still goes on behind the result. */
const SCORES_EVERY = 0.5;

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
/** After this long without a line, in ms, the page stops trying and goes to the menu. */
const GIVE_UP = 30_000;
/** The server keeps a room this long after the last person left it, in ms. Then there is no way back. */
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
    const saved: unknown = JSON.parse(storage.get('plan') ?? 'null');
    // A saved game does not know new switches.
    const plan: unknown = saved && { ...FIRST_EXTRAS, ...saved };
    // One of another version may not fit.
    if (isPlan(plan)) return plan;
  } catch {
    // Not JSON.
  }
  return FIRST_PLAN;
}

/** The lobby of one person, in the first place. */
function soloLobby(plan: LobbyPlan): Lobby<{ team: number }> {
  const lobby = new Lobby<{ team: number }>(plan);
  lobby.join({ team: 0 });
  return lobby;
}

/** The last room this device was in, also if it is long gone. */
const lastCode = () => (storage.get('room') ?? '').split(' ')[0];

/** The same, if it may still be there. */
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
  private readonly respawnCount: RespawnCount;
  private readonly mateFaces: MateFaces;
  private readonly scoreLine: ScoreLine;
  private readonly trapNote: TrapNote;
  private readonly luckyNote: LuckyNote;
  private readonly killFeed: KillFeed;
  private readonly cancelNote: CancelNote;
  private readonly startCount: StartCount;
  private readonly watchBar: WatchBar;
  private readonly screens: Screens;
  private phase: Phase = 'menu';
  /** The last setup of this player without friends: where a new room starts from, and the game if the server is away. */
  private solo = soloLobby(savedPlan());
  /** The controls are off because the player's unit is dead. */
  private out = false;
  /** What the ready button said last. */
  private counted = '';
  private champion: ChampionPick = pickedChampion() ?? 'archer';
  private play: Play;
  private readonly report = new MatchReport();
  /** Sizes of the teams of this match, without empty ones. */
  private teams: number[] = [];
  /** The match on the server that the report is about, such as "ABCD 3". */
  private reported = '';
  private playedFor = 0;
  /** Called as a match begins. */
  onBegin = () => {};
  /** Another screen comes. */
  onPhase = () => {};
  /** Esc in a match. */
  onEscape = () => {};
  /** Copies the match report with these lines about the device. */
  device: () => string[] = () => [];
  /** The line of this match or room: the page's own server (?net=local), a room, or none. */
  private online: OnlineClient | null;
  /** With ?net=local, the client for the server inside the page. */
  private readonly local: OnlineClient | null;
  /** The room this page is in, while it is in one. */
  private room: { code: string; name: string; plan?: LobbyPlan } | null = null;
  /** This player set up teams or bots since they came into the room, so it is worth keeping for the next time. */
  private changed = false;
  /** Others are in the room, by its last news: the line can be gone for a moment. */
  private friends = false;
  /** One sentence about what just happened, such as that the old room has closed. */
  private note = '';
  /** The match on the server that this player is in, also while the line is lost. */
  private inside: OnlineMatch | null = null;
  /** Draws the result screen again if something on it changed, or in any case. */
  private redrawResult: ((always?: boolean) => void) | null = null;
  /** This player is out and watches the others, which comes by itself, instead of the result screen. */
  private watching = false;
  /** What the result screen shows says that there is something to watch. */
  private canWatch = false;
  /** Seconds since they were out. */
  private outFor = 0;
  /** Seconds since the match that they watched ended. */
  private watchedEnd = 0;
  /** The big words of the result, such as "5th place". */
  private title = '';
  /** What the table of the result showed last. */
  private scored = '';
  /** Seconds since the table of the result was last looked at. */
  private scoresAge = 0;
  private socket: SocketConnection | null = null;
  private tries = 0;
  private retry = 0;
  /** The timer that ends the tries, or 0. */
  private giveUp = 0;
  /** Since when the page is hidden, in ms, or null. */
  private hiddenAt: number | null = null;
  private readonly activity = new ActivityWatch();
  /** Seconds of play since the player last did something. */
  private idleFor = 0;
  private endedFor = 0;
  /** Seconds left of a hit stop. Only the picture waits: taps are kept for the next step. */
  private frozen = 0;
  private status?: string;
  /** Reused every frame, so that playing makes little garbage. */
  private readonly events: SimEvent[] = [];
  private readonly aimPoint = (cursor: ScreenPoint) => this.view.aimPoint(cursor);
  private readonly hooks: PlayHooks = {
    intent: () => {
      const intent = this.controls.intent(this.play.world, this.play.me, this.aimPoint);
      const { world, me } = this.play;
      // Who only watches their skeletons can do nothing.
      this.idleFor = this.activity.active(intent) || !world.hasPlayer(me.team) ? 0 : this.idleFor + STEP;
      return intent;
    },
    stepped: () => this.view.step(),
  };

  constructor(
    lib: AssetLibrary,
    scene: THREE.Scene,
    surface: HTMLElement,
    overlay: HTMLElement,
    /** Where notes during a match stand below each other, see topMiddle.css. */
    topMiddle: HTMLElement,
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
    this.controls = new Controls(surface, overlay, forceTouch);
    this.view = new MatchView(lib, scene, this.play.world, this.play.me);
    this.hud = new Hud(overlay);
    this.numbers = new DamageNumbers(overlay);
    this.skillIcon = new SkillIcon(overlay);
    this.respawnCount = new RespawnCount(topMiddle);
    this.mateFaces = new MateFaces(overlay);
    this.scoreLine = new ScoreLine(overlay, topMiddle);
    this.trapNote = new TrapNote(topMiddle);
    this.watchBar = new WatchBar(overlay, topMiddle, { next: () => this.outFor >= PLACE_TIME && this.view.watchNext(), table: () => this.toTable(), leave: () => this.toLobby() });
    this.luckyNote = new LuckyNote(topMiddle);
    this.killFeed = new KillFeed(overlay);
    this.cancelNote = new CancelNote(overlay);
    this.startCount = new StartCount(overlay);
    this.screens = new Screens(overlay);
    onGameKey((e) => {
      if (e.repeat || this.phase === 'menu') return;
      if (e.code === 'KeyR' && this.phase !== 'lobby' && !this.watching) this.rematch();
      if (e.code === 'Escape') this.back();
    });
    // Back from another app, or on another network: find out at once whether the line still works.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hiddenAt = Date.now();
        // A phone may close the page later without a word.
        this.rememberRoom();
        if (this.room) this.online?.setHidden(true);
        return;
      }
      const away = this.hiddenAt === null ? 0 : Date.now() - this.hiddenAt;
      this.hiddenAt = null;
      if (this.room) this.online?.setHidden(false);
      this.wake(away);
    });
    window.addEventListener('online', () => this.wake());
    // The way back counts from now, also after a long match without news from the room.
    window.addEventListener('pagehide', () => this.rememberRoom());
  }

  /** Numbers about the connection, for the perf panel. */
  get netStats(): [name: string, value: string][] {
    return (this.play.online || this.phase === 'lobby') && this.online ? this.online.stats : [];
  }

  /** Whether the match can wait while the settings are open. Online it goes on. */
  get canPause(): boolean {
    return this.phase === 'playing' && !this.play.online;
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

  /** Where the champions of the menu or the result on the screen go. Null during a match. */
  get menuModels(): readonly HTMLElement[] | null {
    return this.phase === 'playing' || this.watching ? null : this.screens.models;
  }

  /** @param problem why the player is here, if it was not their choice */
  menu(problem = ''): void {
    this.leaveRoom();
    this.numbers.clear();
    this.controls.play(null);
    this.setPhase('menu');
    const code = lastRoom();
    this.screens.menu({
      name: storage.get('name') ?? '',
      champion: this.champion,
      problem,
      rename: (name) => storage.set('name', name),
      pick: (champion) => this.pick(champion),
      play: () => this.create(),
      join: () => this.join(),
      matches: () => this.matches(),
      ...(code && { back: { code, go: () => this.join(code) } }),
    });
  }

  private pick(champion: ChampionPick): void {
    this.champion = champion;
    storage.set('champion', champion);
    if (this.room) this.online?.pick(champion);
  }

  /** Asked before leaving a match in which the own team still fights. Null if it does not. */
  get leaveQuestion(): string | null {
    const { world, me, online } = this.play;
    if (this.phase !== 'playing' || world.resultFor(me.team) !== 'playing') return null;
    return online ? 'Leave the match? A bot plays for you.' : 'Leave the match?';
  }

  /** Esc: in a match the settings, which have the ways out. From the result to the lobby, from there to the menu. */
  private back(): void {
    if (this.phase === 'playing') this.onEscape();
    else if (this.watching) this.toTable();
    else if (this.phase !== 'lobby') this.toLobby();
    else if (!this.screens.closePicker()) this.menu();
  }

  private matches(): void {
    const matches = lastMatches();
    this.screens.matches(matches, () => copyText(matchesText(matches, this.device())), () => this.menu());
  }

  /** Makes a room, also for a game against bots: friends can come at any time. */
  private create(): void {
    this.leaveRoom();
    if (this.local) return this.withoutRoom();
    this.enterRoom(newCode(), this.solo.plan);
  }

  /** The same lobby on this device alone, for when the server does not answer. */
  private withoutRoom(): void {
    this.setPhase('lobby');
    this.lobby();
  }

  /** Starts at once against bots, for the URL. */
  quick(setup: Setup | undefined, champion: ChampionKey | undefined): void {
    if (setup) this.solo = soloLobby(botsPlan(setup.teamSize, setup.places / setup.teamSize));
    this.champion = champion ?? this.champion;
    this.rematch();
  }

  /** Into a room: asks for the code, and for a name the first time. */
  join(code = '', problem = ''): void {
    this.leaveRoom();
    this.setPhase('menu');
    this.controls.play(null);
    const name = storage.get('name') ?? '';
    if (code && name && !problem) return this.enterRoom(code);
    const go = (typed: string, asked: string) => {
      storage.set('name', typed);
      this.enterRoom(asked);
    };
    this.screens.join(name, code, go, () => this.menu(), problem);
  }

  /** @param plan makes the room; without one it has to be there */
  private enterRoom(code: string, plan?: LobbyPlan): void {
    this.room = { code, name: this.name, plan };
    this.tries = 0;
    this.changed = plan !== undefined;
    this.friends = false;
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
    if (document.hidden) online.setHidden(true);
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
    // Nobody looks: `wake` goes on when someone does.
    const { hidden } = document;
    if (!hidden) this.giveUp ||= window.setTimeout(() => this.stopTrying(), GIVE_UP);
    const wait = this.tries === 0 ? 0 : Math.min(MOST_WAIT, 2 ** (this.tries - 1));
    this.tries++;
    const playing = this.phase === 'playing' && this.play.online;
    if (this.phase === 'lobby' || (playing && this.tries > 1)) {
      this.controls.play(null);
      this.setPhase('lobby');
      const why = this.tries > MANY_TRIES ? ` If friends cannot connect either, the free server may be used up for today; it is back at ${serverDay()}.` : '';
      this.waiting(`Connection lost. Trying again${wait ? ` in ${wait} s` : ''}...${why}`);
    }
    if (!hidden) this.retry = window.setTimeout(() => void this.connect(), wait * 1000);
  }

  /** The server has not answered for long enough. A match that runs here goes on without the room. */
  private stopTrying(): void {
    this.giveUp = 0;
    clearTimeout(this.retry);
    if (document.hidden) return;
    if ((this.phase === 'playing' && !this.play.online) || (this.phase === 'result' && this.alone)) {
      this.forgetRoom();
      this.setPhase(this.phase);
    } else this.menu('The connection did not come back. Check your internet, then try again.');
  }

  /**
   * Someone looks at the page again, or the network is back.
   * @param away for how long nobody looked, in ms
   */
  private wake(away = 0): void {
    if (!this.room) return;
    clearTimeout(this.giveUp);
    this.giveUp = 0;
    if (away > ROOM_LASTS) {
      // Nobody wants to go on with a match from back then. The server knows whether the room
      // still has anyone in it; if not, `onBye` makes a new one.
      if (this.phase === 'playing' || this.phase === 'result') this.toLobby();
      this.tries = 0;
      if (this.socket) return this.socket.lose();
    }
    if (this.socket) this.socket.check();
    else void this.connect();
  }

  private waiting(text: string): void {
    const alone = () => {
      this.leaveRoom();
      this.withoutRoom();
    };
    this.screens.waitingRoom(this.room?.code ?? '', text, () => this.menu(), this.tries > 1 ? alone : null);
  }

  /** Out of the room for good. The server keeps the player for a minute, in case it was a mistake. */
  private leaveRoom(): void {
    clearTimeout(this.retry);
    this.note = '';
    this.inside = null;
    if (!this.room) {
      if (this.play.online && this.phase !== 'menu') this.local?.leave();
      return;
    }
    this.online?.quit();
    this.forgetRoom();
  }

  private forgetRoom(): void {
    const { socket } = this;
    clearTimeout(this.giveUp);
    this.giveUp = 0;
    this.rememberRoom();
    this.room = null;
    this.socket = null;
    socket?.close();
    this.online = this.local;
    history.replaceState(null, '', roomUrl(null));
  }

  /** For the way back, also after the page was closed. A room that the server never heard of has none. */
  private rememberRoom(): void {
    if (this.room && !this.room.plan) storage.set('room', `${this.room.code} ${Date.now()}`);
  }

  /** A client for a line, with the room and its matches shown here. */
  private client(connection: Connection): OnlineClient {
    const client = new OnlineClient(this.map, connection, this.hooks);
    let match: OnlineMatch | null = null;
    client.onRoom = (room) => {
      const { play } = this;
      const inMatch = this.phase === 'playing' && play.online;
      // The server ended it without a winner.
      const idle = inMatch && play === match && !room.playing && play.world.resultFor(play.me.team) === 'playing';
      if (idle) this.note = NOBODY_PLAYED;
      const { inside } = this;
      if (inside && inside.id === room.lost?.match && inside.world.resultFor(inside.me.team) === 'playing') {
        this.note = LOST[room.lost.why];
        this.inside = null;
      }
      if (!this.room) return idle ? this.toLobby() : undefined;
      this.tries = 0;
      clearTimeout(this.giveUp);
      this.giveUp = 0;
      // From now on a new line finds the room; it must not be made again.
      this.room.plan = undefined;
      this.rememberRoom();
      this.friends = room.players.length > 1;
      const me = room.players.find((p) => p.id === room.you);
      if (me?.champion) this.champion = me.champion;
      // Not that of a friend who left, and made this player host.
      if (this.changed && room.host === room.you) storage.set('plan', JSON.stringify(room.plan));
      if (me && room.players.length === 1) {
        this.solo = new Lobby(room.plan, [{ team: me.team }]);
        // Without friends the match runs here, so the server must not start one.
        if (me.ready) client.setReady(false);
      }
      this.setPhase(this.phase);
      // Back after a lost line, but the match is over or this player is out of it.
      if (idle || (inMatch && play !== match)) this.toLobby();
      else if (this.phase === 'lobby') this.lobby();
      else if (this.phase === 'result') this.redrawResult?.();
    };
    client.onMatch = (started) => {
      match = this.inside = started;
      this.begin(started, this.room ? `${this.room.code} ${started.id}` : '');
    };
    client.onBye = (why) => {
      const { room } = this;
      if (!room) return;
      const { code, plan } = room;
      const mine = lastCode() === code;
      this.forgetRoom();
      if (why === 'taken') return this.enterRoom(newCode(), plan);
      storage.set('room', '');
      if (why === 'gone' && this.phase === 'playing' && !this.play.online) return this.setPhase(this.phase);
      // It was this player's own room, so they want to play, not to read about it.
      if (why === 'gone' && mine) {
        this.enterRoom(newCode(), this.solo.plan);
        this.note = `Room ${code} has closed. This is a new one.`;
        return;
      }
      this.join(code, GOODBYES[why](code));
    };
    return client;
  }

  /** Draws the lobby: the room as the server knows it, or the game against bots. */
  private lobby(): void {
    const room = this.room ? this.online?.room : null;
    if (this.room && !room) return this.waiting('Connecting...');
    const me: RoomPlayer = {
      id: 1,
      name: storage.get('name') ?? 'You',
      champion: this.champion,
      team: this.solo.people[0].team,
      away: false,
      ready: false,
    };
    const view: LobbyView = room
      ? { ...room, code: this.room!.code, note: this.note }
      : { code: null, note: this.note, you: 1, host: 1, plan: this.solo.plan, players: [me], busy: false, playing: false, canReturn: false };
    this.screens.lobby(view, this.readyButton, this.lobbyActions(room ? this.online : null));
  }

  /** What the big button of the lobby and the result says. */
  private get readyButton(): ReadyButton {
    const room = this.alone ? null : this.online?.room;
    const on = room?.players.find((p) => p.id === room.you)?.ready ?? false;
    const left = this.online?.startsIn ?? null;
    if (left !== null) return { label: `Starts in ${Math.max(1, Math.ceil(left))}`, on, hint: '' };
    if (!room) return { label: this.phase === 'result' ? 'Rematch' : 'Play', on, hint: '' };
    const others = room.players.filter((p) => p.id !== room.you && !p.away && !p.ready).map((p) => p.name);
    const hint = others.length ? `${on ? 'Waiting for' : 'Not ready:'} ${others.join(', ')}` : on ? '' : 'Everyone waits for you.';
    return { label: on ? 'Ready ✓' : 'Ready', on, hint };
  }

  /** @param online the room to tell, or null for the game against bots */
  private lobbyActions(online: OnlineClient | null): LobbyActions {
    const { solo } = this;
    const setSolo = (change: () => unknown) => {
      change();
      storage.set('plan', JSON.stringify(solo.plan));
      this.lobby();
    };
    /** The host changes the setup: in the room, or here. */
    const setUp = (there: (room: OnlineClient) => void, here: () => unknown) => {
      if (!online) return setSolo(here);
      this.changed = true;
      there(online);
    };
    const setPlan = (next: (now: LobbyPlan) => LobbyPlan) => setUp((room) => room.setPlan(next(room.room!.plan)), () => solo.change(next(solo.plan)));
    return {
      size: (size) => setPlan((now) => (size === now.teamSize ? now : botsPlan(size, undefined, extrasOf(now)))),
      extra: (key, on) => setPlan((now) => ({ ...now, [key]: on })),
      turn: (team, on) => setUp((room) => room.turn(team, on), () => solo.turn(team, on)),
      team: (team) => (online ? online.setTeam(team) : setSolo(() => solo.move(solo.people[0], team))),
      pick: (champion) => {
        this.pick(champion);
        if (!online) this.lobby();
      },
      pickBot: (team, nth, champion) => setUp((room) => room.pickBot(team, nth, champion), () => solo.pickBot(team, nth, champion)),
      ready: () => this.rematch(),
      comeBack: () => online?.comeBack(),
      share: () => void this.share(),
      leave: () => this.menu(),
    };
  }

  /** From a match back to the lobby. A match on the server goes on with a bot in the player's place. */
  toLobby(): void {
    this.inside = null;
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
    if (canShare()) {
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
    return !this.room || !this.friends;
  }

  /**
   * The next match, with what the lobby says now. With friends it only says that this player is
   * ready, or not any more: the match starts when all are.
   */
  rematch(): void {
    const room = this.online?.room;
    if (!this.alone) {
      const on = room?.players.find((p) => p.id === room.you)?.ready ?? false;
      if (this.phase !== 'playing') this.online?.setReady(!on);
    } else if (!this.room && this.local) void this.startLocal(this.local);
    else this.begin(this.newPlay());
  }

  /** With ?net=local every match runs on the server in the page. */
  private async startLocal(local: OnlineClient): Promise<void> {
    if (this.phase === 'playing') this.toLobby();
    local.hello({ key: await deviceKey(), name: this.name, champion: this.champion }, this.solo.plan);
    local.pick(this.champion);
    local.setPlan(this.solo.plan);
    local.setTeam(this.team);
    local.setReady(true);
  }

  /** @param id of a match on the server, the same when the player comes back into it */
  private begin(play: Play, id = ''): void {
    this.play = play;
    this.endedFor = 0;
    this.frozen = 0;
    this.redrawResult = null;
    this.numbers.clear();
    this.killFeed.clear();
    this.out = !play.me.alive;
    this.note = '';
    this.idleFor = 0;
    this.rememberRoom();
    this.view.show(play.world, play.me);
    this.screens.hide();
    this.controls.play(this.out ? null : play.me.def);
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
    const { look, aiming, heldBy } = this.controls.frame(play.me, this.aimPoint);
    this.view.touch = this.controls.isTouch;
    this.view.update(this.events, look, aiming, dt, alpha);
    if (this.view.hitStop) this.frozen = this.view.hitStop;
    const inMatch = this.phase === 'playing';
    const isShown = inMatch || this.watching;
    if (isShown) this.numbers.update(this.view.hits, this.camera, dt);
    this.hud.update(isShown ? this.view.shown : NO_UNITS, play.names, this.camera);
    this.skillIcon.update(this.phase === 'playing' && play.me.alive ? play.me : null);
    this.countDown();
    const { me, world } = play;
    const fighting = this.phase === 'playing' && world.resultFor(me.team) === 'playing';
    // Without a living player nobody of the team comes back, also while its skeletons fight on.
    const hope = fighting && world.hasPlayer(me.team);
    this.respawnCount.update('Respawn in', hope && !me.alive ? me.respawnDelay - me.deadTime : null);
    this.mateFaces.update(hope ? this.view.mates : NO_MATES, this.camera, frameTime);
    this.scoreLine.update(isShown ? world.scores[me.id] : null, Math.max(1, this.teams.length - world.places.size), this.teams[0] > 1);
    this.followScores(frameTime);
    this.followOthers(frameTime);
    this.trapNote.update(inMatch ? this.events : null, me, play.names, frameTime);
    this.luckyNote.update(this.phase === 'playing' || this.watching ? this.events : null, play.names, this.teams[0] > 1, frameTime);
    this.killFeed.update(this.phase === 'playing' || this.watching ? this.events : null, world.all, me, play.names, frameTime);
    this.cancelNote.update(world.startsIn ? null : heldBy);
    this.startCount.update(inMatch ? world.startsIn : null, dt);
    this.updateStatus();
  }

  /** Keeps the number on the ready button right, without drawing the screen every frame. */
  private countDown(): void {
    if (this.phase === 'playing' || this.phase === 'menu' || this.online?.startsIn == null) return;
    const { label } = this.readyButton;
    if (label !== this.counted) this.screens.countdown((this.counted = label));
  }

  /** Hides the controls while the player is dead, and shows the result when it is decided. */
  private followMatch(dt: number): void {
    if (this.phase !== 'playing') return;
    const { world, me } = this.play;
    if (me.alive === this.out) {
      this.out = !me.alive;
      this.controls.play(this.out ? null : me.def);
    }
    if (world.resultFor(me.team) === 'playing') {
      // Online the server decides this, because others may still play.
      if (this.play.online || this.idleFor < IDLE_LIMIT) return;
      this.note = NOBODY_PLAYED;
      return this.toLobby();
    }
    this.endedFor += dt;
    if (this.goesOn || this.endedFor >= RESULT_DELAY) this.showResult();
  }

  /** Others still fight, and can be watched. On the server a match ends once every person there is out. */
  private get goesOn(): boolean {
    const { world, online } = this.play;
    const room = this.online?.room;
    return ![...world.places.values()].includes(1) && (!online || (room?.playing === true && room.busy));
  }

  private watch(): void {
    if (!this.goesOn) return;
    this.watching = true;
    document.body.classList.add('watching');
    this.watchedEnd = 0;
    if (this.online) this.online.watching = true;
    this.screens.hide();
    this.view.spectate(true);
  }

  private stopWatching(): void {
    if (!this.watching) return;
    this.watching = false;
    document.body.classList.remove('watching');
    if (this.online) this.online.watching = false;
    this.numbers.clear();
    this.view.spectate(false);
    this.watchBar.update(null);
  }

  /** From watching back to the result. */
  toTable(): void {
    this.stopWatching();
    this.redrawResult?.(true);
  }

  /** Shows the bar of who watches. After the end, or when the line is lost, the table comes by itself. */
  private followOthers(dt: number): void {
    if (!this.watching) return;
    this.outFor += dt;
    this.view.still = !this.goesOn;
    this.watchedEnd = this.goesOn ? 0 : this.watchedEnd + dt;
    if (this.watchedEnd >= RESULT_DELAY) return this.toTable();
    this.watchBar.update(this.title, this.outFor < PLACE_TIME);
  }

  /** Others may still fight behind the result: their numbers and places go on. */
  private followScores(dt: number): void {
    if (this.phase !== 'result' || this.watching || (this.scoresAge += dt) < SCORES_EVERY) return;
    this.scoresAge = 0;
    if (this.goesOn !== this.canWatch) this.redrawResult?.();
    const text = JSON.stringify([this.play.world.scores, [...this.play.world.places]]);
    if (text === this.scored) return;
    this.scored = text;
    this.screens.scores(scoreRows(this.play.world, this.play.names, this.play.me));
  }

  /** My team is out, or the match is over. While others still fight the player watches them, and the table waits. */
  private showResult(): void {
    const { play } = this;
    const { world, me } = play;
    const result = world.resultFor(me.team);
    const place = world.places.get(me.team)!;
    const title = result === 'won' ? 'Victory!' : result === 'draw' ? 'Draw' : this.teams.length > 2 ? `${placeName(place)} place` : 'Defeat';
    this.title = title;
    this.setPhase('result');
    this.outFor = 0;
    this.controls.play(null);
    const { report } = this;
    const { lines } = report;
    saveMatch({ at: Date.now(), result: `${title} ${matchName(this.teams)}.`, lines: report.allLines });
    const couldWatch = this.goesOn;
    /** Everything on it that can change, apart from the table. */
    const state = () => {
      const { label, hint } = this.readyButton;
      return `${label}${hint}${!this.alone && this.online?.room?.busy ? 'The others still play. ' : ''}${this.goesOn}`;
    };
    let first = true;
    const draw = () => {
      this.canWatch = this.goesOn;
      const room = this.alone ? null : this.online?.room;
      const others = room?.busy ? 'The others still play. ' : '';
      const { label, on, hint } = this.readyButton;
      this.screens.result({
        title,
        first,
        rows: scoreRows(world, play.names, me),
        next: { label, on, hint: others + hint, go: () => this.rematch() },
        back: () => this.toLobby(),
        backLabel: this.goesOn ? 'Leave' : this.room ? 'Room' : 'Change game',
        ...(couldWatch && { watch: this.goesOn ? () => this.watch() : null }),
        stats: { lines, copy: () => copyText(report.text(this.device())) },
      });
      first = false;
      return state();
    };
    let shown = '';
    // Someone is ready, or the others are done: only then, so that a tap on Copy stays visible.
    this.redrawResult = (always = false) => {
      if (!this.watching && (always || state() !== shown)) shown = draw();
    };
    if (couldWatch) return this.watch();
    this.numbers.clear();
    this.redrawResult();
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
    if (phase !== 'result') this.stopWatching();
    const isNew = phase !== this.phase;
    this.phase = phase;
    document.body.classList.toggle('playing', phase === 'playing');
    // Only in the menus may the page reload itself for a new build; in a room it would leave it.
    document.body.classList.toggle('in-menu', phase === 'menu' && !this.room);
    document.body.classList.toggle('in-room', phase === 'lobby');
    document.body.classList.toggle('with-friends', !this.alone);
    keepAwake(this.room !== null && phase !== 'menu');
    // News from the room must not close the menu under a thumb.
    if (isNew) this.onPhase();
  }

  /** Of this player, also if they have not typed one yet. */
  private get name(): string {
    return storage.get('name') || 'Player';
  }

  private newPlay(): Play {
    const { plan, team, champion } = this;
    const match = new Match(this.map, { ...new Lobby(plan, [{ team }]).game, countdown: START.count }, [{ team, champion, name: this.name }], Math.floor(Math.random() * 2 ** 31));
    return new OfflinePlay(match, this.hooks);
  }

  private updateStatus(): void {
    let html = '';
    if (this.phase === 'playing' && this.play.online && this.room && !this.socket) html = 'Connection lost. Reconnecting...';
    else if (this.phase === 'playing') {
      const { me } = this.play;
      const friends = this.room && !this.play.online ? (this.online?.room?.players ?? []).filter((p) => p.id !== this.online!.room!.you) : [];
      // The respawn countdown is there then.
      if (!me.alive) html = '';
      else if (friends.length) html = `${friends.map((p) => p.name).join(', ')} joined your room.`;
    }
    if (html === this.status) return;
    this.status = html;
    this.setStatus(html);
  }
}

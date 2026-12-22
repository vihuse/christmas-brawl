// The client's end of the line: asks for a place in a room, says what the player picks, and
// passes messages to the match that runs.
import type { ChampionPick } from '../data/picks';
import type { PlayHooks } from '../play';
import type { ArenaMap } from '../sim/map';
import type { Team } from '../sim/unit';
import type { Connection } from './connection';
import type { LobbyPlan } from './lobby';
import { PROTOCOL, type ClientMessage, type Goodbye, type RoomMessage, type ServerMessage } from './messages';
import { OnlineMatch } from './onlineMatch';

/** Seconds between two pings in a match, where they go with the inputs, and how many count. */
const PING_EVERY = 0.5;
const PINGS = 10;
/**
 * Outside matches only a few pings after joining, for the first match to start well timed.
 * More would keep a sleeping server awake.
 */
const MENU_PINGS = 3;
const MENU_PING_EVERY = 1;
/** Snapshots come 15 times per second. After this many seconds without one the line is dead. */
const DEAD_AFTER = 4;

/** Who wants a place in a room. The key is the secret that gives it back later. */
export interface Me {
  key: string;
  name: string;
  champion: ChampionPick;
  /** Not a person, so never host if one is there. */
  guest?: boolean;
}

export class OnlineClient {
  /** Who is in the room, after the server said so. */
  room: RoomMessage | null = null;
  /** Called after every change in the room. */
  onRoom: (room: RoomMessage) => void = () => {};
  /** Called when a match starts, or when this player comes back into one. */
  onMatch: (match: OnlineMatch) => void = () => {};
  /** The server closes the line, and it makes no sense to try again at once. */
  onBye: (why: Goodbye) => void = () => {};
  /** This player is out and watches the others, so a line without snapshots is dead then too. */
  watching = false;
  private match: OnlineMatch | null = null;
  private startAt: number | null = null;
  private now = 0;
  private pingAt = 0;
  private menuPings = 0;
  private lastSnapshot = 0;
  private lastPoll = 0;
  /** When the page last came back from a pause, such as a locked phone. */
  private wokeAt = 0;
  /** The last round trips, in seconds. */
  private readonly pings: number[] = [];

  constructor(private readonly map: ArenaMap, private readonly connection: Connection, private readonly hooks: PlayHooks) {}

  /** Has to come first. @param plan makes the room; without one it has to exist */
  hello(me: Me, plan?: LobbyPlan): void {
    this.send({ t: 'hello', v: PROTOCOL, ...me, ...(plan && { plan }) });
  }
  pick(champion: ChampionPick): void {
    this.send({ t: 'pick', champion });
  }
  setTeam(team: Team): void {
    this.send({ t: 'team', team });
  }
  /** Teams and bots. Only the host's counts. */
  setPlan(plan: LobbyPlan): void {
    this.send({ t: 'plan', plan });
  }
  turn(team: Team, on: boolean): void {
    this.send({ t: 'turn', team, on });
  }
  pickBot(team: Team, nth: number, champion: ChampionPick): void {
    this.send({ t: 'botPick', team, nth, champion });
  }
  setReady(on: boolean): void {
    this.send({ t: 'ready', on });
  }

  /** Whether nobody can see the page now. The others do not wait long for a hidden one. */
  setHidden(on: boolean): void {
    this.send({ t: 'hidden', on });
  }

  /** Seconds until the match starts, once everyone is ready. */
  get startsIn(): number | null {
    return this.startAt === null ? null : Math.max(0, this.startAt - this.now);
  }

  /** Out of the match, back in the room. A bot plays on. */
  leave(): void {
    this.match = null;
    this.send({ t: 'leave' });
  }
  /** Back into the match that still runs. */
  comeBack(): void {
    this.send({ t: 'return' });
  }
  /** Out of the room. Its place is free at once. */
  quit(): void {
    this.match = null;
    this.send({ t: 'quit' });
  }

  /** In a match, and nothing has come for a while: the line is gone, even if nobody said so. */
  get dead(): boolean {
    const { match } = this;
    return match !== null && (this.watching || match.world.resultFor(match.me.team) === 'playing') && this.now - this.lastSnapshot > DEAD_AFTER;
  }

  /** Call every frame. @param now seconds, the local clock */
  poll(now: number): void {
    // While the page was hidden nothing was read. That says nothing about the line.
    if (now - this.lastPoll > 1) this.lastSnapshot = this.wokeAt = now;
    this.lastPoll = this.now = now;
    this.match?.setNow(now);
    if (this.match && now - this.pingAt >= PING_EVERY) {
      this.pingAt = now;
      this.match.ping = Math.round(now * 1000);
    } else if (!this.match && this.room && this.menuPings < MENU_PINGS && now - this.pingAt >= MENU_PING_EVERY) {
      this.pingAt = now;
      this.menuPings++;
      this.send({ t: 'ping', id: Math.round(now * 1000) });
    }
    this.connection.poll(now, (text) => this.receive(JSON.parse(text) as ServerMessage));
  }

  get stats(): [name: string, value: string][] {
    return [['ping', this.pings.length ? `${(this.pings.at(-1)! * 1000).toFixed(0)} ms` : '?'], ...(this.match?.stats ?? [])];
  }

  /** For the report of the whole match: times in ms. */
  get numbers(): { ping: number | null; others: number; fixes: number; biggest: number } | null {
    if (!this.match) return null;
    return { ping: this.pings.length ? this.pings.at(-1)! * 1000 : null, ...this.match.totals };
  }

  private receive(message: ServerMessage): void {
    switch (message.t) {
      case 'pong':
        // The answer waited for the page to wake up. That is not the line.
        if (message.id / 1000 < this.wokeAt) return;
        this.pings.push(this.now - message.id / 1000);
        if (this.pings.length > PINGS) this.pings.shift();
        return;
      case 'snap':
        this.lastSnapshot = this.now;
        this.match?.receive(message);
        return;
      case 'room':
        this.room = message;
        this.startAt = message.startsIn === null ? null : this.now + message.startsIn / 1000;
        this.onRoom(message);
        return;
      case 'bye':
        this.onBye(message.why);
        return;
      case 'start':
        this.startAt = null;
        this.lastSnapshot = this.now;
        this.match = new OnlineMatch(this.map, message, this.now, Math.max(0, ...this.pings), (m) => this.send(m), this.hooks);
        this.onMatch(this.match);
        return;
    }
  }

  private send(message: ClientMessage): void {
    this.connection.send(JSON.stringify(message));
  }
}

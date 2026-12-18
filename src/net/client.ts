// The client's end of the line: joins a room, says what the player picks, and passes messages
// to the match that runs.
import type { ChampionKey } from '../data/champions';
import type { ModeKey } from '../data/modes';
import type { PlayHooks } from '../play';
import type { ArenaMap } from '../sim/map';
import type { Team } from '../sim/unit';
import type { Connection } from './connection';
import type { ClientMessage, RoomMessage, ServerMessage } from './messages';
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

export class OnlineClient {
  /** Who is in the room, after the server said so. */
  room: RoomMessage | null = null;
  /** Called after every change in the room. */
  onRoom: (room: RoomMessage) => void = () => {};
  /** Called when the host starts a match. */
  onMatch: (match: OnlineMatch) => void = () => {};
  /** The room was full. */
  onFull: () => void = () => {};
  private match: OnlineMatch | null = null;
  private asked = false;
  private now = 0;
  private pingAt = 0;
  private menuPings = 0;
  /** The last round trips, in seconds. */
  private readonly pings: number[] = [];

  constructor(private readonly map: ArenaMap, private readonly connection: Connection, private readonly hooks: PlayHooks) {}

  hello(name: string): void {
    this.send({ t: 'hello', name });
  }
  setMode(mode: ModeKey): void {
    this.send({ t: 'mode', mode });
  }
  pick(champion: ChampionKey): void {
    this.send({ t: 'pick', champion });
  }
  setTeam(team: Team): void {
    this.send({ t: 'team', team });
  }
  /** Only the host's start counts. */
  startMatch(): void {
    this.asked = true;
    this.send({ t: 'start' });
  }

  /** Alone in a room, as with ?net=local: picks and starts at once. */
  start(mode: ModeKey, champion: ChampionKey, onStart: (match: OnlineMatch) => void): void {
    this.match = null;
    this.onMatch = onStart;
    this.setMode(mode);
    this.pick(champion);
    this.startMatch();
  }

  /** Out of the match, back in the room. */
  leave(): void {
    this.match = null;
    this.asked = false;
    this.send({ t: 'leave' });
  }

  /** Asked for a match that has not come yet. */
  get waiting(): boolean {
    return this.asked && !this.match;
  }

  /** Call every frame. @param now seconds, the local clock */
  poll(now: number): void {
    this.now = now;
    this.match?.setNow(now);
    if (this.match && now - this.pingAt >= PING_EVERY) {
      this.pingAt = now;
      this.match.ping = Math.round(now * 1000);
    } else if (!this.match && this.menuPings < MENU_PINGS && now - this.pingAt >= MENU_PING_EVERY) {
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
        this.pings.push(this.now - message.id / 1000);
        if (this.pings.length > PINGS) this.pings.shift();
        return;
      case 'snap':
        this.match?.receive(message);
        return;
      case 'room':
        this.room = message;
        this.onRoom(message);
        return;
      case 'full':
        this.onFull();
        return;
      case 'start':
        this.asked = false;
        this.match = new OnlineMatch(this.map, message, this.now, Math.max(0, ...this.pings), (m) => this.send(m), this.hooks);
        this.onMatch(this.match);
        return;
    }
  }

  private send(message: ClientMessage): void {
    this.connection.send(JSON.stringify(message));
  }
}

// The client's end of the line: asks for matches and passes messages to the one that runs.
import type { ChampionKey } from '../data/champions';
import type { ModeKey } from '../data/modes';
import type { PlayHooks } from '../play';
import type { ArenaMap } from '../sim/map';
import type { Connection } from './connection';
import type { ClientMessage, ServerMessage } from './messages';
import { OnlineMatch } from './onlineMatch';

/** Seconds between two pings, and how many of them count. In a match they go with the inputs. */
const PING_EVERY = 0.5;
const PING_IN_MENUS = 2;
const PINGS = 10;

export class OnlineClient {
  private match: OnlineMatch | null = null;
  private ask = 0;
  private onStart: ((match: OnlineMatch) => void) | null = null;
  private now = 0;
  private pingAt = 0;
  /** The last round trips, in seconds. */
  private readonly pings: number[] = [];

  constructor(private readonly map: ArenaMap, private readonly connection: Connection, private readonly hooks: PlayHooks) {}

  /** @param onStart gets the match once the server has started it */
  start(mode: ModeKey, champion: ChampionKey, onStart: (match: OnlineMatch) => void): void {
    this.match = null;
    this.onStart = onStart;
    this.send({ t: 'start', ask: ++this.ask, mode, champion });
  }

  leave(): void {
    this.match = this.onStart = null;
    this.send({ t: 'leave' });
  }

  /** Asked the server for a match and waits for it. */
  get waiting(): boolean {
    return this.onStart !== null;
  }

  /** Call every frame. @param now seconds, the local clock */
  poll(now: number): void {
    this.now = now;
    this.match?.setNow(now);
    if (now - this.pingAt >= (this.match ? PING_EVERY : PING_IN_MENUS)) {
      this.pingAt = now;
      const id = Math.round(now * 1000);
      if (this.match) this.match.ping = id;
      else this.send({ t: 'ping', id });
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
    if (message.t === 'pong') {
      this.pings.push(this.now - message.id / 1000);
      if (this.pings.length > PINGS) this.pings.shift();
    } else if (message.t === 'snap') {
      this.match?.receive(message);
    } else if (this.onStart && message.ask === this.ask) {
      const { onStart } = this;
      this.onStart = null;
      this.match = new OnlineMatch(this.map, message, this.now, Math.max(0, ...this.pings), (m) => this.send(m), this.hooks);
      onStart(this.match);
    }
  }

  private send(message: ClientMessage): void {
    this.connection.send(JSON.stringify(message));
  }
}

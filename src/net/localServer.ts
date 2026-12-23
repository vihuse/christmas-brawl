// A Room inside the page, for ?net=local: the whole online game without a server.
import { FixedClock } from '../sim/clock';
import type { ArenaMap } from '../sim/map';
import { SlowPipe, type Connection, type LagOptions } from './connection';
import { Room, type Seat } from './room';

/** After a longer pause, such as a hidden tab, the match goes on from where it was. */
const MAX_PAUSE = 0.5;

export class LocalServer implements Connection {
  readonly room: Room;
  private readonly seat: Seat;
  private readonly clock = new FixedClock();
  private readonly there: SlowPipe;
  private readonly back: SlowPipe;
  private now: number;

  constructor(map: ArenaMap, options: LagOptions, now: number, random: () => number = Math.random, count?: number) {
    this.now = now;
    this.room = new Room(map, { random, count, now: () => this.now * 1000 });
    this.there = new SlowPipe(options, random);
    this.back = new SlowPipe(options, random);
    this.seat = this.room.connect({ send: (text) => this.back.push(this.now, text), close: () => {} });
  }

  send(text: string): void {
    this.there.push(this.now, text);
  }

  /** The server's own work. Runs on a timer, because a server does not wait for frames. */
  run(now: number): void {
    const passed = Math.min(now - this.now, MAX_PAUSE);
    this.now = now;
    this.there.poll(now, (text) => this.seat.receive(text));
    const { due } = this.room;
    if (due !== null && due <= now * 1000) this.room.upkeep();
    this.clock.advance(passed, () => this.room.step());
  }

  poll(now: number, receive: (text: string) => void): void {
    this.run(now);
    this.back.poll(now, receive);
  }
}

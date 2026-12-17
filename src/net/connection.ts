// A line to the server, and one that is bad on purpose to test with.

/** Text messages that arrive complete and in order, as over a WebSocket. */
export interface Connection {
  send(text: string): void;
  /** Hands over what has arrived. Call it every frame. */
  poll(now: number, receive: (text: string) => void): void;
}

/** In milliseconds, except `stall`. */
export interface LagOptions {
  /** Added to the round trip: half on the way there, half on the way back. */
  lag: number;
  /** Up to this much more, at random, for a round trip. */
  jitter: number;
  /** A pause of 0.3 s about every this many seconds, like a lost packet on mobile data. 0 for none. */
  stall: number;
}

export const NO_LAG: LagOptions = { lag: 0, jitter: 0, stall: 0 };
const STALL_TIME = 0.3;

/**
 * One direction of a slow line. Nothing is lost or overtaken, because WebSockets do not do
 * that either: a late message holds up all that follow. Times are in seconds.
 */
export class SlowPipe {
  private readonly waiting: { due: number; text: string }[] = [];
  private lastDue = 0;
  private stallFrom: number;

  constructor(private readonly options: LagOptions, private readonly random: () => number = Math.random) {
    this.stallFrom = options.stall ? options.stall * (0.5 + random()) : Infinity;
  }

  push(now: number, text: string): void {
    const { lag, jitter, stall } = this.options;
    let due = now + (lag + jitter * this.random()) / 2000;
    if (now >= this.stallFrom) {
      due = Math.max(due, this.stallFrom + STALL_TIME);
      if (now >= this.stallFrom + STALL_TIME) this.stallFrom = now + stall * (0.5 + this.random());
    }
    this.lastDue = Math.max(this.lastDue, due);
    this.waiting.push({ due: this.lastDue, text });
  }

  poll(now: number, receive: (text: string) => void): void {
    while (this.waiting.length && this.waiting[0].due <= now) receive(this.waiting.shift()!.text);
  }
}

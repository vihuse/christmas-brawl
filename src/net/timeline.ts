import { STEP } from '../sim/world';

/** How much faster or slower time may run to catch up. Less than this is not visible. */
const DRIFT = 0.1;
/** Further off than this many steps it jumps. */
const JUMP = 8;
/** With fewer samples than this it is still finding its place, and jumps there. */
const SETTLED = 8;

/**
 * Turns the local clock into a time on the server, in sim steps. Each sample says "at this
 * local time, the server was there", and they differ because the line is uneven. A share of them
 * picks one: 0.8 means that 80% of the samples are at or below it. So one hiccup changes nothing,
 * and a line that stays slow moves the timeline.
 */
export class Timeline {
  private samples: { at: number; offset: number }[] = [];
  private target: number | null = null;
  private offset = 0;
  private last = 0;

  /**
   * @param margin steps added to what the samples say
   * @param window seconds of samples that count
   */
  constructor(private readonly share: number, private readonly margin: number, private readonly window = 2) {}

  /** A first guess, until there are samples. */
  begin(now: number, tick: number): void {
    this.offset = tick - now / STEP;
    this.last = now;
  }

  sample(at: number, tick: number): void {
    this.samples.push({ at, offset: tick - at / STEP });
    this.samples = this.samples.filter((s) => s.at > at - this.window);
    const sorted = this.samples.map((s) => s.offset).sort((a, b) => a - b);
    this.target = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * this.share))] + this.margin;
  }

  /** The server time that belongs to `now`, in steps. */
  at(now: number): number {
    if (this.target !== null) {
      const error = this.target - this.offset;
      const most = ((now - this.last) / STEP) * DRIFT;
      const jump = Math.abs(error) > JUMP || (this.samples.length < SETTLED && Math.abs(error) > 1);
      this.offset += jump ? error : Math.max(-most, Math.min(most, error));
    }
    this.last = now;
    return now / STEP + this.offset;
  }
}

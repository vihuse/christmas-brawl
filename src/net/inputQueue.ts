import { IDLE, type Intent } from '../sim/unit';
import { readIntent, type WireIntent } from './messages';

/** When nothing arrives, a unit keeps running for this many steps (0.25 s), then it stops. */
const GUESS_STEPS = 8;
/** A tap that comes later than this many steps (0.5 s) is forgotten: nobody wants it any more. */
const LATEST_TAP = 15;
/** An input for a step further away than this (2 s) is wrong or a trick. */
const FAR = 60;
/** More than this per snapshot are not worth reporting. */
const MAX_ARRIVALS = 16;

/** What to assume for a step without input. The client assumes the same. */
export function guessIntent(last: Intent, missing: number): Intent {
  return missing <= GUESS_STEPS ? { ...last, attack: false, skill: false } : IDLE;
}

/**
 * The inputs of one player. Each is meant for one step, and each step takes exactly one, so
 * sending more or faster never makes a unit faster.
 */
export class InputQueue {
  private readonly waiting = new Map<number, Intent>();
  private last = IDLE;
  private missing = 0;
  private lateTap: Intent | null = null;
  private arrivals: [tick: number, next: number][] = [];

  /** @param next the step that runs next */
  add(wire: WireIntent, next: number): void {
    const [tick] = wire;
    if (this.arrivals.length < MAX_ARRIVALS) this.arrivals.push([tick, next]);
    if (Math.abs(tick - next) > FAR) return;
    const intent = readIntent(wire);
    if (tick >= next) this.waiting.set(tick, intent);
    // Too late to run, but not to attack.
    else if ((intent.attack || intent.skill) && next - tick <= LATEST_TAP) this.lateTap = intent;
  }

  take(tick: number): Intent {
    const found = this.waiting.get(tick);
    this.waiting.delete(tick);
    this.missing = found ? 0 : this.missing + 1;
    if (found) this.last = found;
    const intent = found ?? guessIntent(this.last, this.missing);
    const tap = this.lateTap;
    if (!tap) return intent;
    this.lateTap = null;
    return { ...intent, aim: tap.aim, reach: tap.reach, attack: intent.attack || tap.attack, skill: intent.skill || tap.skill };
  }

  /** What came in since the last call, so that the client knows how early to send. */
  takeArrivals(): [tick: number, next: number][] {
    const { arrivals } = this;
    this.arrivals = [];
    return arrivals;
  }
}

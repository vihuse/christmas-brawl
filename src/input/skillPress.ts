/** Seconds: a shorter press is a tap, as on a stick. */
const TAP = 0.2;

/** What holds it: the key E or the right mouse button. */
export type Holder = 'key' | 'mouse';

/**
 * E or the right mouse button: hold to aim the special, let go to use it.
 * A press without a full charge does nothing, even if the charge fills up meanwhile.
 * No DOM in here, so it is unit-testable.
 */
export class SkillPress {
  /** The special is charged. Kept up to date from outside. */
  ready = false;
  private by: Holder | null = null;
  private released: 'tap' | 'aimed' | null = null;
  private since = 0;

  /** Aiming right now. */
  get held(): boolean {
    return this.by !== null;
  }
  /** What it is held with, or null. */
  get heldBy(): Holder | null {
    return this.by;
  }

  /** @param now seconds */
  press(by: Holder, now: number): void {
    // A release that no sim step has taken yet is about to use the charge.
    if (!this.ready || this.released || this.by) return;
    this.by = by;
    this.since = now;
  }

  /** Only what holds it can let go. */
  release(by: Holder, now: number): void {
    if (this.by !== by) return;
    this.released = now - this.since < TAP ? 'tap' : 'aimed';
    this.by = null;
  }

  /** Once after a release: what it was. */
  take(): 'tap' | 'aimed' | null {
    const wanted = this.released;
    this.released = null;
    return wanted;
  }

  /** Lets go without using it. */
  cancel(): void {
    this.by = null;
  }

  reset(): void {
    this.ready = false;
    this.by = this.released = null;
  }
}

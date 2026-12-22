/** Seconds: a shorter press is a tap, as on a stick. */
const TAP = 0.2;

/**
 * E or the right mouse button: hold to aim the special, let go to use it.
 * A press without a full charge does nothing, even if the charge fills up meanwhile.
 * No DOM in here, so it is unit-testable.
 */
export class SkillPress {
  /** The special is charged. Kept up to date from outside. */
  ready = false;
  private down = false;
  private released: 'tap' | 'aimed' | null = null;
  private since = 0;

  /** Aiming right now. */
  get held(): boolean {
    return this.down;
  }

  /** @param now seconds */
  press(now: number): void {
    // A release that no sim step has taken yet is about to use the charge.
    if (!this.ready || this.released || this.down) return;
    this.down = true;
    this.since = now;
  }

  release(now: number): void {
    if (this.down) this.released = now - this.since < TAP ? 'tap' : 'aimed';
    this.down = false;
  }

  /** Once after a release: what it was. */
  take(): 'tap' | 'aimed' | null {
    const wanted = this.released;
    this.released = null;
    return wanted;
  }

  /** Lets go without using it. */
  cancel(): void {
    this.down = false;
  }

  reset(): void {
    this.ready = this.down = false;
    this.released = null;
  }
}

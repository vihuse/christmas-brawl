/**
 * E or the right mouse button: hold to aim the special, let go to use it.
 * A press without a full charge does nothing, even if the charge fills up meanwhile.
 * No DOM in here, so it is unit-testable.
 */
export class SkillPress {
  /** The special is charged. Kept up to date from outside. */
  ready = false;
  private down = false;
  private released = false;

  /** Aiming right now. */
  get held(): boolean {
    return this.down;
  }

  press(): void {
    // A release that no sim step has taken yet is about to use the charge.
    if (this.ready && !this.released) this.down = true;
  }

  release(): void {
    if (this.down) this.released = true;
    this.down = false;
  }

  /** True once after a release. */
  take(): boolean {
    const wanted = this.released;
    this.released = false;
    return wanted;
  }

  /** Lets go without using it. */
  cancel(): void {
    this.down = false;
  }

  reset(): void {
    this.ready = this.down = this.released = false;
  }
}

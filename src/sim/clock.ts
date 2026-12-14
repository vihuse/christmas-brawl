// Turns uneven screen frames into equal simulation steps.
import { STEP } from './world';

/** Less than this is a rounding error, not time still to wait. */
const EPSILON = 1e-9;

export class FixedClock {
  private waiting = 0;

  /**
   * Runs as many steps as fit in the time that passed.
   * @returns 0 to 1, how far the screen is from the previous step to the latest one
   */
  advance(dt: number, step: () => void): number {
    this.waiting += dt;
    while (this.waiting >= STEP - EPSILON) {
      this.waiting -= STEP;
      step();
    }
    return Math.max(0, this.waiting / STEP);
  }
}

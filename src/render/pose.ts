// The sim moves in 30 steps per second. The screen shows the way between the
// last two steps, so movement is smooth at any frame rate.
import type { Vec2 } from '../sim/collision';

export interface Pose extends Vec2 {
  facing: number;
}

/**
 * Units run 0.2 per step and shots fly 0.6. This far is a jump, such as an enemy that comes out
 * of a bush online, and drawing the way between would look like a dash.
 */
const JUMP = 2.5;

export class SmoothPose {
  private from: Pose;
  private to: Pose;
  /** Reused, so that drawing makes no garbage. */
  private readonly now: Pose;

  constructor({ x, z, facing }: Pose) {
    this.from = { x, z, facing };
    this.to = { x, z, facing };
    this.now = { x, z, facing };
  }

  /** Stands still at this place, without drawing a way to it. */
  reset({ x, z, facing }: Pose): void {
    Object.assign(this.from, { x, z, facing });
    Object.assign(this.to, { x, z, facing });
  }

  /** Call after every sim step. */
  step({ x, z, facing }: Pose): void {
    const old = this.from;
    this.from = this.to;
    this.to = old;
    old.x = x;
    old.z = z;
    old.facing = facing;
    if (Math.hypot(x - this.from.x, z - this.from.z) > JUMP) Object.assign(this.from, old);
  }

  /**
   * @param alpha 0 for the previous step, 1 for the latest
   * @returns always the same object; copy it to keep it
   */
  at(alpha: number): Pose {
    const { from, to, now } = this;
    const turn = Math.atan2(Math.sin(to.facing - from.facing), Math.cos(to.facing - from.facing));
    now.x = from.x + (to.x - from.x) * alpha;
    now.z = from.z + (to.z - from.z) * alpha;
    now.facing = from.facing + turn * alpha;
    return now;
  }
}

// The sim moves in 30 steps per second. The screen shows the way between the
// last two steps, so movement is smooth at any frame rate.
import type { Vec2 } from '../sim/collision';

export interface Pose extends Vec2 {
  facing: number;
}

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

  /** Call after every sim step. */
  step({ x, z, facing }: Pose): void {
    const old = this.from;
    this.from = this.to;
    this.to = old;
    old.x = x;
    old.z = z;
    old.facing = facing;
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

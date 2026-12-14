// The sim moves in 30 steps per second. The screen shows the way between the
// last two steps, so movement is smooth at any frame rate.
import type { Vec2 } from '../sim/collision';

export interface Pose extends Vec2 {
  facing: number;
}

export class SmoothPose {
  private from: Pose;
  private to: Pose;

  constructor(start: Pose) {
    this.from = this.to = { ...start };
  }

  /** Call after every sim step. */
  step({ x, z, facing }: Pose): void {
    this.from = this.to;
    this.to = { x, z, facing };
  }

  /** @param alpha 0 for the previous step, 1 for the latest */
  at(alpha: number): Pose {
    const { from, to } = this;
    const turn = Math.atan2(Math.sin(to.facing - from.facing), Math.cos(to.facing - from.facing));
    return {
      x: from.x + (to.x - from.x) * alpha,
      z: from.z + (to.z - from.z) * alpha,
      facing: from.facing + turn * alpha,
    };
  }
}

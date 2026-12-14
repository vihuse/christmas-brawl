// Decides where the camera aims: at what the player is aiming at now, or at the
// skill shot they just let go of, until it lands.
import type { Vec2 } from '../sim/collision';

/** The attack or skill being aimed. */
export interface CameraAim {
  slot: 'attack' | 'skill';
  /** Where the shot starts. */
  from: Vec2;
  dir: Vec2;
  range: number;
}

/** A release reaches the sim up to two steps later. Waiting that long avoids a twitch of the camera. */
const RELEASE_GRACE = 0.1;
/** Never holds longer than this after the shot has left. */
const MAX_HOLD = 1;

export type SkillShot = 'none' | 'casting' | 'flying';

export class AimHold {
  private last: CameraAim | null = null;
  private grace = 0;
  private held = 0;

  /**
   * @param aim what the player is aiming now
   * @param shot what their skill shot is doing
   */
  update(aim: CameraAim | null, shot: SkillShot, player: Vec2, dt: number): CameraAim | null {
    if (aim) {
      this.last = aim;
      this.grace = RELEASE_GRACE;
      this.held = 0;
    } else if (this.last?.slot === 'skill' && shot === 'casting') {
      this.last = { ...this.last, from: { x: player.x, z: player.z } };
    } else if (this.last?.slot === 'skill' && shot === 'flying' && this.held < MAX_HOLD) {
      this.held += dt;
      this.grace = 0;
    } else if ((this.grace -= dt) <= 0) {
      this.last = null;
    }
    return this.last;
  }

  clear(): void {
    this.last = null;
  }
}

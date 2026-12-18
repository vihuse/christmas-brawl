// Whether a person really plays. A page sends inputs all the time, also when nobody touches it.
import type { Intent } from '../sim/unit';

/** Seconds without anyone doing anything before a match ends. */
export const IDLE_LIMIT = 60;
/** A mouse that lies still may still aim a little elsewhere, when the camera shakes. */
const AIM_MOVED = 0.1;

export class ActivityWatch {
  private x = 0;
  private z = 0;

  /** @returns whether this intent shows that someone is there */
  active({ move, aim, attack, skill }: Intent): boolean {
    const aimed = aim !== null && Math.hypot(aim.x - this.x, aim.z - this.z) > AIM_MOVED;
    if (aimed) {
      this.x = aim.x;
      this.z = aim.z;
    }
    return aimed || attack || skill || move.x !== 0 || move.z !== 0;
  }
}

// Where a bot goes while it retreats or hides. It never stays at one spot: it walks from one to the next.
// How it walks, dodges and shoots back is in bot.ts.
import { ESCAPE, PLANS } from '../data/bots';
import type { BotView } from './bot';
import { segmentHitsBox, type Vec2 } from './collision';
import { SHOT_CORE } from './projectiles';
import type { Random } from './random';
import { REVEAL_DISTANCE } from './targeting';
import type { Unit } from './unit';
import { STEP } from './world';

/** Close enough to a spot to look for the next one. */
const ARRIVED = 1.2;
/** Seconds between two looks at whether a spot is still good. */
const LOOK_EVERY = 0.4;

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether a shot or swing can get from one place to another. */
export const inSight = (a: Vec2, b: Vec2, world: BotView) => world.solids.every((s) => segmentHitsBox(a, b, s, SHOT_CORE) === null);

/** Whether this enemy could hit the unit where it is now, or after a step. */
export const canHit = (enemy: Unit, me: Unit, world: BotView) => apart(enemy, me) <= enemy.def.basic.range + me.def.radius + 1 && inSight(enemy, me, world);

export class Escape {
  /** Where it goes now. Null: no good place, so just away from the enemies. */
  spot: Vec2 | null = null;
  private sinceLook = Infinity;
  private stopLeft = 0;

  constructor(private readonly random: Random) {}

  reset(): void {
    this.spot = null;
    this.sinceLook = Infinity;
    this.stopLeft = 0;
  }

  /**
   * Call once per step while it runs.
   * @param threats the enemies that its team sees
   * @returns whether it may stand still for a moment
   */
  step(me: Unit, threats: readonly Unit[], world: BotView): boolean {
    const calm = me.bush !== undefined && threats.every((u) => apart(u, me) > PLANS.nearby && !canHit(u, me, world));
    if (this.stopLeft > 0 && calm) {
      this.stopLeft -= STEP;
      return true;
    }
    this.stopLeft = 0;
    this.sinceLook += STEP;
    if (this.spot && apart(this.spot, me) < ARRIVED) {
      this.spot = this.pick(me, threats, world);
      if (calm) this.stopLeft = ESCAPE.stop[0] + (ESCAPE.stop[1] - ESCAPE.stop[0]) * this.random();
    } else if (this.sinceLook > LOOK_EVERY) {
      this.sinceLook = 0;
      if (!this.spot || !this.isGood(this.spot, me, threats)) this.spot = this.pick(me, threats, world);
    }
    return this.stopLeft > 0;
  }

  /** Not past an enemy, and not where one would find it at once. */
  private isGood(at: Vec2, me: Unit, threats: readonly Unit[]): boolean {
    const way = apart(at, me);
    return threats.every((u) => apart(u, at) > Math.max(way, REVEAL_DISTANCE));
  }

  /** A place near to it and far from every enemy, but not where it is. With some chance, so that it does not go round and round. */
  private pick(me: Unit, threats: readonly Unit[], world: BotView): Vec2 | null {
    let best: Vec2 | null = null;
    let most = -Infinity;
    for (const { tiles } of world.map.bushes) {
      for (const at of tiles) {
        const way = apart(at, me);
        if (way < ARRIVED || !this.isGood(at, me, threats)) continue;
        const safe = Math.min(14, ...threats.map((u) => apart(u, at)));
        const worth = safe - way * 0.6 + this.random() * 4;
        if (worth <= most) continue;
        most = worth;
        best = at;
      }
    }
    return best;
  }
}

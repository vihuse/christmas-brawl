// Keeps a bot's movement calm. What a bot wants can change every step, for
// example at a rock corner where it sees its target, loses it, and sees it again.
// A person's thumb does not flip like that, so neither does a bot.
import { BOT } from '../data/bots';
import type { Vec2 } from './collision';
import type { Unit } from './unit';
import type { BotView } from './bot';
import { STEP } from './world';

/** A change of more than 15 degrees counts as a new direction. */
const SAME_DIRECTION = Math.cos(Math.PI / 12);
/** A direction is blocked if a rock is this close ahead. */
const BLOCKED_WITHIN = 0.5;
/** Share of the body that has to fit past a rock. A unit that touches one is not stuck. */
export const BODY_FIT = 0.9;

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z;

export function direction(from: Vec2, to: Vec2): Vec2 {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  return d > 1e-6 ? { x: (to.x - from.x) / d, z: (to.z - from.z) / d } : { x: 0, z: 1 };
}

/** Turns a direction towards another one, by at most `max` radians. */
function turnTowards(from: Vec2, to: Vec2, max: number): Vec2 {
  const angle = Math.atan2(from.x * to.z - from.z * to.x, dot(from, to));
  if (Math.abs(angle) <= max) return to;
  const a = Math.sign(angle) * max;
  return { x: from.x * Math.cos(a) - from.z * Math.sin(a), z: from.x * Math.sin(a) + from.z * Math.cos(a) };
}

export class Steering {
  private pathLeft = 0;
  /** Where to walk next, or null while the way to the goal is straight. */
  private waypoint: Vec2 | null = null;
  /** The direction it settled on, and how long it has to stay with it. */
  private chosen: Vec2 | null = null;
  private keepLeft = 0;
  /** The direction it really moves in. Turns towards the chosen one. */
  private heading: Vec2 | null = null;

  /** The direction to a place, around rocks. Looks for a new path a few times per second. */
  towards(me: Unit, goal: Vec2, world: BotView): Vec2 {
    this.pathLeft -= STEP;
    if (this.pathLeft <= 0) {
      this.pathLeft = BOT.repathTime;
      const next = world.paths.next(me, goal, me.def.radius * BODY_FIT);
      this.waypoint = next === goal ? null : next;
    }
    return direction(me, this.waypoint ?? goal);
  }

  /** Goes on from where another one is heading. */
  takeOver({ heading }: Steering): void {
    this.heading = heading;
    this.chosen = null;
    this.keepLeft = this.pathLeft = 0;
  }

  /** Call once per step with the direction the bot wants, or null to stand still. */
  move(me: Unit, wanted: Vec2 | null, world: BotView): Vec2 {
    this.keepLeft -= STEP;
    if (!wanted) {
      this.chosen = this.heading = null;
      return { x: 0, z: 0 };
    }
    if (!this.chosen || dot(this.chosen, wanted) >= SAME_DIRECTION) {
      this.chosen = wanted;
    } else if (this.keepLeft <= 0 || this.shouldDodge(me, this.chosen, wanted, world)) {
      this.chosen = wanted;
      this.keepLeft = BOT.keepDirection;
    }
    this.heading = turnTowards(this.heading ?? this.chosen, this.chosen, ((BOT.turnSpeed * Math.PI) / 180) * STEP);
    return this.heading;
  }

  /** Leaves a direction early only for one that is really better, or it would flip at every bump. */
  private shouldDodge(me: Unit, from: Vec2, to: Vec2, world: BotView): boolean {
    const kept = BOT.keepDirection - this.keepLeft;
    return kept >= BOT.keepBlocked && this.blocked(me, from, world) && !this.blocked(me, to, world);
  }

  private blocked(me: Unit, dir: Vec2, world: BotView): boolean {
    const ahead = { x: me.x + dir.x * BLOCKED_WITHIN, z: me.z + dir.z * BLOCKED_WITHIN };
    return !world.paths.clear(me, ahead, me.def.radius * BODY_FIT);
  }
}

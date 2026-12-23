// What a bot does when it is hurt or outnumbered: one of a few things, by chance, with the odds in data/bots.ts.
// It never stays at one spot, but goes from one to the next. How it walks, dodges and shoots is in bot.ts.
import { ALONE_ODDS, CHARACTER_ODDS, ESCAPE, ODDS, PLANS, type Character, type Choice } from '../data/bots';
import type { Crate } from './arena';
import type { BotView } from './bot';
import { segmentHitsBox, type Vec2 } from './collision';
import { bushAt, TILE } from './map';
import { SHOT_CORE } from './projectiles';
import type { Random } from './random';
import { REVEAL_DISTANCE } from './targeting';
import type { Unit } from './unit';
import { STEP } from './world';

/** Close enough to a spot to look for the next one. */
const ARRIVED = 1.2;
/** Seconds between two looks at whether a spot is still good. */
const LOOK_EVERY = 0.4;
/** Seconds that it stays with a choice even if that does not work. */
const LEAST = 1;
/** Looks for rocks and open places within this distance. */
const AROUND = 12;

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether a shot or swing can get from one place to another. */
export const inSight = (a: Vec2, b: Vec2, world: BotView) => world.solids.every((s) => segmentHitsBox(a, b, s, SHOT_CORE) === null);

/** Whether this enemy could hit the unit where it is now, or after a step. */
export const canHit = (enemy: Unit, me: Unit, world: BotView) => apart(enemy, me) <= enemy.def.basic.range + me.def.radius + 1 && inSight(enemy, me, world);

/** What it knows when it decides. */
export interface Trouble {
  me: Unit;
  /** The enemies that its team sees. */
  threats: readonly Unit[];
  /** It runs because it is alone, not because it is hurt. */
  alone: boolean;
  /** Its living mates. */
  mates: readonly Unit[];
  world: BotView;
  /** Seconds since its match began. */
  time: number;
}

export class Escape {
  choice: Choice | null = null;
  /** Where it goes now. Null: no good place, so just away from the enemies. */
  spot: Vec2 | null = null;
  /** The box it breaks to get a heal. */
  box: Crate | null = null;
  private left = 0;
  private age = 0;
  private sinceLook = 0;
  private stopLeft = 0;

  /**
   * @param brave how likely it is to fight on or to bait, 1 is usual
   * @param lowHp the share of its HP at which it retreats
   */
  constructor(private readonly character: Character, private readonly brave: number, private readonly lowHp: number, private readonly random: Random) {}

  reset(): void {
    this.choice = this.spot = this.box = null;
    this.stopLeft = 0;
  }

  /** Call once per step while it is in trouble. Returns whether it may stand still for a moment. */
  step(now: Trouble): boolean {
    const { me, threats, world } = now;
    this.left -= STEP;
    this.age += STEP;
    this.sinceLook += STEP;
    const calm = me.bush !== undefined && threats.every((u) => apart(u, me) > PLANS.nearby && !canHit(u, me, world));
    if (this.stopLeft > 0 && calm) {
      this.stopLeft -= STEP;
      return true;
    }
    this.stopLeft = 0;
    if (!this.choice || (this.left <= 0 && threats.length) || (this.choice === 'bait' && !threats.length) || (this.age > LEAST && this.isFound(now))) {
      this.choose(now);
    } else if (this.spot && apart(this.spot, me) < ARRIVED) {
      this.look(now);
      if (calm) this.stopLeft = ESCAPE.stop[0] + (ESCAPE.stop[1] - ESCAPE.stop[0]) * this.random();
    } else if (this.sinceLook > LOOK_EVERY) {
      this.sinceLook = 0;
      const { spot } = this;
      if (!spot || !this.isGood(this.choice, spot, now)) this.look(now);
    }
    return this.stopLeft > 0;
  }

  /** The next spot for what it does. If there is none, it does something else. */
  private look(now: Trouble): void {
    this.spot = this.pick(this.choice!, now);
    this.box = this.spot ? null : this.boxFor(this.choice!, now);
    if (!this.spot && !this.box && this.choice !== 'bait' && this.age > LEAST) this.choose(now);
  }

  /** An enemy saw it in its bush. */
  private isFound({ me, threats }: Trouble): boolean {
    return this.choice === 'bush' && me.bush !== undefined && me.revealed > 0 && threats.some((u) => apart(u, me) < PLANS.shootBack);
  }

  private choose(now: Trouble): void {
    const { me, threats, time } = now;
    const kind = me.def.basic.kind === 'melee' ? 'melee' : 'ranged';
    const { from, to, times } = ESCAPE.braver;
    const late = 1 + (times - 1) * Math.max(0, Math.min(1, (time - from) / (to - from)));
    const nerve = this.brave * Math.max(ESCAPE.scared, Math.min(1, me.hp / me.def.hp / this.lowHp));
    const options = (Object.keys(ODDS[kind]) as Choice[]).map((choice) => {
      const spot = this.pick(choice, now);
      const box = spot ? null : this.boxFor(choice, now);
      const at = spot ?? box;
      let odds = ODDS[kind][choice] * (CHARACTER_ODDS[this.character][choice] ?? 1);
      if (now.alone) odds *= ALONE_ODDS[kind][choice] ?? 1;
      if (choice === 'fight') odds *= threats.length ? nerve * late * (this.choice ? ESCAPE.secondThoughts : 1) : 0;
      else if (choice === 'bait') odds *= threats.length ? nerve : 0;
      else odds *= at ? ESCAPE.half / (ESCAPE.half + apart(at, me)) : 0;
      return { choice, spot, box, odds };
    });
    let left = this.random() * options.reduce((sum, o) => sum + o.odds, 0);
    const { choice, spot, box } = options.find((o) => (left -= o.odds) < 0) ?? { choice: 'open' as const, spot: null, box: null };
    const [least, most] = PLANS.keep;
    Object.assign(this, { choice, spot, box, age: 0, sinceLook: 0, left: least + (most - least) * this.random() });
  }

  /** A near place that is good for this, and far from every enemy. With some chance, so that it does not go round and round. */
  private pick(choice: Choice, now: Trouble): Vec2 | null {
    const { me, threats } = now;
    let best: Vec2 | null = null;
    let most = -Infinity;
    for (const at of this.places(choice, now)) {
      const way = apart(at, me);
      if (way < ARRIVED || !this.isGood(choice, at, now)) continue;
      let safe = 14;
      for (const u of threats) safe = Math.min(safe, apart(u, at));
      const worth = safe - way * 0.6 + this.random() * 4;
      if (worth <= most) continue;
      most = worth;
      best = { x: at.x, z: at.z };
    }
    return best;
  }

  private places(choice: Choice, { me, mates, alone, world }: Trouble): readonly Vec2[] {
    switch (choice) {
      case 'bush':
        return world.map.bushes.flatMap((b) => b.tiles);
      case 'cover':
      case 'open':
        return world.paths.tilesAround(me, AROUND);
      case 'bait':
        // A shooter keeps its distance by itself.
        return me.def.basic.kind === 'melee' ? world.paths.tilesAround(me, AROUND) : [];
      case 'heal':
        return me.hp < me.def.hp * 0.9 ? world.arena.drops.filter((d) => d.kind === 'heal') : [];
      case 'mate':
        return alone ? mates.filter((m) => apart(m, me) > PLANS.stayWithin) : [];
      case 'fight':
        return [];
    }
  }

  private isGood(choice: Choice, at: Vec2, { me, threats, world }: Trouble): boolean {
    const way = apart(at, me);
    // Not past an enemy, and not where one would find it at once.
    const safe = (u: Unit) => apart(u, at) > Math.max(way, REVEAL_DISTANCE);
    if (choice === 'cover') {
      if (!threats.length) return world.map.rocks.some((r) => apart(r, at) < TILE * 1.5);
      return threats.every((u) => (u.def.basic.kind === 'melee' ? safe(u) : apart(u, at) > REVEAL_DISTANCE + 1) && !inSight(u, at, world));
    }
    if (choice === 'heal') return threats.every(safe) && world.arena.drops.some((d) => d.kind === 'heal' && apart(d, at) < 0.1);
    if (choice !== 'open' && choice !== 'bait') return threats.every(safe);
    return !bushAt(world.map, at) && threats.every((u) => safe(u) && apart(u, at) > Math.min(u.def.basic.range + 2, apart(u, me) + 3));
  }

  /** Breaks a box, hoping for a heal, only if no enemy is near, because attacking stops its healing. */
  private boxFor(choice: Choice, { me, threats, world }: Trouble): Crate | null {
    if (choice !== 'heal' || me.hp >= me.def.hp * 0.9 || threats.some((u) => apart(u, me) <= PLANS.nearby)) return null;
    const near = world.arena.crates.filter((c) => !c.explosive && !c.lucky && apart(c, me) <= AROUND);
    return near.reduce<Crate | null>((best, c) => (best && apart(best, me) <= apart(c, me) ? best : c), null);
  }
}

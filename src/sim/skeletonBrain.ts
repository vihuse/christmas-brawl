// What a skeleton wants: the first thing on the list in `think` that applies. After the death of its
// player it hunts. Like a bot it knows only what its team sees, and returns an Intent.
import { BOXES } from '../data/arena';
import { BOT } from '../data/bots';
import { GUARD } from '../data/helpers';
import type { Crate } from './arena';
import type { BotView } from './bot';
import type { Vec2 } from './collision';
import { meleeHits } from './combat';
import { crateState } from './crates';
import { bushAt, type BushPatch } from './map';
import { damp } from './movement';
import { seededRandom, type Random } from './random';
import { BODY_FIT, direction, Steering } from './steering';
import { canSee } from './targeting';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP } from './world';

/** Close enough to a place to call it reached. */
const ARRIVED = 1.2;
/** It keeps out of circles on the floor by this much, and goes around one on the same side for this many seconds at least. */
const CLEAR_OF = 0.6;
const SKIRT_TIME = 0.6;
/** One that gets nowhere for so many seconds goes sideways for a moment. */
const STUCK = 0.7;
const ASIDE = 0.5;
/** Ways to turn, in degrees, when something is in the way. */
const TURNS = [0, 45, -45, 90, -90, 135, -135];
/** How far ahead it looks for rocks. */
const FEELER = 1.2;
/** Its player runs if they are faster than this. Measured over a moment, at this rate. */
const RUNS = 1.2;
const NOTICE_RATE = 8;
/** Where each has its place behind a player who runs, in degrees from the way they run. */
const PLACES = [140, -140, 180];
/** Room between middles: bodies, and a bit. */
const ROOM = 1.2;
/** A walk that takes longer than this is over. */
const LONGEST_WALK = 2.5;
/** Further from its player than this, it does not mind a barrel that smoulders. */
const LEFT_BEHIND = 6;

const between = ([from, to]: readonly number[], random: Random) => from + random() * (to - from);
const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** A circle to keep out of. Barrels have negative ids. */
interface Danger extends Vec2 {
  id: number;
  radius: number;
}

function turned(v: Vec2, degrees: number): Vec2 {
  const a = (degrees * Math.PI) / 180;
  return { x: v.x * Math.cos(a) - v.z * Math.sin(a), z: v.x * Math.sin(a) + v.z * Math.cos(a) };
}

export class SkeletonBrain {
  private readonly steering = new Steering();
  private clock = 0;
  private target: Unit | null = null;
  private seenFor = 0;
  /** Hunting: where it last saw someone, or a bush to pass. */
  private goal: Vec2 | null = null;
  private readonly passed = new Map<BushPatch, number>();
  /** Close enough to its target. It only ends a little further away, or it would tremble. */
  private close = false;
  /** Where its player was, and how they move. */
  private masterAt: Vec2 | null = null;
  private pull: Vec2 = { x: 0, z: 0 };
  /** Share of its speed, in this step. */
  private pace = 1;
  /** Where it is going, if that is a place near its player. */
  private spot: Vec2 | null = null;
  /** Wandering: how long this walk or this stop still takes, and where it looks. */
  private walkLeft = 0;
  private stopLeft = 0;
  private gaze: Vec2 | null = null;
  private readonly random: Random;
  private inDanger = 0;
  private skirt = { area: 0, side: 0, until: 0 };
  private lastAt: Vec2 = { x: 0, z: 0 };
  private stuckFor = 0;
  private aside = { side: 1, until: 0 };

  constructor(readonly unitId: number, seed = 1) {
    this.random = seededRandom(seed * 1000 + unitId);
    // Those that stand in each other's way go to different sides.
    this.aside.side = unitId % 2 ? 1 : -1;
  }

  /** Call once per step of the world. */
  think(world: BotView): Intent {
    this.clock += STEP;
    const me = world.units.find((u) => u.id === this.unitId);
    if (!me?.alive) {
      this.target = this.goal = this.spot = this.masterAt = null;
      return IDLE;
    }
    const master = world.units.find((u) => u.id === me.owner && u.alive) ?? null;
    this.look(me, master, world);
    const runs = this.watch(master);
    const box = master && !this.target ? this.begunBox(me, master, world) : null;
    const wandering = !this.target && master && !box && !master.bush && !runs;
    if (!wandering) this.spot = this.gaze = null;
    this.pace = 1;

    let way: Vec2 | null;
    const aside = master && runs ? this.makeWay(me, master, world) : null;
    if (aside) way = aside;
    else if (this.target) way = this.chase(me, this.target, world);
    else if (!master) way = this.hunt(me, world);
    else if (box) way = this.goToBox(me, box, world);
    else if (master.bush) way = this.hide(me, master.bush, world);
    else if (runs) way = this.follow(me, master, world);
    else way = this.wander(me, master, world);

    const heading = this.steering.move(me, this.stayOutOfCircles(me, this.getLoose(me, way), master, world), world);
    const move = { x: heading.x * this.pace, z: heading.z * this.pace };
    const hit = this.inReach(me, world) ?? (box && this.reaches(me, box, world) ? box : null);
    if (hit) return { ...IDLE, move, attack: true, aim: direction(me, hit) };
    return { ...IDLE, move, aim: this.target ? direction(me, this.target) : this.gaze };
  }

  /** Follows how its player moves. @returns whether they run */
  private watch(master: Unit | null): boolean {
    const { masterAt, pull } = this;
    this.masterAt = master && { x: master.x, z: master.z };
    if (!master || !masterAt) {
      pull.x = pull.z = 0;
      return false;
    }
    const share = damp(NOTICE_RATE, STEP);
    pull.x += ((master.x - masterAt.x) / STEP - pull.x) * share;
    pull.z += ((master.z - masterAt.z) / STEP - pull.z) * share;
    return Math.hypot(pull.x, pull.z) > RUNS;
  }

  /** Players come before skeletons. Of several near its player it takes the weakest, and without its player the nearest. */
  private look(me: Unit, master: Unit | null, world: BotView): void {
    const before = this.target;
    let best: Unit | null = null;
    let least = Infinity;
    for (const u of world.units) {
      if (u.team === me.team || !u.alive || u.status.has('spawnShield') || !canSee(me.team, u, world.units)) continue;
      // It lets go a little further away than it begins, or it would run to and fro at the edge.
      if (master && apart(u, master) > GUARD.distance - (u === before ? 0 : 1)) continue;
      const cost = (master ? u.hp : apart(u, me)) * (u === before ? 0.75 : 1) + (u.kind.player ? 0 : 1000);
      if (cost >= least) continue;
      least = cost;
      best = u;
    }
    if (best) {
      this.goal = null;
    } else if (before?.alive && !master) {
      this.goal = { x: before.x, z: before.z };
    }
    this.seenFor = best && best === before ? this.seenFor + STEP : 0;
    if (best !== before) this.close = false;
    this.target = best;
  }

  /** Whoever it can hit right now, its target first. Nothing gets through a spawn shield. */
  private inReach(me: Unit, world: BotView): Unit | null {
    const { basic } = me.def;
    if (basic.kind !== 'melee') return null;
    const canHit = (u: Unit) => meleeHits(me, direction(me, u), u.body, basic, world.solids);
    if (this.target && this.seenFor >= BOT.reaction && canHit(this.target)) return this.target;
    return world.units.find((u) => u !== this.target && u.team !== me.team && u.alive && !u.status.has('spawnShield') && canSee(me.team, u, world.units) && canHit(u)) ?? null;
  }

  private chase(me: Unit, target: Unit, world: BotView): Vec2 | null {
    const gap = apart(me, target) - me.def.radius - target.def.radius;
    this.close = gap < (this.close ? 0.7 : 0.3) && world.paths.clear(me, target, 0.1);
    return this.close ? null : this.steering.towards(me, target, world);
  }

  /** The box that its player began, if it is near both. Never a barrel. */
  private begunBox(me: Unit, master: Unit, world: BotView): Crate | null {
    if (!me.kind.helpsWithBoxes || master.box === null) return null;
    const box = world.arena.crates.find((c) => c.id === master.box);
    return box && apart(box, me) < GUARD.boxWithin && apart(box, master) < GUARD.distance ? box : null;
  }

  private reaches(me: Unit, box: Crate, world: BotView): boolean {
    const { basic } = me.def;
    return basic.kind === 'melee' && meleeHits(me, direction(me, box), { x: box.x, z: box.z, r: box.hx }, basic, world.solids.filter((s) => s !== box));
  }

  private goToBox(me: Unit, box: Crate, world: BotView): Vec2 | null {
    this.spot = box;
    return apart(me, box) < box.hx + me.def.basic.range - 0.3 && this.reaches(me, box, world) ? null : this.steering.towards(me, box, world);
  }

  /** Into the bush of its player, and still there. */
  private hide(me: Unit, bush: BushPatch, world: BotView): Vec2 | null {
    if (me.bush === bush) return null;
    // To the free tile of the bush that is nearest to it, so that they do not all want the same one.
    const taken = (t: Vec2) => world.units.some((u) => u !== me && u.alive && apart(u, t) < 1);
    const tiles = bush.tiles.filter((t) => !taken(t));
    const spot = (tiles.length ? tiles : bush.tiles).reduce((a, b) => (apart(b, me) < apart(a, me) ? b : a));
    return this.steering.towards(me, spot, world);
  }

  /** Out of the way of a player who runs at it, whatever it was doing. Null: it is not in the way, or there is no room. */
  private makeWay(me: Unit, master: Unit, world: BotView): Vec2 | null {
    const ahead = direction({ x: 0, z: 0 }, this.pull);
    const from = { x: me.x - master.x, z: me.z - master.z };
    const before = from.x * ahead.x + from.z * ahead.z;
    const beside = from.x * ahead.z - from.z * ahead.x;
    if (before <= 0 || before > GUARD.makeWay || Math.abs(beside) >= ROOM) return null;
    const side = beside < 0 ? -1 : 1;
    const isFree = (d: Vec2) => world.paths.clear(me, { x: me.x + d.x * ROOM, z: me.z + d.z * ROOM }, me.def.radius * BODY_FIT);
    return [side, -side].map((s) => ({ x: ahead.z * s, z: -ahead.x * s })).find(isFree) ?? null;
  }

  /** Behind a player who runs, each at its own place, so that they are spread out. */
  private follow(me: Unit, master: Unit, world: BotView): Vec2 | null {
    const { pull } = this;
    const ahead = direction({ x: 0, z: 0 }, pull);
    const place = turned(ahead, PLACES[this.rank(me, world) % PLACES.length]);
    const spot = { x: master.x + place.x * GUARD.behind, z: master.z + place.z * GUARD.behind };
    if (!world.paths.clear(master, spot, me.def.radius) || !world.paths.clear(me, spot, me.def.radius * BODY_FIT)) {
      return apart(me, master) < GUARD.behind ? null : this.steering.towards(me, master, world);
    }
    // As fast as its player, and a bit more to where it should be. So it does not stop and go.
    const x = pull.x + (spot.x - me.x) * 2;
    const z = pull.z + (spot.z - me.z) * 2;
    const speed = Math.hypot(x, z);
    this.pace = Math.min(1, speed / me.def.speed);
    return this.pace < 0.15 ? null : { x: x / speed, z: z / speed };
  }

  /** Which one of its player's living helpers it is. */
  private rank(me: Unit, world: BotView): number {
    let rank = 0;
    for (const u of world.units) if (u.owner === me.owner && u.alive && u.id < me.id) rank++;
    return rank;
  }

  /** Around a player who stands still: a few steps, a stop, a look around. */
  private wander(me: Unit, master: Unit, world: BotView): Vec2 | null {
    const far = apart(me, master) > GUARD.wander + 0.4;
    // They walk through each other, but it does not stay there.
    const inside = apart(me, master) < ROOM - 0.3;
    if (this.spot && apart(this.spot, master) > GUARD.wander + 0.1) this.spot = null;
    if (!this.spot) {
      this.gaze ??= this.anywhere();
      this.stopLeft -= STEP;
      if (!far && this.stopLeft > 0 && !inside) {
        // Once per stop it looks somewhere else.
        if (this.stopLeft < 0.5 && this.stopLeft + STEP >= 0.5) this.gaze = this.anywhere();
        return null;
      }
      this.spot = far || inside || this.mayWalk(me, world) ? this.newSpot(me, master, far, world) : null;
      if (!this.spot) return null;
      this.walkLeft = LONGEST_WALK;
    }
    if (!far) this.pace = GUARD.pace;
    if (apart(this.spot, me) < 0.25 || (!far && (this.walkLeft -= STEP) <= 0)) {
      this.spot = null;
      this.gaze = this.anywhere();
      this.stopLeft = between(GUARD.stop, this.random);
      return null;
    }
    return this.steering.towards(me, this.spot, world);
  }

  private anywhere(): Vec2 {
    return turned({ x: 0, z: 1 }, this.random() * 360);
  }

  /** Never all of them at once. Each asks in a step of its own, so that two cannot begin together. */
  private mayWalk(me: Unit, world: BotView): boolean {
    if (Math.round(this.clock / STEP) % 4 !== me.id % 4) return false;
    const others = world.units.filter((u) => u !== me && u.owner === me.owner && u.alive);
    return !others.length || others.some((u) => u.gait === 0);
  }

  /** A free place around its player: a few steps away, or anywhere there if it is far from them. */
  private newSpot(me: Unit, master: Unit, far: boolean, world: BotView): Vec2 | null {
    const dangers = this.dangers(me, master, world);
    for (let i = 0; i < 8; i++) {
      const a = this.anywhere();
      const r = between([ROOM + 0.1, GUARD.wander], this.random);
      const spot = { x: master.x + a.x * r, z: master.z + a.z * r };
      const steps = apart(spot, me);
      if (!far && (steps < GUARD.walk[0] || steps > GUARD.walk[1] || (apart(me, master) >= ROOM - 0.3 && this.crosses(me, spot, master)))) continue;
      if (!world.paths.clear(master, spot, me.def.radius) || (!far && !world.paths.clear(me, spot, me.def.radius))) continue;
      if (world.units.some((u) => u !== me && u !== master && u.alive && apart(u, spot) < ROOM)) continue;
      if (dangers.some((d) => apart(d, spot) < d.radius + 2 * CLEAR_OF)) continue;
      return spot;
    }
    return far ? { x: master.x, z: master.z } : null;
  }

  /** Whether the straight way to a place bumps into someone. */
  private crosses(me: Unit, spot: Vec2, who: Vec2): boolean {
    const d = direction(me, spot);
    const along = Math.max(0, Math.min(apart(me, spot), (who.x - me.x) * d.x + (who.z - me.z) * d.z));
    return Math.hypot(me.x + d.x * along - who.x, me.z + d.z * along - who.z) < ROOM - 0.2 && along > 0;
  }

  /** Nobody to follow and nobody in sight: where it last saw someone, then from bush to bush. */
  private hunt(me: Unit, world: BotView): Vec2 {
    if (me.bush) this.passed.set(me.bush, this.clock);
    if (this.goal && apart(this.goal, me) < ARRIVED) {
      const bush = bushAt(world.map, this.goal);
      if (bush) this.passed.set(bush, this.clock);
      this.goal = null;
    }
    if (!this.goal) {
      let least = Infinity;
      this.goal = { x: 0, z: 0 };
      for (const bush of world.map.bushes) {
        const tile = bush.tiles.reduce((a, b) => (apart(b, me) < apart(a, me) ? b : a));
        const cost = apart(tile, me) + 100 * (this.passed.get(bush) ?? 0);
        if (cost >= least) continue;
        least = cost;
        this.goal = tile;
      }
    }
    return this.steering.towards(me, this.goal, world);
  }

  /** Two that want to pass each other between rocks would push for ever. */
  private getLoose(me: Unit, way: Vec2 | null): Vec2 | null {
    if (!way || !me.status.canAct || apart(me, this.lastAt) > 0.4) {
      this.lastAt = { x: me.x, z: me.z };
      this.stuckFor = 0;
    } else if ((this.stuckFor += STEP) > STUCK) {
      this.stuckFor = 0;
      this.aside = { side: -this.aside.side, until: this.clock + ASIDE };
    }
    return way && this.clock < this.aside.until ? turned(way, 100 * this.aside.side) : way;
  }

  /** The circles to keep out of: those on the floor, and that of a barrel which is about to go off. One that only smoulders does not stop a fight. */
  private dangers(me: Unit, master: Unit | null, world: BotView): Danger[] {
    const all: Danger[] = world.arena.areas.filter((a) => a.field?.team !== me.team);
    const calm = !this.target && master !== null && apart(me, master) < LEFT_BEHIND;
    for (const c of world.arena.crates) {
      if (c.explosive && (c.lit || (calm && crateState(c) === 'breaking'))) all.push({ id: -c.id, x: c.x, z: c.z, radius: BOXES.explosion.radius });
    }
    return all;
  }

  private stayOutOfCircles(me: Unit, way: Vec2 | null, master: Unit | null, world: BotView): Vec2 | null {
    const areas = this.dangers(me, master, world);
    const isFree = (d: Vec2) => world.paths.clear(me, { x: me.x + d.x * FEELER, z: me.z + d.z * FEELER }, me.def.radius * BODY_FIT);
    const inside = areas.find((a) => apart(a, me) < a.radius + CLEAR_OF);
    this.inDanger = inside ? this.inDanger + STEP : 0;
    if (inside) {
      if (inside.id > 0 && this.inDanger < BOT.reaction) return way;
      this.pace = 1;
      const out = direction(inside, me);
      return TURNS.map((t) => turned(out, t)).find(isFree) ?? out;
    }
    if (!way) return null;
    const ahead = { x: me.x + way.x * CLEAR_OF, z: me.z + way.z * CLEAR_OF };
    const met = areas.find((a) => apart(a, ahead) < a.radius + CLEAR_OF);
    const before = this.clock < this.skirt.until ? areas.find((a) => a.id === this.skirt.area) : undefined;
    const circle = met ?? before;
    if (!circle) return way;
    // Its player or its box is in there: it waits outside.
    if (circle.id < 0 && master && apart(this.spot ?? master, circle) < circle.radius + CLEAR_OF) return null;
    const out = direction(circle, me);
    const side = before === circle ? this.skirt.side : out.x * way.z - out.z * way.x < 0 ? -80 : 80;
    if (met) this.skirt = { area: circle.id, side, until: this.clock + SKIRT_TIME };
    return [side, -side].map((a) => turned(out, a)).find(isFree) ?? null;
  }
}

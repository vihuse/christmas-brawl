// What a skeleton wants. While its player lives it attacks enemies near them and otherwise stays
// with them; after their death it hunts. Like a bot it knows only what its team sees, and returns an Intent.
import { BOT } from '../data/bots';
import { GUARD } from '../data/helpers';
import type { BotView } from './bot';
import type { Vec2 } from './collision';
import { meleeHits } from './combat';
import { bushAt, type BushPatch } from './map';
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

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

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
  /** Close enough to its target, and to its player. Both only end a little further away, or it would tremble. */
  private close = false;
  private home = false;
  private inDanger = 0;
  private skirt = { area: 0, side: 0, until: 0 };
  private lastAt: Vec2 = { x: 0, z: 0 };
  private stuckFor = 0;
  private aside = { side: 1, until: 0 };

  constructor(readonly unitId: number) {
    // Those that stand in each other's way go to different sides.
    this.aside.side = unitId % 2 ? 1 : -1;
  }

  /** Call once per step of the world. */
  think(world: BotView): Intent {
    this.clock += STEP;
    const me = world.units.find((u) => u.id === this.unitId);
    if (!me?.alive) {
      this.target = this.goal = null;
      return IDLE;
    }
    const master = world.units.find((u) => u.id === me.owner && u.alive) ?? null;
    this.look(me, master, world);
    const way = this.target ? this.chase(me, this.target, world) : master ? this.follow(me, master, world) : this.hunt(me, world);
    const move = this.steering.move(me, this.stayOutOfCircles(me, this.getLoose(me, way), world), world);
    const hit = this.inReach(me, world);
    if (hit) return { ...IDLE, move, attack: true, aim: direction(me, hit) };
    return { ...IDLE, move, aim: this.target ? direction(me, this.target) : null };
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
    this.home = false;
    return this.close ? null : this.steering.towards(me, target, world);
  }

  /** Stays near its player, and in the same bush. */
  private follow(me: Unit, master: Unit, world: BotView): Vec2 | null {
    const distance = apart(me, master);
    const { bush } = master;
    if (bush && me.bush !== bush) {
      // To the free tile of the bush that is nearest to it, so that they do not all want the same one.
      const taken = (t: Vec2) => world.units.some((u) => u !== me && u.alive && apart(u, t) < 1);
      const tiles = bush.tiles.filter((t) => !taken(t));
      const spot = (tiles.length ? tiles : bush.tiles).reduce((a, b) => (apart(b, me) < apart(a, me) ? b : a));
      this.home = false;
      return this.steering.towards(me, spot, world);
    }
    this.home = distance < (this.home ? GUARD.leaveAt : GUARD.stopAt) || (bush !== undefined && me.bush === bush);
    return this.home ? null : this.steering.towards(me, master, world);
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

  private stayOutOfCircles(me: Unit, way: Vec2 | null, world: BotView): Vec2 | null {
    const areas = world.arena.areas.filter((a) => a.field?.team !== me.team);
    const isFree = (d: Vec2) => world.paths.clear(me, { x: me.x + d.x * FEELER, z: me.z + d.z * FEELER }, me.def.radius * BODY_FIT);
    const inside = areas.find((a) => apart(a, me) < a.radius + CLEAR_OF);
    this.inDanger = inside ? this.inDanger + STEP : 0;
    if (inside) {
      if (this.inDanger < BOT.reaction) return way;
      const out = direction(inside, me);
      return TURNS.map((t) => turned(out, t)).find(isFree) ?? out;
    }
    if (!way) return null;
    const ahead = { x: me.x + way.x * CLEAR_OF, z: me.z + way.z * CLEAR_OF };
    const met = areas.find((a) => apart(a, ahead) < a.radius + CLEAR_OF);
    const before = this.clock < this.skirt.until ? areas.find((a) => a.id === this.skirt.area) : undefined;
    const circle = met ?? before;
    if (!circle) return way;
    const out = direction(circle, me);
    const side = before === circle ? this.skirt.side : out.x * way.z - out.z * way.x < 0 ? -80 : 80;
    if (met) this.skirt = { area: circle.id, side, until: this.clock + SKIRT_TIME };
    return [side, -side].map((a) => turned(out, a)).find(isFree) ?? null;
  }
}

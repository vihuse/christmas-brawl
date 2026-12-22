// A computer player. It sees what a person in its place would see and returns an
// Intent, like the touch controls do. It has no other way to act on the World.
import { BOXES, type DropKind } from '../data/arena';
import { AMBUSH, BOT, CAUTIOUS, CHARACTERS, ESCAPE, FLANK, HEALING, HELPERS, HOLD, HUNT, KITE, NATURE, OLD_CHARACTERS, PLANS, TEAM, TRAPS, type Character, type Choice } from '../data/bots';
import { aimReach } from '../data/types';
import type { Area, Crate } from './arena';
import { canHit, Escape, inSight } from './botEscape';
import { Planner, type Plan } from './botPlan';
import { segmentHitsBox, type Vec2 } from './collision';
import { meleeHits } from './combat';
import { crateState } from './crates';
import { bushAt, type BushPatch } from './map';
import { SHOT_CORE } from './projectiles';
import { seededRandom, type Random } from './random';
import { BODY_FIT, direction, Steering } from './steering';
import { canSee, seesTrap } from './targeting';
import { collide, IDLE, type Intent, type Unit } from './unit';
import { STEP, type World } from './world';

/** What a bot needs to know: a World, or the copy of one that an online client keeps. */
export type BotView = Pick<World, 'map' | 'arena' | 'units' | 'solids' | 'paths' | 'traps'>;

/** Close enough to a place to call it reached. */
const ARRIVED = 1.2;
/** How far ahead it looks for rocks when it runs sideways or backwards. */
const FEELER = 1.5;
/** On a way past cover it cuts corners between points this close, and no further, or it would leave the cover. */
const ROUNDING = 3.5;
/** Ways to turn, in degrees, when a rock is in the way. */
const TURNS = [0, 45, -45, 90, -90, 135, -135];

/** It leaves a circle on the floor until it is this far out of it. */
const CLEAR_OF = 0.6;
/** Seconds that it goes on around one, after it would have walked into it. */
const SKIRT_TIME = 0.5;

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const nearestTo = <T extends Vec2>(p: Vec2, list: readonly T[]): T | null =>
  list.reduce<T | null>((best, at) => (best && apart(best, p) <= apart(at, p) ? best : at), null);

function pickCharacter(random: Random): Character {
  const all = Object.entries(PLANS.on ? CHARACTERS : OLD_CHARACTERS) as [Character, number][];
  let left = random() * all.reduce((sum, [, n]) => sum + n, 0);
  return all.find(([, n]) => (left -= n) < 0)?.[0] ?? 'aggressive';
}

const between = ([min, max]: readonly [number, number], random: Random) => min + (max - min) * random();

function turned(v: Vec2, degrees: number): Vec2 {
  const a = (degrees * Math.PI) / 180;
  return { x: v.x * Math.cos(a) - v.z * Math.sin(a), z: v.x * Math.sin(a) + v.z * Math.cos(a) };
}

/** Whether the way to one place is also the way to another: 1 the same, 0 sideways, -1 the opposite. */
function towards(from: Vec2, a: Vec2, b: Vec2): number {
  const [to, other] = [direction(from, a), direction(from, b)];
  return to.x * other.x + to.z * other.z;
}

/** The enemy it is fighting, as far as it has seen. */
interface Target {
  unit: Unit;
  /** Where it was last seen, and how fast it was going. */
  at: Vec2;
  velocity: Vec2;
  seenFor: number;
}

/** Whether a drop would do anything for it. */
function isUseful(kind: DropKind, me: Unit): boolean {
  if (kind === 'heal') return me.hp < me.def.hp * 0.9;
  return kind !== 'special' || me.superCharge < 1;
}

export class Bot {
  private readonly random: Random;
  private target: Target | null = null;
  /** Where it walks while no enemy is in sight. */
  private goal: Vec2 | null = null;
  /** The goal is where an enemy disappeared. Boxes wait until it has looked there, or it would turn back and forth for ever. */
  private chasing = false;
  /** Whether it attacks into the bush it goes to before it goes in. */
  private probe = false;
  /** When it last looked into each bush, in seconds of its own clock. */
  private readonly checked = new Map<BushPatch, number>();
  private clock = 0;
  private lastHp = 0;
  private hurtLeft = 0;
  private attackWait = 0;
  private readonly steering = new Steering();
  /** For circles on the floor, which come on top of what it does. One for both would turn to and fro between the two. */
  private readonly toCircle = new Steering();
  /** The traps of enemies that it has seen, as circles to stay out of. Null: it did not notice that one. */
  private readonly foundTraps = new Map<number, Area | null>();
  /** When `toCircle` was last used, by its own clock. */
  private circledAt = -Infinity;
  /** The circle it goes around, on which side, and until when at least. */
  private skirt = { area: 0, side: 0, until: 0 };
  /** A melee unit that is close enough stays around the enemy until that one gets away again. */
  private close = false;
  private strafe = 1;
  private strafeLeft = 0;
  /** How long it still steps back, because there is no way around the enemy. */
  private backFor = 0;
  /** How far it turned away from a wall while it runs, in degrees, and until when it stays with that. */
  private turn = 0;
  private turnUntil = 0;
  /** How far it turned away from a rock, in degrees. Kept until the next change of direction. */
  private dodge = 0;
  /** How long it has stood in a circle on the floor. */
  private inDanger = 0;
  /** A cautious one that is hurt: seconds it still runs, or null while it is well. */
  private retreat: number | null = null;
  /** An ambusher: the bush it waits in, and for how much longer. */
  private hideout: Vec2 | null = null;
  private waitLeft = 0;
  private stopLeft = 0;
  /** Where it was when it last got somewhere, how long ago that is, and until when it steps back. */
  private lastAt: Vec2 = { x: 0, z: 0 };
  private stuckFor = 0;
  private backUntil = 0;
  /** A shooter against warriors: how far away it stands and backs off, as shares of its range, and whether it does so now. */
  private readonly standAt: number;
  private readonly backAt: number;
  private kites = false;
  private kiteLeft = 0;
  /** Where it backs off to, and for how long before it looks again. */
  private refuge: Vec2 | null = null;
  private refugeLeft = 0;
  /** When it last backed off, by its own clock. */
  private fledAt = -Infinity;
  private corneredFor = 0;
  /** It keeps away from enemies in sight until a mate is back. */
  private holds = false;
  /** Whom it backs off from, and how far away that one was in the last step. */
  private chaser = { id: -1, gap: 0 };
  /** Seconds since its last attack, while it sees an enemy. */
  private quietFor = 0;
  /** Whether it saves its next stun for someone who gets close. */
  private savesStun = false;
  private readonly lowHp: number;
  private readonly planner: Planner | null;
  private readonly escape: Escape;
  /** A melee bot's way past cover to a shooter. Empty: straight on. */
  private flankWay: { points: Vec2[]; to: Vec2; left: number } | null = null;
  /** A loyal one: whether it walks to its mate, and how long that one has stood still. */
  private following = false;
  private mateAt: Vec2 = { x: 0, z: 0 };
  private mateStill = 0;

  constructor(readonly unitId: number, seed: number, readonly character = pickCharacter(seededRandom(seed + 1))) {
    this.random = seededRandom(seed);
    const nature = seededRandom(seed + 4);
    const own = (range: readonly [number, number]) => (PLANS.on ? between(range, nature) : 1);
    this.standAt = between(KITE.stand, nature);
    this.backAt = between(KITE.backAt, nature);
    this.lowHp = (character === 'cautious' ? CAUTIOUS.lowHp : BOT.lowHp) * own(NATURE.lowHp);
    this.planner = PLANS.on ? new Planner(this.character, this.lowHp, own(NATURE.patience), seededRandom(seed + 2)) : null;
    this.savesStun = PLANS.on && nature() < KITE.saveStun;
    this.escape = new Escape(this.character, own(NATURE.brave), this.lowHp, seededRandom(seed + 3));
  }

  /** What it wants right now. */
  get plan(): Plan {
    return this.planner?.plan ?? 'fight';
  }

  /** What it does about being hurt or outnumbered, or null if it is not. */
  get choice(): Choice | null {
    return this.escape.choice;
  }

  /** Call once per step of the world. */
  think(world: BotView): Intent {
    const me = world.units.find((u) => u.id === this.unitId);
    if (!me?.alive) {
      this.planner?.reset();
      this.escape.reset();
      return IDLE;
    }
    this.hurtLeft = me.hp < this.lastHp ? BOT.hurtTime : Math.max(0, this.hurtLeft - STEP);
    this.lastHp = me.hp;
    this.attackWait -= STEP;
    this.clock += STEP;
    this.updateRetreat(me);
    const helped = this.plan === 'help' && this.planner!.mate?.alive ? this.planner!.mate : null;
    const enemy = this.look(me, helped ?? me, world);
    const plan = this.planner?.step(me, enemy?.unit.kind.player ? enemy.unit : null, world.units);
    const intent = plan === 'retreat' || plan === 'hide' || plan === 'hold' ? this.leave(me, enemy, plan, world) : this.engage(me, enemy, helped, world);
    if (me.casting) return intent;
    if (this.needsHelpers(me, world)) return { ...intent, attack: false, skill: true };
    const trap = this.setsTrap(me, plan === 'retreat' || plan === 'hide' || plan === 'hold', world);
    if (trap) return { ...intent, attack: false, skill: true, ...trap };
    const circle = this.healingCircle(me, world);
    if (circle) return { ...intent, attack: false, skill: true, ...circle };
    const heals = this.goHeal(me, intent, world);
    return this.stayOutOfCircles(me, heals ?? this.giveWay(me, intent, world), heals !== null, world);
  }

  /** Brings a skeleton whenever it can, unless that would only replace one. */
  private needsHelpers(me: Unit, world: BotView): boolean {
    const effect = me.def.skill?.effect;
    if (effect?.kind !== 'summon' || !me.skillReady || me.status.has('spawnShield')) return false;
    return world.units.filter((u) => u.owner === me.id && u.alive).length < effect.most;
  }

  /** Leaves a trap while an enemy is near: between them, or behind it while it runs. */
  private setsTrap(me: Unit, runs: boolean, world: BotView): Pick<Intent, 'aim' | 'reach'> | null {
    const { skill } = me.def;
    if (skill?.effect.kind !== 'trap' || skill.aim.kind !== 'circle' || !me.skillReady || me.status.has('spawnShield')) return null;
    const enemy = nearestTo(me, world.units.filter((u) => u.alive && u.team !== me.team && u.kind.player && canSee(me.team, u, world.units)));
    if (!enemy || apart(enemy, me) > TRAPS.within) return null;
    const far = runs ? 0 : Math.min(skill.aim.castRange, apart(enemy, me) * TRAPS.ahead);
    const way = direction(me, enemy);
    const at = { x: me.x + way.x * far, z: me.z + way.z * far };
    if (world.traps.some((t) => t.team === me.team && apart(t, at) < TRAPS.apart)) return null;
    return { aim: far > 0 ? way : null, reach: far / skill.aim.castRange };
  }

  /** The circles on the floor, and the traps of enemies that it sees being put, if it noticed. */
  private dangers(me: Unit, { arena, traps, units }: BotView): readonly Area[] {
    let found: Area[] | null = null;
    for (const t of traps) {
      if (t.team === me.team || !seesTrap(me.team, t, units)) continue;
      let area = this.foundTraps.get(t.id);
      if (area === undefined) {
        const { team, x, z, radius } = t;
        // Ids below 0 are never those of circles.
        area = this.random() < TRAPS.notices ? { id: -t.id, kind: 'heal', x, z, radius, left: Infinity, damage: 0, breaksCover: false, field: { team, heal: 0, damage: 1 } } : null;
        this.foundTraps.set(t.id, area);
      }
      if (area) (found ??= [...arena.areas]).push(area);
    }
    return found ?? arena.areas;
  }

  /** Where its own circle that heals is worth it: on a team mate or itself, moved a little towards the enemy, so that it hurts them too. */
  private healingCircle(me: Unit, world: BotView): Pick<Intent, 'aim' | 'reach'> | null {
    const { skill } = me.def;
    if (!skill || skill.effect.kind !== 'area' || skill.aim.kind !== 'circle' || !me.skillReady || me.status.has('spawnShield')) return null;
    const { castRange, radius } = skill.aim;
    const most = skill.effect.heal * skill.effect.time;
    const friends = world.units.filter((u) => u.alive && u.team === me.team);
    const enemies = world.units.filter((u) => u.alive && u.team !== me.team && canSee(me.team, u, world.units));
    let best: Vec2 | null = null;
    const { from, to, times } = HEALING.tires;
    let worth = HEALING.worth * (1 + (times - 1) * Math.max(0, Math.min(1, (this.clock - from) / (to - from))));
    for (const friend of friends) {
      const enemy = nearestTo(friend, enemies);
      const lean = enemy ? Math.min(radius * 0.6, apart(enemy, friend) / 2) : 0;
      const way = enemy ? direction(friend, enemy) : { x: 0, z: 0 };
      const at = { x: friend.x + way.x * lean, z: friend.z + way.z * lean };
      if (apart(at, me) > castRange || this.setsOff(at, radius, friends, world)) continue;
      const isIn = (u: Unit) => apart(u, at) <= radius * 0.8;
      let sum = enemies.filter(isIn).reduce((n, u) => n + u.kind.counts, 0) * HEALING.enemy;
      for (const u of friends.filter(isIn)) sum += Math.min(1, (u.def.hp - u.hp) / most) + (u.hp < u.def.hp * this.lowHp ? HEALING.low : 0);
      if (sum < worth) continue;
      worth = sum;
      best = at;
    }
    if (!best) return null;
    const distance = apart(best, me);
    return { aim: distance > 0.1 ? direction(me, best) : null, reach: Math.min(1, distance / castRange) };
  }

  /** Whether a circle there would make a barrel explode beside a friend. */
  private setsOff(at: Vec2, radius: number, friends: readonly Unit[], world: BotView): boolean {
    return world.arena.crates.some((c) => c.explosive && crateState(c) === 'breaking' && apart(c, at) < radius + c.hx && friends.some((u) => apart(u, c) <= BOXES.explosion.radius));
  }

  /** Hurt, it goes into a circle that heals its team, and moves around in there while it lasts. It still attacks. */
  private goHeal(me: Unit, intent: Intent, world: BotView): Intent | null {
    // Not into one where a warrior would have it at once.
    if (me.hp >= me.def.hp * HEALING.goBelow || this.clock - this.fledAt < STEP / 2) return null;
    const circle = world.arena.areas.find((a) => {
      const way = apart(a, me) - a.radius;
      return a.field?.team === me.team && way <= HEALING.goWithin && a.left > 0.5 + Math.max(0, way) / me.def.speed;
    });
    if (!circle) return null;
    const move = apart(me, circle) < circle.radius * 0.7 ? this.around(me, circle, circle.radius * 0.4, world) : this.toCircle.towards(me, circle, world);
    return { ...intent, move: this.circleMove(me, move ?? direction(me, circle), world) };
  }

  /** Every direction because of a circle. It starts from the way it is walking, not from what it did at the last circle. */
  private circleMove(me: Unit, wanted: Vec2 | null, world: BotView): Vec2 {
    if (this.clock - this.circledAt > 1.5 * STEP) this.toCircle.takeOver(this.steering);
    this.circledAt = this.clock;
    return this.toCircle.move(me, wanted, world);
  }

  /** Whether a circle is nothing to stay out of: it heals, or it is worth it to follow an enemy into it. */
  private ignores(me: Unit, { field, x, z, radius }: Area): boolean {
    if (!field) return false;
    if (field.team === me.team) return true;
    const { target } = this;
    return me.def.basic.kind === 'melee' && target !== null && me.hp > me.def.hp * HEALING.bravedAbove && Math.hypot(target.at.x - x, target.at.z - z) < radius + me.def.basic.range;
  }

  /** Two that want to pass each other between rocks would push for ever. One that gets nowhere steps back for a moment. */
  private giveWay(me: Unit, intent: Intent, world: BotView): Intent {
    if (!this.planner) return intent;
    const moving = Math.hypot(intent.move.x, intent.move.z) > 0.5 && !me.status.has('stun');
    if (!moving || apart(me, this.lastAt) > 0.5) {
      this.lastAt = { x: me.x, z: me.z };
      this.stuckFor = 0;
    } else if ((this.stuckFor += STEP) > 0.8) {
      this.stuckFor = 0;
      this.backUntil = this.clock + 0.6;
    }
    if (this.clock >= this.backUntil) return intent;
    const other = nearestTo(me, world.units.filter((u) => u !== me && u.alive && collide(me, u) && canSee(me.team, u, world.units)));
    const back = other && this.away(me, other, world);
    return back ? { ...intent, move: this.steering.move(me, back, world) } : intent;
  }

  private engage(me: Unit, enemy: Target | null, helped: Unit | null, world: BotView): Intent {
    this.escape.reset();
    if (this.plan === 'regroup' && (!enemy || apart(enemy.at, me) > PLANS.nearby)) {
      const mate = this.planner!.mate;
      if (mate?.alive) return this.walk(me, mate, world);
    }
    const lurking = helped ? null : this.lurk(me, enemy, world);
    if (lurking) return lurking;
    // One that stays with its mate does not run after an enemy at the other end of the map.
    const tied = enemy && !helped && apart(enemy.at, me) > PLANS.nearby && this.follow(me, world);
    if (tied) return tied;
    if (enemy) return this.fight(me, enemy, world);
    if (helped && apart(helped, me) > PLANS.stayAt) return this.walk(me, helped, world);
    return this.follow(me, world) ?? this.search(me, world);
  }

  private walk(me: Unit, to: Vec2, world: BotView): Intent {
    return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, to, world), world) };
  }

  /** In trouble: does what `Escape` picks, always on the move. Still shoots at whoever is close behind. */
  private leave(me: Unit, enemy: Target | null, plan: Plan, world: BotView): Intent {
    this.hideout = null;
    // It does not run from skeletons, only from one that has reached it.
    const threats = world.units.filter((u) => u.team !== me.team && u.alive && (u.kind.player || apart(u, me) <= HELPERS.near) && canSee(me.team, u, world.units));
    const holding = plan === 'hold' && enemy ? this.hold(me, enemy, threats, world) : null;
    if (holding) return holding;
    const mates = this.planner!.mates.filter((m) => m.alive);
    const stop = this.escape.step({ me, threats, alone: plan !== 'retreat', mates, world, time: this.clock });
    const { spot, box, choice } = this.escape;
    if (choice === 'fight') {
      this.planner!.stand();
      return this.engage(me, enemy, null, world);
    }
    if (choice === 'bait' && enemy && me.def.basic.kind !== 'melee') return this.fight(me, enemy, world);
    if (box) return this.breakBox(me, box, world);
    const nearest = nearestTo(me, threats);
    let move = spot ? this.steering.towards(me, spot, world) : nearest && (this.away(me, nearest, world) ?? this.around(me, nearest, PLANS.nearby, world));
    if (stop) move = null;
    else if (move && threats.some((u) => u.def.basic.kind !== 'melee' && canHit(u, me, world))) move = this.weave(me, move, world);
    const unseen = me.bush !== undefined && me.revealed <= 0;
    if (enemy && apart(enemy.at, me) <= (unseen ? PLANS.shootFromHiding : PLANS.shootBack)) return this.fight(me, enemy, world, move ?? undefined);
    return { ...IDLE, move: this.steering.move(me, move, world) };
  }

  /** Keeps out of reach until a mate is back, and shoots at whoever is in range. Null: nobody is near. With no way out it fights. */
  private hold(me: Unit, enemy: Target, threats: readonly Unit[], world: BotView): Intent | null {
    const foe = nearestTo(me, threats);
    const away = HOLD.away[this.planner!.size];
    this.holds = foe !== null && apart(foe, me) <= away + HOLD.notice * (this.holds ? 1.5 : 1);
    if (!foe || !this.holds) return null;
    this.escape.reset();
    this.refugeLeft -= STEP;
    this.corneredFor -= STEP;
    const closing = this.closing(me, foe);
    const back = this.corneredFor > 0 ? null : this.backOff(me, foe, threats, closing, away, world);
    if (back === null) return this.fight(me, enemy, world);
    return this.fight(me, enemy, world, back ?? this.around(me, foe, away + 1, world) ?? this.away(me, foe, world));
  }

  /** Runs in a zigzag, which is harder to hit. */
  private weave(me: Unit, dir: Vec2, world: BotView): Vec2 {
    this.changeSides();
    const side = turned(dir, ESCAPE.weave * this.strafe);
    return this.isFree(me, side, world) ? side : dir;
  }

  /** A loyal one stays near its mate. Null: near enough, or there is none to follow. */
  private follow(me: Unit, world: BotView): Intent | null {
    if (this.character !== 'loyal' || !this.planner) return null;
    const mate = nearestTo(me, this.planner.mates.filter((m) => m.alive));
    if (!mate) return null;
    this.mateStill = apart(mate, this.mateAt) < 0.5 ? this.mateStill + STEP : 0;
    if (!this.mateStill) this.mateAt = { x: mate.x, z: mate.z };
    const distance = apart(mate, me);
    this.following = distance > (this.following ? PLANS.stayAt : PLANS.stayWithin);
    // One that stands still is not waited for: it goes ahead.
    if (!this.following || this.mateStill > 1 || me.hp < me.def.hp * this.lowHp) return null;
    return this.walk(me, mate, world);
  }

  /** A way past rocks and bushes to a shooter, if it is not much longer. Null: straight in. */
  private flank(me: Unit, { unit, at }: Target, distance: number, world: BotView): Vec2 | null {
    if (!this.planner || unit.def.basic.kind === 'melee') return null;
    if (distance < FLANK.straightIn) {
      this.flankWay = null;
      return null;
    }
    const way = this.flankWay;
    if (way) way.left -= STEP;
    if (!way || apart(way.to, at) > 5 || (way.left <= 0 && !way.points.length)) {
      const sight = (p: Vec2) => world.solids.every((s) => segmentHitsBox(at, p, s, SHOT_CORE) === null);
      const hidden = (p: Vec2) => bushAt(world.map, p) !== undefined || !sight(p);
      this.flankWay = { points: world.paths.covered(me, at, hidden, FLANK.longer, FLANK.hidden) ?? [], to: { ...at }, left: FLANK.every };
    }
    const { points } = this.flankWay!;
    // Walks to the furthest of the next few tiles that is near and in the clear, which rounds the corners.
    for (let k = Math.min(2, points.length - 1); k >= 0; k--) {
      if (apart(points[k], me) > ROUNDING || !world.paths.clear(me, points[k], me.def.radius * BODY_FIT)) continue;
      points.splice(0, k);
      break;
    }
    if (points.length && apart(points[0], me) < ARRIVED) points.shift();
    return points.length ? this.steering.towards(me, points[0], world) : null;
  }

  private updateRetreat(me: Unit): void {
    if (this.planner || this.character !== 'cautious') return;
    const share = me.hp / me.def.hp;
    if (share >= CAUTIOUS.healedAt) this.retreat = null;
    else if (share < CAUTIOUS.lowHp) this.retreat ??= CAUTIOUS.retreatTime;
  }

  /** Runs out of a circle on the floor, and does not walk into one. @param heals it is on its way to a circle of its team, or in it */
  private stayOutOfCircles(me: Unit, intent: Intent, heals: boolean, world: BotView): Intent {
    // One that heals itself stays for that, also if an enemy's circle is over its own.
    const areas = this.dangers(me, world).filter((a) => !(a.field && heals) && !this.ignores(me, a));
    const inside = areas.find((a) => apart(a, me) < a.radius + CLEAR_OF);
    this.inDanger = inside ? this.inDanger + STEP : 0;
    // In a dead end it goes on, or it would stand in there.
    if (inside) return this.inDanger < BOT.reaction ? intent : { ...intent, move: this.circleMove(me, this.away(me, inside, world) ?? (this.planner ? intent.move : null), world) };
    const ahead = { x: me.x + intent.move.x * CLEAR_OF, z: me.z + intent.move.z * CLEAR_OF };
    const met = areas.find((a) => apart(a, ahead) < a.radius + CLEAR_OF);
    // It goes on around it for a moment, or it would turn to and fro at its edge.
    const before = this.clock < this.skirt.until ? areas.find((a) => a.id === this.skirt.area) : undefined;
    const circle = met ?? before;
    if (!circle) return intent;
    if (!this.planner) return { ...intent, move: { x: 0, z: 0 } };
    // Around it, on the side that it was going to anyway.
    const out = direction(circle, me);
    const wanted = out.x * intent.move.z - out.z * intent.move.x < 0 ? -80 : 80;
    const side = before === circle ? this.skirt.side : wanted;
    if (met) this.skirt = { area: circle.id, side, until: this.clock + SKIRT_TIME };
    const around = [side, -side].map((a) => turned(out, a)).find((d) => this.isFree(me, d, world));
    if (around) return { ...intent, move: this.circleMove(me, around, world) };
    // One that lasts is too long to wait for. With the same steering as around it, or it would shake in a corner, where a way around comes and goes.
    return { ...intent, move: circle.field ? this.circleMove(me, intent.move, world) : { x: 0, z: 0 } };
  }

  /** The direction away from a place, past what is in the way. Null in a dead end. */
  private away(me: Unit, from: Vec2, world: BotView): Vec2 | null {
    const dir = direction(from, me);
    const free = (t: number) => this.isFree(me, turned(dir, t), world);
    // Along a wall it stays with one turn for a moment, or it would shake.
    if (this.planner && this.clock < this.turnUntil && free(this.turn)) return turned(dir, this.turn);
    const turn = TURNS.find(free);
    if (turn === undefined) return null;
    this.turn = turn;
    this.turnUntil = this.clock + 0.5;
    return turned(dir, turn);
  }

  private isFree(me: Unit, d: Vec2, world: BotView): boolean {
    return world.paths.clear(me, { x: me.x + d.x * FEELER, z: me.z + d.z * FEELER }, me.def.radius * BODY_FIT);
  }

  /** An ambusher waits in a bush, unseen, until an enemy is near. Null: it has something else to do. */
  private lurk(me: Unit, enemy: Target | null, world: BotView): Intent | null {
    if (this.character !== 'ambusher' || !world.map.bushes.length) return null;
    const found = me.revealed > 0 || (enemy && apart(enemy.at, me) <= AMBUSH.distance);
    if (found || (enemy && !me.bush) || (this.planner && this.chasing && this.goal && this.isBold(me, world))) {
      this.hideout = null;
      return null;
    }
    if (this.hideout && !world.map.bushes.some((b) => b.tiles.includes(this.hideout!))) this.hideout = null;
    if (!this.hideout) {
      if (!enemy && this.errand(me, world)) return null;
      const { bushes } = world.map;
      const { tiles } = bushes[Math.floor(this.random() * bushes.length)];
      this.hideout = tiles[Math.floor(this.random() * tiles.length)];
      this.waitLeft = between(AMBUSH.wait, this.random);
    }
    if (apart(this.hideout, me) > ARRIVED) {
      return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, this.hideout, world), world) };
    }
    if ((this.waitLeft -= STEP) <= 0) this.hideout = null;
    this.goal = null;
    if (!this.planner || ((this.stopLeft -= STEP) > 0 && !enemy)) return IDLE;
    // Goes to the next tile of the bush, and stops there only while nobody is around.
    this.stopLeft = enemy ? 0 : between(AMBUSH.stop, this.random);
    const here = this.hideout;
    const next = here && bushAt(world.map, here)?.tiles.filter((t) => t !== here && apart(t, here) < 3);
    if (next?.length) this.hideout = next[Math.floor(this.random() * next.length)];
    return IDLE;
  }

  /** Something to fetch while no enemy is in sight: what a box left, or a box. */
  private errand(me: Unit, world: BotView): { drop: Vec2 } | { crate: Crate } | null {
    const near = (p: Vec2) => apart(p, me) <= BOT.boxDistance;
    const share = me.hp / me.def.hp;
    const { drops, crates } = world.arena;
    const heal = share < this.lowHp && nearestTo(me, drops.filter((d) => d.kind === 'heal'));
    const drop = heal || nearestTo(me, drops.filter((d) => near(d) && isUseful(d.kind, me)));
    if (drop) return { drop };
    // Attacking would stop it from healing.
    if (share < this.lowHp) return null;
    const crate = nearestTo(me, crates.filter((c) => !c.explosive && near(c)));
    return crate && { crate };
  }

  /** Whether a shot gets to a crate. */
  private reaches(me: Unit, crate: Crate, range: number, world: BotView): boolean {
    return apart(me, crate) <= range && world.solids.every((s) => s === crate || segmentHitsBox(me, crate, s, SHOT_CORE) === null);
  }

  /** Goes to a box and breaks it. */
  private breakBox(me: Unit, crate: Crate, world: BotView): Intent {
    // A swing reaches the near side of a box, a little closer than its middle.
    if (!this.reaches(me, crate, me.def.basic.range * 0.85, world)) return this.walk(me, crate, world);
    const hit = this.attackCrate(me, crate);
    if (!this.planner) return hit;
    // Comes closer while it shoots, or moves around the box.
    const move = apart(me, crate) > 3.5 ? this.steering.towards(me, crate, world) : this.around(me, crate, 2, world);
    return { ...hit, move: this.steering.move(me, move, world) };
  }

  /** Attacks a box, with the same pauses as in a fight. */
  private attackCrate(me: Unit, crate: Crate): Intent {
    if (this.attackWait > 0) return IDLE;
    this.attackWait = me.def.basic.cooldown + between(BOT.attackGap, this.random);
    return { ...IDLE, attack: true, aim: direction(me, crate) };
  }

  /**
   * Picks the enemy in sight that is nearest to it, or to the mate it helps. Null if there is none. Players
   * come first, but it hits a skeleton that is right in front of it.
   */
  private look(me: Unit, near: Vec2, world: BotView): Target | null {
    let nearest: Unit | null = null;
    let best = Infinity;
    for (const u of world.units) {
      if (u.team === me.team || !u.alive || !canSee(me.team, u, world.units)) continue;
      // Stays with its target unless another one is clearly closer.
      const distance = Math.hypot(u.x - near.x, u.z - near.z) * (u === this.target?.unit ? 0.75 : 1) + (u.kind.player ? 0 : apart(u, me) <= HELPERS.near ? HELPERS.closer : 100);
      if (distance >= best) continue;
      best = distance;
      nearest = u;
    }
    if (!nearest) {
      // Goes to check the place where the enemy disappeared.
      if (this.target?.unit.alive && this.target.unit.kind.player) {
        this.goal = this.target.at;
        this.chasing = true;
        if (this.planner) {
          // Most likely it went into the bush beside that place.
          const tile = nearestTo(this.target.at, world.map.bushes.flatMap((b) => b.tiles));
          if (tile && apart(tile, this.target.at) < 3) this.goal = tile;
          this.probe = this.random() < HUNT.probeSeen;
        }
      }
      this.target = null;
      return null;
    }
    const at = { x: nearest.x, z: nearest.z };
    const old = this.target?.unit === nearest ? this.target : null;
    this.goal = null;
    this.target = {
      unit: nearest,
      at,
      velocity: old ? { x: (at.x - old.at.x) / STEP, z: (at.z - old.at.z) / STEP } : { x: 0, z: 0 },
      seenFor: (old?.seenFor ?? 0) + STEP,
    };
    return this.target;
  }

  /** @param run where it wants to go instead of fighting its way, null to stand */
  private fight(me: Unit, target: Target, world: BotView, run?: Vec2 | null): Intent {
    const { basic, skill } = me.def;
    const { unit: enemy, at } = target;
    const distance = Math.hypot(at.x - me.x, at.z - me.z);
    const canShoot = world.solids.every((s) => segmentHitsBox(me, at, s, SHOT_CORE) === null);
    // The arrow leaves from where it stands then, so it stands still while casting.
    if (me.casting) return IDLE;
    const intent: Intent = { ...IDLE, move: this.steering.move(me, run === undefined ? this.footwork(me, target, distance, canShoot, world) : run, world) };
    // Nothing gets through a spawn shield, and attacking would end its own.
    if (target.seenFor < BOT.reaction || enemy.status.has('spawnShield')) return intent;

    // A special is too good for a skeleton.
    if (skill && me.skillReady && enemy.kind.player) {
      const { effect } = skill;
      if (effect.kind === 'self') {
        const closes = basic.kind === 'melee' && distance <= BOT.closeGap;
        // A frenzy is to go in, not to run away or to stand a hit.
        const fury = effect.statuses.some((s) => s.kind === 'frenzy');
        intent.skill = fury ? closes && canShoot && run === undefined : closes || this.hurtLeft > 0;
      } else if (effect.kind === 'shot' && canShoot && distance <= aimReach(skill.aim) * BOT.skillRange && !(effect.shot.onHit?.kind === 'stun' && this.keepsStun(enemy, distance))) {
        this.savesStun = this.planner !== null && this.random() < KITE.saveStun;
        return { ...IDLE, skill: true, aim: this.aimAt(me, target, distance, effect.shot.speed, skill.windup) };
      }
    }
    this.quietFor += STEP;
    if (this.attackWait > 0) return intent;
    const { radius } = BOXES.explosion;
    const bomb =
      basic.kind !== 'melee' &&
      world.arena.crates.find((c) => c.explosive && !c.lit && apart(c, at) < radius && apart(c, me) > radius && this.reaches(me, c, basic.range, world));
    if (bomb) return { ...this.attackCrate(me, bomb), move: intent.move };
    const ready =
      basic.kind === 'melee'
        ? meleeHits(me, direction(me, at), enemy.body, basic, world.solids)
        : canShoot && distance <= basic.range + enemy.def.radius;
    if (ready) {
      intent.attack = true;
      this.quietFor = 0;
      intent.aim =
        basic.kind === 'melee' ? direction(me, at) : this.aimAt(me, target, distance, basic.speed, basic.windup);
      this.attackWait = basic.cooldown + between(BOT.attackGap, this.random);
    }
    return intent;
  }

  /** Aims a bit ahead of a running target, and a bit wrong. */
  private aimAt(me: Unit, { at, velocity }: Target, distance: number, speed: number, windup: number): Vec2 {
    const time = (windup + distance / speed) * BOT.lead;
    const spot = { x: at.x + velocity.x * time, z: at.z + velocity.z * time };
    return turned(direction(me, spot), (this.random() * 2 - 1) * BOT.aimError);
  }

  /**
   * A shooter backs off from a warrior before he is close, to a place that he reaches later: behind a rock, to a mate, or just away.
   * Null: it fights as against everyone, because there is no warrior, he is almost dead, it is cornered, or it does not feel like it.
   */
  private kite(me: Unit, target: Target, canShoot: boolean, world: BotView): Vec2 | null {
    if (!this.planner) return null;
    this.kiteLeft -= STEP;
    this.refugeLeft -= STEP;
    this.corneredFor -= STEP;
    const warriors = world.units.filter((u) => u.team !== me.team && u.alive && u.kind.player && u.def.basic.kind === 'melee' && canSee(me.team, u, world.units));
    const foe = nearestTo(me, warriors);
    if (!foe) return null;
    const closing = this.closing(me, foe);
    if (this.kiteLeft <= 0) {
      this.kiteLeft = between(KITE.keep, this.random);
      this.kites = this.random() < KITE.odds[this.character];
    }
    if (!this.kites || this.corneredFor > 0 || this.quietFor > KITE.quiet || foe.hp <= foe.def.hp * PLANS.almostDead) return null;
    const { range } = me.def.basic;
    const back = this.backOff(me, foe, warriors, closing, range * this.backAt, world);
    if (back !== undefined) return back;
    return foe === target.unit && canShoot ? this.around(me, foe, range * this.standAt, world) : null;
  }

  /** How fast an enemy comes closer, in units per second. Call once per step. */
  private closing(me: Unit, foe: Unit): number {
    const gap = apart(foe, me);
    const closing = this.chaser.id === foe.id ? (this.chaser.gap - gap) / STEP : 0;
    this.chaser = { id: foe.id, gap };
    return closing;
  }

  /** The way to a refuge while an enemy is closer than `near`, or will be in a moment. Undefined: none is. Null: there is no way out. */
  private backOff(me: Unit, foe: Unit, foes: readonly Unit[], closing: number, near: number, world: BotView): Vec2 | null | undefined {
    const gap = apart(foe, me);
    // Once it runs it does so for a moment, and a little further, or it would turn back and forth.
    if (this.refuge ? gap - 1 > near && this.refugeLeft <= 0 : gap - Math.max(0, closing) * KITE.ahead > near) {
      this.refuge = null;
      return undefined;
    }
    if (!this.refuge || this.refugeLeft <= 0 || apart(this.refuge, me) < ARRIVED || (this.refugeLeft < KITE.again - BOT.keepDirection && towards(me, this.refuge, foe) > 0.2)) {
      this.refuge = this.findRefuge(me, foe, foes, world);
      this.refugeLeft = KITE.again;
      if (!this.refuge) this.corneredFor = KITE.cornered;
    }
    if (!this.refuge) return null;
    this.fledAt = this.clock;
    return this.steering.towards(me, this.refuge, world);
  }

  private findRefuge(me: Unit, foe: Unit, foes: readonly Unit[], world: BotView): Vec2 | null {
    const { halfWidth, halfDepth } = world.map;
    let best: Vec2 | null = null;
    let most = -Infinity;
    for (const at of world.paths.tilesAround(me, KITE.look)) {
      const way = apart(at, me);
      const safe = foes.reduce((least, u) => Math.min(least, apart(u, at)), Infinity);
      // Not past him, and not where he is first.
      const lead = safe - way;
      if (way < ARRIVED * 1.5 || lead < 1 || towards(me, at, foe) > 0) continue;
      const edge = Math.min(halfWidth - Math.abs(at.x), halfDepth - Math.abs(at.z));
      let worth = lead * 1.5 + way * 0.3 - Math.max(0, KITE.edge - edge) + this.random() * KITE.chance;
      if (!world.paths.clear(me, at, me.def.radius * BODY_FIT)) worth -= KITE.detour;
      if (!inSight(foe, at, world)) worth += KITE.rock;
      if (world.arena.crates.some((c) => c.explosive && apart(c, at) < BOXES.explosion.radius)) worth -= KITE.detour;
      if (this.planner!.mates.some((m) => m.alive && apart(m, at) < PLANS.stayAt)) worth += KITE.mate;
      if (worth <= most) continue;
      most = worth;
      best = at;
    }
    return best;
  }

  /** Whether it keeps its stun for a warrior who is not close yet. */
  private keepsStun(enemy: Unit, distance: number): boolean {
    return this.savesStun && enemy.def.basic.kind === 'melee' && distance > KITE.stunWithin && enemy.hp > enemy.def.hp * PLANS.almostDead;
  }

  /** Melee units run at the enemy. Shooters keep their distance and move sideways. */
  private footwork(me: Unit, target: Target, distance: number, canShoot: boolean, world: BotView): Vec2 | null {
    const { at } = target;
    const { basic } = me.def;
    if (me.hp < me.def.hp * this.lowHp) {
      const heal = nearestTo(me, world.arena.drops.filter((d) => d.kind === 'heal'));
      if (heal && apart(heal, me) <= BOT.healDistance && apart(heal, me) < apart(heal, at)) return this.steering.towards(me, heal, world);
    }
    if (this.retreat !== null && this.retreat > 0) {
      this.retreat -= STEP;
      const back = this.away(me, at, world);
      if (back) return back;
    }
    const back = basic.kind === 'melee' ? null : this.kite(me, target, canShoot, world);
    if (back) return back;
    // Only once it can shoot back, or two shooters with a box between them would wait for ever.
    const bomb = basic.kind !== 'melee' && canShoot && distance <= basic.range && world.arena.crates.find((c) => c.explosive && apart(c, me) < BOXES.explosion.radius + CLEAR_OF);
    if (bomb) {
      const out = this.away(me, bomb, world);
      if (out) return out;
    }
    const approach = (basic.kind === 'melee' && this.flank(me, target, distance, world)) || this.steering.towards(me, at, world);
    if (!canShoot) return approach;
    if (basic.kind === 'melee') {
      this.close = distance < basic.range * (this.close ? 0.9 : 0.7);
      if (!this.close) return approach;
      if (!this.planner) return null;
      const to = direction(me, at);
      const past = (d: Vec2 | null) => d !== null && d.x * to.x + d.z * to.z < 0.5;
      let side = this.around(me, at, basic.range * 0.6, world);
      if (!past(side) && this.backFor <= 0) {
        this.strafe = -this.strafe;
        this.dodge = 0;
        side = this.around(me, at, basic.range * 0.6, world);
        // In a narrow place it can only step back and come again.
        if (!past(side)) this.backFor = BOT.keepDirection;
      }
      this.backFor -= STEP;
      return this.backFor > 0 ? (this.away(me, at, world) ?? side) : side;
    }
    return this.around(me, at, basic.range * (me.hp < me.def.hp * this.lowHp || this.escape.choice === 'bait' ? BOT.shootFromWhenLow : BOT.shootFrom), world) ?? approach;
  }

  /** Goes sideways around a place, about this far from it. Null if there is no room. */
  private around(me: Unit, at: Vec2, wanted: number, world: BotView): Vec2 | null {
    this.changeSides();
    // 0 degrees is towards the place, 90 sideways, 180 away.
    const angle = Math.max(25, Math.min(155, 90 - (apart(me, at) - wanted) * 30));
    const dir = turned(direction(me, at), angle * this.strafe);
    const dodge = [this.dodge, ...TURNS].find((t) => this.isFree(me, turned(dir, t), world));
    if (dodge === undefined) return null;
    this.dodge = dodge;
    return turned(dir, dodge);
  }

  /** Goes the other way around now and then. Call once per step that it moves sideways. */
  private changeSides(): void {
    this.strafeLeft -= STEP;
    if (this.strafeLeft > 0) return;
    this.strafeLeft = between(BOT.strafeTime, this.random);
    this.strafe = this.random() < 0.5 ? -1 : 1;
    this.dodge = 0;
  }

  /** Well enough to go after someone: good HP, or more friends than enemies around. Never when it is low. */
  private isBold(me: Unit, world: BotView): boolean {
    const share = me.hp / me.def.hp;
    if (share < this.lowHp) return false;
    if (share >= HUNT.goodHp) return true;
    const near = world.units.filter((u) => u.alive && u.kind.player && apart(u, me) <= PLANS.nearby && canSee(me.team, u, world.units));
    const friends = near.filter((u) => u.team === me.team).length;
    return friends > Math.max(1, near.length - friends);
  }

  /** Looks into the bushes: first where it last saw someone, then the near ones that it has not looked into lately. */
  private hunt(me: Unit, world: BotView): Intent {
    if (me.bush) this.checked.set(me.bush, this.clock);
    if (this.goal && apart(this.goal, me) < ARRIVED) {
      const bush = bushAt(world.map, this.goal);
      if (bush) this.checked.set(bush, this.clock);
      this.goal = null;
    }
    if (!this.goal) {
      this.chasing = false;
      this.goal = this.nextBush(me, world);
      this.probe = this.random() < HUNT.probe;
    }
    const { goal } = this;
    const intent = this.walk(me, goal, world);
    const { basic } = me.def;
    const way = apart(goal, me);
    const near = basic.kind === 'melee' ? way < basic.range : way < basic.range * 0.8 && way > HUNT.probeFrom && inSight(me, goal, world);
    if (!this.probe || !near || me.bush || this.attackWait > 0 || me.status.has('spawnShield') || me.hp < me.def.hp * this.lowHp || !bushAt(world.map, goal)) return intent;
    this.probe = false;
    this.attackWait = basic.cooldown;
    return { ...intent, attack: true, aim: direction(me, goal) };
  }

  private nextBush(me: Unit, world: BotView): Vec2 {
    const mate = nearestTo(me, this.planner!.mates.filter((m) => m.alive));
    // A loyal one looks around its mate, the others not far from it.
    const centre = this.character === 'loyal' && mate ? mate : me;
    let best: Vec2 = { x: 0, z: 0 };
    let least = Infinity;
    for (const bush of world.map.bushes) {
      const at = bush.tiles[Math.floor(this.random() * bush.tiles.length)];
      const ago = this.clock - (this.checked.get(bush) ?? -Infinity);
      const cost = apart(at, centre) + (mate ? apart(at, mate) * TEAM.together : 0) + this.random() * HUNT.chance + (ago < HUNT.again ? 100 - ago : 0);
      if (cost >= least) continue;
      least = cost;
      best = at;
    }
    return best;
  }

  /** Nobody in sight: fetches something, or walks from bush to bush, because that is where enemies hide. */
  private search(me: Unit, world: BotView): Intent {
    const { bushes } = world.map;
    const errand = this.errand(me, world);
    const keen = this.planner ? this.isBold(me, world) : me.hp >= me.def.hp * this.lowHp;
    if (errand && !(this.chasing && this.goal && keen)) {
      this.goal = null;
      return 'crate' in errand ? this.breakBox(me, errand.crate, world) : this.walk(me, errand.drop, world);
    }
    if (this.retreat !== null) {
      const cover = nearestTo(me, bushes.flatMap((b) => b.tiles));
      this.goal = null;
      if (!cover || apart(cover, me) < ARRIVED) return IDLE;
      return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, cover, world), world) };
    }
    if (this.planner) return this.hunt(me, world);
    if (this.goal && Math.hypot(this.goal.x - me.x, this.goal.z - me.z) < ARRIVED) this.goal = null;
    if (!this.goal) {
      this.chasing = false;
      const tiles = bushes[Math.floor(this.random() * bushes.length)]?.tiles ?? [{ x: 0, z: 0 }];
      this.goal = tiles[Math.floor(this.random() * tiles.length)];
    }
    return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, this.goal, world), world) };
  }
}

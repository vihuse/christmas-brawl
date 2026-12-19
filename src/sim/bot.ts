// A computer player. It sees what a person in its place would see and returns an
// Intent, like the touch controls do. It has no other way to act on the World.
import { BOXES } from '../data/arena';
import { AMBUSH, BOT, CAUTIOUS, CHARACTERS, type Character } from '../data/bots';
import { aimReach } from '../data/types';
import type { Crate } from './arena';
import { segmentHitsBox, type Vec2 } from './collision';
import { meleeHits } from './combat';
import { SHOT_CORE } from './projectiles';
import { seededRandom, type Random } from './random';
import { BODY_FIT, direction, Steering } from './steering';
import { canSee } from './targeting';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP, type World } from './world';

/** What a bot needs to know: a World, or the copy of one that an online client keeps. */
export type BotView = Pick<World, 'map' | 'arena' | 'units' | 'solids' | 'paths'>;

/** Close enough to a place to call it reached. */
const ARRIVED = 1.2;
/** How far ahead it looks for rocks when it runs sideways or backwards. */
const FEELER = 1.5;
/** Ways to turn, in degrees, when a rock is in the way. */
const TURNS = [0, 45, -45, 90, -90, 135, -135];

/** It leaves a circle on the floor until it is this far out of it. */
const CLEAR_OF = 0.6;

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const nearestTo = <T extends Vec2>(p: Vec2, list: readonly T[]): T | null =>
  list.reduce<T | null>((best, at) => (best && apart(best, p) <= apart(at, p) ? best : at), null);

function pickCharacter(random: Random): Character {
  const all = Object.entries(CHARACTERS) as [Character, number][];
  let left = random() * all.reduce((sum, [, n]) => sum + n, 0);
  return all.find(([, n]) => (left -= n) < 0)?.[0] ?? 'normal';
}

const between = ([min, max]: readonly [number, number], random: Random) => min + (max - min) * random();

function turned(v: Vec2, degrees: number): Vec2 {
  const a = (degrees * Math.PI) / 180;
  return { x: v.x * Math.cos(a) - v.z * Math.sin(a), z: v.x * Math.sin(a) + v.z * Math.cos(a) };
}

/** The enemy it is fighting, as far as it has seen. */
interface Target {
  unit: Unit;
  /** Where it was last seen, and how fast it was going. */
  at: Vec2;
  velocity: Vec2;
  seenFor: number;
}

export class Bot {
  private readonly random: Random;
  private target: Target | null = null;
  /** Where it walks while no enemy is in sight. */
  private goal: Vec2 | null = null;
  /** The goal is where an enemy disappeared. Boxes wait until it has looked there, or it would turn back and forth for ever. */
  private chasing = false;
  private lastHp = 0;
  private hurtLeft = 0;
  private attackWait = 0;
  private readonly steering = new Steering();
  /** A melee unit that is close enough stands still until the enemy gets away again. */
  private close = false;
  private strafe = 1;
  private strafeLeft = 0;
  /** How far it turned away from a rock, in degrees. Kept until the next change of direction. */
  private dodge = 0;
  /** How long it has stood in a circle on the floor. */
  private inDanger = 0;
  /** A cautious one that is hurt: seconds it still runs, or null while it is well. */
  private retreat: number | null = null;
  /** An ambusher: the bush it waits in, and for how much longer. */
  private hideout: Vec2 | null = null;
  private waitLeft = 0;
  private readonly lowHp: number;

  constructor(readonly unitId: number, seed: number, readonly character = pickCharacter(seededRandom(seed + 1))) {
    this.random = seededRandom(seed);
    this.lowHp = character === 'cautious' ? CAUTIOUS.lowHp : BOT.lowHp;
  }

  /** Call once per step of the world. */
  think(world: BotView): Intent {
    const me = world.units.find((u) => u.id === this.unitId);
    if (!me?.alive) return IDLE;
    this.hurtLeft = me.hp < this.lastHp ? BOT.hurtTime : Math.max(0, this.hurtLeft - STEP);
    this.lastHp = me.hp;
    this.attackWait -= STEP;
    this.updateRetreat(me);
    const enemy = this.look(me, world);
    const lurking = this.lurk(me, enemy, world);
    const intent = lurking ?? (enemy ? this.fight(me, enemy, world) : this.search(me, world));
    return me.casting ? intent : this.stayOutOfCircles(me, intent, world);
  }

  private updateRetreat(me: Unit): void {
    if (this.character !== 'cautious') return;
    const share = me.hp / me.def.hp;
    if (share >= CAUTIOUS.healedAt) this.retreat = null;
    else if (share < CAUTIOUS.lowHp) this.retreat ??= CAUTIOUS.retreatTime;
  }

  /** Runs out of a circle on the floor, and does not walk into one. */
  private stayOutOfCircles(me: Unit, intent: Intent, world: BotView): Intent {
    const { areas } = world.arena;
    const inside = areas.find((a) => apart(a, me) < a.radius + CLEAR_OF);
    this.inDanger = inside ? this.inDanger + STEP : 0;
    if (inside) return this.inDanger < BOT.reaction ? intent : { ...intent, move: this.steering.move(me, this.away(me, inside, world), world) };
    const ahead = { x: me.x + intent.move.x * CLEAR_OF, z: me.z + intent.move.z * CLEAR_OF };
    return areas.some((a) => apart(a, ahead) < a.radius + CLEAR_OF) ? { ...intent, move: { x: 0, z: 0 } } : intent;
  }

  /** The direction away from a place, past what is in the way. Null in a dead end. */
  private away(me: Unit, from: Vec2, world: BotView): Vec2 | null {
    const dir = direction(from, me);
    const turn = TURNS.find((t) => this.isFree(me, turned(dir, t), world));
    return turn === undefined ? null : turned(dir, turn);
  }

  private isFree(me: Unit, d: Vec2, world: BotView): boolean {
    return world.paths.clear(me, { x: me.x + d.x * FEELER, z: me.z + d.z * FEELER }, me.def.radius * BODY_FIT);
  }

  /** An ambusher waits in a bush, unseen, until an enemy is near. Null: it has something else to do. */
  private lurk(me: Unit, enemy: Target | null, world: BotView): Intent | null {
    if (this.character !== 'ambusher' || !world.map.bushes.length) return null;
    const found = me.revealed > 0 || (enemy && apart(enemy.at, me) <= AMBUSH.distance);
    if (found || (enemy && !me.bush)) {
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
    return IDLE;
  }

  /** Something to fetch while no enemy is in sight: what a box left, or a box. */
  private errand(me: Unit, world: BotView): { drop: Vec2 } | { crate: Crate } | null {
    const near = (p: Vec2) => apart(p, me) <= BOT.boxDistance;
    const share = me.hp / me.def.hp;
    const { drops, crates } = world.arena;
    const heal = share < this.lowHp && nearestTo(me, drops.filter((d) => d.kind === 'heal'));
    const drop = heal || nearestTo(me, drops.filter((d) => near(d) && (d.kind !== 'heal' || share < 0.9)));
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

  /** Breaks a box, with the same pauses as in a fight. */
  private attackCrate(me: Unit, crate: Crate): Intent {
    if (this.attackWait > 0) return IDLE;
    this.attackWait = me.def.basic.cooldown + between(BOT.attackGap, this.random);
    return { ...IDLE, attack: true, aim: direction(me, crate) };
  }

  /** Picks the nearest enemy in sight. Null if there is none. */
  private look(me: Unit, world: BotView): Target | null {
    let nearest: Unit | null = null;
    let best = Infinity;
    for (const u of world.units) {
      if (u.team === me.team || !u.alive || !canSee(me.team, u, world.units)) continue;
      // Stays with its target unless another one is clearly closer.
      const distance = Math.hypot(u.x - me.x, u.z - me.z) * (u === this.target?.unit ? 0.75 : 1);
      if (distance >= best) continue;
      best = distance;
      nearest = u;
    }
    if (!nearest) {
      // Goes to check the place where the enemy disappeared.
      if (this.target?.unit.alive) {
        this.goal = this.target.at;
        this.chasing = true;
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

  private fight(me: Unit, target: Target, world: BotView): Intent {
    const { basic, skill } = me.def;
    const { unit: enemy, at } = target;
    const distance = Math.hypot(at.x - me.x, at.z - me.z);
    const canShoot = world.solids.every((s) => segmentHitsBox(me, at, s, SHOT_CORE) === null);
    // The arrow leaves from where it stands then, so it stands still while casting.
    if (me.casting) return IDLE;
    const intent: Intent = { ...IDLE, move: this.steering.move(me, this.footwork(me, target, distance, canShoot, world), world) };
    // Nothing gets through a spawn shield, and attacking would end its own.
    if (target.seenFor < BOT.reaction || enemy.status.has('spawnShield')) return intent;

    if (skill && me.skillReady) {
      const { effect } = skill;
      if (effect.kind === 'self') {
        intent.skill = this.hurtLeft > 0 || (basic.kind === 'melee' && distance <= BOT.closeGap);
      } else if (canShoot && distance <= aimReach(skill.aim) * BOT.skillRange) {
        return { ...IDLE, skill: true, aim: this.aimAt(me, target, distance, effect.shot.speed, skill.windup) };
      }
    }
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

  /** Melee units run at the enemy. Shooters keep their distance and move sideways. */
  private footwork(me: Unit, { at }: Target, distance: number, canShoot: boolean, world: BotView): Vec2 | null {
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
    // Only once it can shoot back, or two shooters with a box between them would wait for ever.
    const bomb = basic.kind !== 'melee' && canShoot && distance <= basic.range && world.arena.crates.find((c) => c.explosive && apart(c, me) < BOXES.explosion.radius + CLEAR_OF);
    if (bomb) {
      const out = this.away(me, bomb, world);
      if (out) return out;
    }
    const approach = this.steering.towards(me, at, world);
    if (!canShoot) return approach;
    if (basic.kind === 'melee') {
      this.close = distance < basic.range * (this.close ? 0.9 : 0.7);
      return this.close ? null : approach;
    }
    this.strafeLeft -= STEP;
    if (this.strafeLeft <= 0) {
      this.strafeLeft = between(BOT.strafeTime, this.random);
      this.strafe = this.random() < 0.5 ? -1 : 1;
      this.dodge = 0;
    }
    const wanted = basic.range * (me.hp < me.def.hp * this.lowHp ? BOT.shootFromWhenLow : BOT.shootFrom);
    // 0 degrees is towards the enemy, 90 sideways, 180 away.
    const angle = Math.max(25, Math.min(155, 90 - (distance - wanted) * 30));
    const dir = turned(direction(me, at), angle * this.strafe);
    const dodge = [this.dodge, ...TURNS].find((t) => this.isFree(me, turned(dir, t), world));
    if (dodge === undefined) return approach;
    this.dodge = dodge;
    return turned(dir, dodge);
  }

  /** Nobody in sight: fetches something, or walks from bush to bush, because that is where enemies hide. */
  private search(me: Unit, world: BotView): Intent {
    const { bushes } = world.map;
    const errand = this.errand(me, world);
    if (errand && !(this.chasing && this.goal && me.hp >= me.def.hp * this.lowHp)) {
      this.goal = null;
      if ('crate' in errand) {
        const { basic } = me.def;
        // A swing reaches the near side of a box, a little closer than its middle.
        if (this.reaches(me, errand.crate, basic.range * 0.85, world)) return this.attackCrate(me, errand.crate);
      }
      const to = 'drop' in errand ? errand.drop : errand.crate;
      return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, to, world), world) };
    }
    if (this.retreat !== null) {
      const cover = nearestTo(me, bushes.flatMap((b) => b.tiles));
      this.goal = null;
      if (!cover || apart(cover, me) < ARRIVED) return IDLE;
      return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, cover, world), world) };
    }
    if (this.goal && Math.hypot(this.goal.x - me.x, this.goal.z - me.z) < ARRIVED) this.goal = null;
    if (!this.goal) {
      this.chasing = false;
      const tiles = bushes[Math.floor(this.random() * bushes.length)]?.tiles ?? [{ x: 0, z: 0 }];
      this.goal = tiles[Math.floor(this.random() * tiles.length)];
    }
    return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, this.goal, world), world) };
  }
}

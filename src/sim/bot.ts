// A computer player. It sees what a person in its place would see and returns an
// Intent, like the touch controls do. It has no other way to act on the World.
import { BOT } from '../data/bots';
import { aimReach } from '../data/types';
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

  constructor(readonly unitId: number, seed: number) {
    this.random = seededRandom(seed);
  }

  /** Call once per step of the world. */
  think(world: BotView): Intent {
    const me = world.units.find((u) => u.id === this.unitId);
    if (!me?.alive) return IDLE;
    this.hurtLeft = me.hp < this.lastHp ? BOT.hurtTime : Math.max(0, this.hurtLeft - STEP);
    this.lastHp = me.hp;
    this.attackWait -= STEP;
    const enemy = this.look(me, world);
    return enemy ? this.fight(me, enemy, world) : this.search(me, world);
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
      if (this.target?.unit.alive) this.goal = this.target.at;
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
    const wanted = basic.range * (me.hp < me.def.hp * BOT.lowHp ? BOT.shootFromWhenLow : BOT.shootFrom);
    // 0 degrees is towards the enemy, 90 sideways, 180 away.
    const angle = Math.max(25, Math.min(155, 90 - (distance - wanted) * 30));
    const dir = turned(direction(me, at), angle * this.strafe);
    const free = (d: Vec2) =>
      world.paths.clear(me, { x: me.x + d.x * FEELER, z: me.z + d.z * FEELER }, me.def.radius * BODY_FIT);
    const dodge = [this.dodge, ...TURNS].find((t) => free(turned(dir, t)));
    if (dodge === undefined) return approach;
    this.dodge = dodge;
    return turned(dir, dodge);
  }

  /** Nobody in sight: walks from bush to bush, because that is where enemies hide. */
  private search(me: Unit, world: BotView): Intent {
    const { bushes } = world.map;
    if (this.goal && Math.hypot(this.goal.x - me.x, this.goal.z - me.z) < ARRIVED) this.goal = null;
    if (!this.goal) {
      const tiles = bushes[Math.floor(this.random() * bushes.length)]?.tiles ?? [{ x: 0, z: 0 }];
      this.goal = tiles[Math.floor(this.random() * tiles.length)];
    }
    return { ...IDLE, move: this.steering.move(me, this.steering.towards(me, this.goal, world), world) };
  }
}

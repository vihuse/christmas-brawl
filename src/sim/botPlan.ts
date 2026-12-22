// What a bot wants for the next few seconds. It keeps a plan, so that it does not hesitate; how it
// walks and shoots meanwhile is in bot.ts.
import { HELPERS, HOLD, PLANS, TEAM, type Character } from '../data/bots';
import type { Vec2 } from './collision';
import type { Random } from './random';
import { canSee } from './targeting';
import type { Team, Unit } from './unit';
import { STEP, type World } from './world';

/**
 * fight also means looking for a fight. retreat: heal somewhere safe. hide: too many enemies, so wait for the mates or get to them.
 * hold: a mate is dead and the enemies are more, so keep away from them until it is back.
 * help: go to a mate in trouble. regroup: go to a mate before looking for a fight.
 */
export type Plan = 'fight' | 'retreat' | 'hide' | 'hold' | 'help' | 'regroup';

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const share = (u: Unit) => u.hp / u.def.hp;

/** Everything a decision is made from. */
interface Situation {
  me: Unit;
  /** The enemy it is after, if it sees one. */
  target: Unit | null;
  /** All enemies that its team sees. */
  seen: readonly Unit[];
}

export class Planner {
  plan: Plan = 'fight';
  /** Whom it helps or goes to. */
  mate: Unit | null = null;
  /** Everyone of its team it has ever seen, the dead too. */
  readonly mates: Unit[] = [];
  /** Where its team last saw each enemy that lives, and how long ago. */
  private readonly lastSeen = new Map<Unit, { x: number; z: number; ago: number }>();
  private left = 0;
  private planFor = 0;
  private living = 0;
  /** Seconds that it has lived in this match. */
  private clock = 0;
  /** Whether it waits for its dead mates. By chance, once after each death. */
  private patient = false;
  private alone = false;
  private wasLow = false;
  /** The enemy it already went after because it was almost dead. One that slips in and out of sight counts once. */
  private finishing: Unit | null = null;
  private unseenFor = Infinity;
  /** How long no enemy in sight has been near. */
  private farFor = Infinity;
  /** Seconds until it may run from a fight again. */
  private rest = 0;
  /** Seconds it fights on although it is outnumbered. */
  private standFor = 0;
  /** Seconds it goes ahead without its mates, if no enemy comes near. */
  private aheadFor = 0;
  /** The enemy it ran from. Once that one is dead, the next fight is a new one. */
  private ranFrom: Unit | null = null;
  /** How much the enemy's helpers around it count more than those of its team, if it is worth a thought. */
  private helpers = 0;

  /** @param patience how long it stays away and how much it heals, 1 is usual */
  constructor(private readonly character: Character, private readonly lowHp: number, private readonly patience: number, private readonly random: Random) {}

  /** Call once per step while the bot lives. @param target the player it is after. A skeleton is no reason for a plan */
  step(me: Unit, target: Unit | null, units: World['units']): Plan {
    for (const u of units) if (u.kind.player && u.team === me.team && u !== me && !this.mates.includes(u)) this.mates.push(u);
    const living = this.mates.reduce((n, m) => n + (m.alive ? 1 : 0), 0);
    // In a frenzy it is strongest when it is hurt, so it fights on until that is over.
    const low = share(me) < this.lowHp && !me.status.has('frenzy');
    const weak = target !== null && this.isWeak(me, target);
    // Someone comes near: alone or not, it thinks again.
    const close = target !== null && apart(me, target) <= PLANS.nearby;
    const met = close && this.farFor > PLANS.calm && this.mates.length > 0;
    this.farFor = close ? 0 : this.farFor + STEP;
    this.unseenFor = target ? 0 : this.unseenFor + STEP;
    this.remember(me, units);
    this.rest -= STEP;
    this.standFor -= STEP;
    this.aheadFor -= STEP;
    this.left -= STEP;
    this.planFor += STEP;
    if (this.ranFrom && !this.ranFrom.alive) {
      this.ranFrom = null;
      this.rest = 0;
    }
    // So does one that lost its mates from sight, once each time.
    const mate = this.mates.reduce((least, m) => (m.alive ? Math.min(least, apart(m, me)) : least), Infinity);
    const parted = this.mates.length > 0 && !this.alone && mate > TEAM.help;
    this.alone = mate > (this.alone ? TEAM.close : TEAM.help);
    // Only these change a plan before its time is over.
    const big = living < this.living || (low && !this.wasLow) || (weak && target !== this.finishing) || met || (parted && this.plan === 'fight');
    this.clock += STEP;
    if (living < this.living) {
      const { from, to } = HOLD.tires;
      this.patient = this.random() < HOLD.odds[this.size] * HOLD.character[this.character] * Math.max(0, Math.min(1, (to - this.clock) / (to - from)));
    }
    if (this.plan === 'hold' && !this.isShort) this.left = 0;
    if (this.plan === 'regroup' && this.mate && (!this.mate.alive || apart(this.mate, me) < TEAM.close - 1)) this.left = 0;
    this.living = living;
    // HP that goes up and down around the limit counts once too.
    this.wasLow = low || (this.wasLow && share(me) < this.lowHp + 0.2);
    if (weak) this.finishing = target;
    else if (target && target === this.finishing) this.finishing = null;
    if (big || this.left <= 0) {
      this.helpers = this.helpersNear(me, units);
      this.decide({ me, target, seen: units.filter((u) => this.lastSeen.get(u)?.ago === 0) }, low, weak);
    }
    return this.plan;
  }

  /** How big its team is, the dead too. */
  get size(): 2 | 3 {
    return this.mates.length > 1 ? 3 : 2;
  }

  /** A mate is dead, and one enemy team has more players left than its own. */
  private get isShort(): boolean {
    if (this.living === this.mates.length) return false;
    const teams = new Map<Team, number>();
    for (const u of this.lastSeen.keys()) teams.set(u.team, (teams.get(u.team) ?? 0) + 1);
    return Math.max(0, ...teams.values()) > this.living + 1;
  }

  /** It fights on instead of running from this fight. */
  stand(): void {
    this.set('fight');
    this.rest = PLANS.fightAgain;
    this.standFor = PLANS.stand;
  }

  /** After a death everything starts again. */
  reset(): void {
    this.set('fight');
    this.left = this.rest = this.standFor = this.aheadFor = 0;
    this.wasLow = this.patient = false;
    this.ranFrom = this.mate = this.finishing = null;
  }

  private decide(now: Situation, low: boolean, weak: boolean): void {
    const [least, most] = PLANS.keep;
    this.left = least + (most - least) * this.random();
    const before = this.plan;
    this.set(this.choose(now, low, weak));
    if (before === 'retreat' && this.plan !== 'retreat') this.rest = PLANS.fightAgain;
  }

  private set(plan: Plan): void {
    if (plan !== this.plan) this.planFor = 0;
    this.plan = plan;
  }

  private choose(now: Situation, low: boolean, weak: boolean): Plan {
    const { me, target, seen } = now;
    if (weak) return 'fight';
    if (this.plan === 'retreat' && share(me) < PLANS.healedAt * this.patience && (!target || apart(me, target) > PLANS.nearby || this.planFor < PLANS.retreatTime * this.patience)) return 'retreat';
    if (low && target && this.rest <= 0) {
      this.ranFrom = target;
      return 'retreat';
    }
    // Nobody around: a good moment to heal, as often as it likes.
    if (low && this.unseenFor > PLANS.calm) return 'retreat';
    if (this.patient && this.isShort) return 'hold';
    if (this.standFor <= 0 && this.outnumbered(me, seen)) return 'hide';
    this.mate = this.inTrouble(me, seen);
    if (this.mate) return 'help';
    return this.aheadFor <= 0 && this.farFor > 0 && this.mates.length ? this.together(me) : 'fight';
  }

  /** No enemy near: goes to a mate, waits for one, or goes ahead, by chance. */
  private together(me: Unit): Plan {
    const living = this.mates.filter((m) => m.alive);
    if (living.some((m) => apart(m, me) <= TEAM.close)) return 'fight';
    const kind = me.def.basic.kind === 'melee' ? 'melee' : 'ranged';
    const will = this.random() / TEAM.character[this.character];
    if (living.length && will < TEAM.regroup[kind]) {
      this.mate = living.reduce((a, b) => (apart(b, me) < apart(a, me) ? b : a));
      return 'regroup';
    }
    if (!living.length && this.enemiesNear(me, 1) > 1 && will < TEAM.wait[kind]) return 'hide';
    // It does not ask itself again at once.
    this.aheadFor = PLANS.stand;
    return 'fight';
  }

  private remember(me: Unit, units: World['units']): void {
    for (const u of units) {
      if (u.team === me.team || !u.kind.player) continue;
      let last = this.lastSeen.get(u);
      if (!u.alive) {
        if (last) this.lastSeen.delete(u);
      } else if (canSee(me.team, u, units)) {
        if (!last) this.lastSeen.set(u, (last = { x: 0, z: 0, ago: 0 }));
        last.x = u.x;
        last.z = u.z;
        last.ago = 0;
      } else if (last) last.ago += STEP;
      // Alive, as everyone knows, but nobody of its team has seen it yet.
      else this.lastSeen.set(u, { x: 0, z: 0, ago: Infinity });
    }
  }

  /** How many enemies of one team are near, with those that may be. */
  private enemiesNear(me: Unit, friends: number): number {
    const kind = me.def.basic.kind === 'melee' ? 'melee' : 'ranged';
    const maybe = friends > 1 ? TEAM.unseenTogether : TEAM.unseen[kind];
    const teams = new Map<Team, number>();
    const add = (u: Unit, n: number) => teams.set(u.team, (teams.get(u.team) ?? 0) + n);
    for (const [u, last] of this.lastSeen) {
      if (!u.alive) continue;
      const distance = apart(last, me);
      if (last.ago === 0 && distance <= PLANS.nearby) add(u, 1);
      else if (distance - (last.ago + TEAM.soon) * TEAM.enemySpeed <= PLANS.nearby) add(u, maybe);
    }
    return Math.max(0, ...teams.values());
  }

  /** Skeletons only matter if there are many. */
  private helpersNear(me: Unit, units: World['units']): number {
    let sum = 0;
    for (const u of units) {
      if (u.kind.player || !u.alive || apart(u, me) > PLANS.nearby || !canSee(me.team, u, units)) continue;
      sum += u.team === me.team ? -u.kind.counts : u.kind.counts;
    }
    return sum > HELPERS.ignored + 1e-6 ? sum - HELPERS.ignored : 0;
  }

  private isWeak(me: Unit, enemy: Unit): boolean {
    return share(enemy) <= PLANS.almostDead && apart(me, enemy) <= PLANS.nearby;
  }

  /**
   * More enemies of one team near it than friends, also counting those that may be near. Only with one in sight, or it would
   * run from shadows. In a free-for-all the others fight each other too, so there it never is.
   */
  private outnumbered(me: Unit, seen: readonly Unit[]): boolean {
    if (!this.mates.length) return false;
    const friends = 1 + this.mates.filter((m) => m.alive && apart(m, me) <= TEAM.help).length;
    const enemies = seen.filter((u) => apart(u, me) <= PLANS.nearby).length;
    if (enemies && this.enemiesNear(me, friends) + this.helpers > friends) return true;
    // Where it hides it sees nobody. It stays there until the mate is back.
    return this.plan === 'hide' && enemies === 0 && this.planFor < PLANS.hideTime && this.mates.some((m) => !m.alive);
  }

  /** A mate that fights against more enemies than it has friends there, or is low. One that stays with its mate always helps. */
  private inTrouble(me: Unit, seen: readonly Unit[]): Unit | null {
    if (seen.some((u) => apart(u, me) <= PLANS.ownFight)) return null;
    for (const mate of this.mates) {
      if (!mate.alive || apart(mate, me) > PLANS.helpDistance || apart(mate, me) < PLANS.ownFight) continue;
      const enemies = seen.filter((u) => apart(u, mate) <= PLANS.nearby).length;
      const friends = 1 + this.mates.filter((m) => m !== mate && m.alive && apart(m, mate) <= PLANS.nearby).length;
      if (enemies && (this.character === 'loyal' || enemies > friends || share(mate) < 0.5)) return mate;
    }
    return null;
  }
}

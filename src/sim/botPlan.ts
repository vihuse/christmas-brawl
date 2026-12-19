// What a bot wants for the next few seconds. It keeps a plan, so that it does not hesitate; how it
// walks and shoots meanwhile is in bot.ts.
import { PLANS, type Character } from '../data/bots';
import type { Vec2 } from './collision';
import type { Random } from './random';
import { canSee } from './targeting';
import type { Team, Unit } from './unit';
import { STEP, type World } from './world';

/** fight also means looking for a fight. retreat: heal somewhere safe. hide: wait for the mates. help: go to a mate in trouble. */
export type Plan = 'fight' | 'retreat' | 'hide' | 'help';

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
  /** Whom it helps. */
  mate: Unit | null = null;
  /** Everyone of its team it has ever seen, the dead too. */
  readonly mates: Unit[] = [];
  private left = 0;
  private planFor = 0;
  private living = 0;
  private wasLow = false;
  /** The enemy it already went after because it was almost dead. One that slips in and out of sight counts once. */
  private finishing: Unit | null = null;
  private unseenFor = Infinity;
  /** Seconds until it may run from a fight again. */
  private rest = 0;
  /** Seconds it fights on although it is outnumbered. */
  private standFor = 0;
  /** The enemy it ran from. Once that one is dead, the next fight is a new one. */
  private ranFrom: Unit | null = null;

  /** @param patience how long it stays away and how much it heals, 1 is usual */
  constructor(private readonly character: Character, private readonly lowHp: number, private readonly patience: number, private readonly random: Random) {}

  /** Call once per step while the bot lives. */
  step(me: Unit, target: Unit | null, units: World['units']): Plan {
    for (const u of units) if (u.team === me.team && u !== me && !this.mates.includes(u)) this.mates.push(u);
    const living = this.mates.reduce((n, m) => n + (m.alive ? 1 : 0), 0);
    const low = share(me) < this.lowHp;
    const weak = target !== null && this.isWeak(me, target);
    this.unseenFor = target ? 0 : this.unseenFor + STEP;
    this.rest -= STEP;
    this.standFor -= STEP;
    this.left -= STEP;
    this.planFor += STEP;
    if (this.ranFrom && !this.ranFrom.alive) {
      this.ranFrom = null;
      this.rest = 0;
    }
    // Only these change a plan before its time is over.
    const big = living < this.living || (low && !this.wasLow) || (weak && target !== this.finishing);
    this.living = living;
    // HP that goes up and down around the limit counts once too.
    this.wasLow = low || (this.wasLow && share(me) < this.lowHp + 0.2);
    if (weak) this.finishing = target;
    else if (target && target === this.finishing) this.finishing = null;
    if (big || this.left <= 0) this.decide({ me, target, seen: units.filter((u) => u.team !== me.team && u.alive && canSee(me.team, u, units)) }, low, weak);
    return this.plan;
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
    this.left = this.rest = this.standFor = 0;
    this.wasLow = false;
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
    if (this.standFor <= 0 && this.outnumbered(me, seen)) return 'hide';
    this.mate = this.inTrouble(me, seen);
    return this.mate ? 'help' : 'fight';
  }

  private isWeak(me: Unit, enemy: Unit): boolean {
    return share(enemy) <= PLANS.almostDead && apart(me, enemy) <= PLANS.nearby;
  }

  /** More enemies of one team near it than friends. In a free-for-all the others fight each other too, so there it never is. */
  private outnumbered(me: Unit, seen: readonly Unit[]): boolean {
    if (!this.mates.length) return false;
    const friends = 1 + this.mates.filter((m) => m.alive && apart(m, me) <= PLANS.nearby).length;
    const teams = new Map<Team, number>();
    for (const u of seen) if (apart(u, me) <= PLANS.nearby) teams.set(u.team, (teams.get(u.team) ?? 0) + 1);
    const enemies = Math.max(0, ...teams.values());
    if (enemies > friends) return true;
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

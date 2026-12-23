// The boxes: where they stand, what breaks them and what they leave behind. Players read "box";
// here they are crates, because a Box is a shape in collision.ts.
import { BOXES, LUCKY, type DropKind, type LuckyKind } from '../data/arena';
import type { StatusKind } from '../data/types';
import type { Crate } from './arena';
import type { Box, Vec2 } from './collision';
import type { Random } from './random';
import type { Unit } from './unit';
import type { World } from './world';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
/** From a point to the nearest edge of a box, 0 inside. */
const toEdge = (p: Vec2, b: Box) => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.hx), Math.max(0, Math.abs(p.z - b.z) - b.hz));

/** How many hits break it. */
const hitsFor = ({ explosive, lucky }: Crate) => lucky ? LUCKY.hits : BOXES[explosive ? 'barrels' : 'normal'].hits;

/** One of the keys, as often as its number says compared to the others. */
function pickFrom<K extends string>(chances: Record<K, number>, random: Random): K {
  const all = Object.entries(chances) as [K, number][];
  let left = random() * all.reduce((sum, [, n]) => sum + n, 0);
  return (all.find(([, n]) => (left -= n) < 0) ?? all[all.length - 1])[0];
}

/** How broken a crate looks: not hit, hit, or so weak that the next hit breaks it. */
export type CrateState = 'whole' | 'cracked' | 'breaking';

export function crateState(crate: Crate): CrateState {
  if (crate.lit) return 'breaking';
  if (crate.hits === 0) return 'whole';
  return crate.hits >= hitsFor(crate) - 1 ? 'breaking' : 'cracked';
}

export class Crates {
  private nextId = 1;
  /** Seconds until the next one of each kind. */
  private readonly wait = { normal: BOXES.normal.newEvery, barrels: BOXES.barrels.newEvery };

  /** Seconds until the next lucky one. */
  private luckyIn = LUCKY.first;

  /** @param luck for the lucky box, so that it does not change what the others hold. Null: there is none */
  constructor(private readonly world: World, private readonly random: Random, private readonly luck: Random | null = null) {
    this.firstPlaces().forEach((at, i) => this.place(at, i >= BOXES.normal.count));
  }

  step(dt: number): void {
    const { world } = this;
    for (const { id, kind, x, z } of [...world.arena.drops]) {
      const at = { x, z };
      const near = world.units.filter((u) => u.alive && u.kind.usesThings && distance(u, at) <= BOXES.pickUpDistance);
      if (!near.length) continue;
      const unit = near.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a));
      world.change({ type: 'taken', drop: id, kind, at });
      for (const u of world.units) {
        const shares = u.alive && u.team === unit.team && u.kind.usesThings && distance(u, unit) <= BOXES.shareWithin;
        if ((u === unit || shares) && this.give(u, kind, unit)) world.got(u, kind);
      }
    }
    this.refill('normal', dt);
    this.refill('barrels', dt);
    if (this.luck) this.stepLucky(dt, this.luck);
  }

  /**
   * @param taker who picked it up
   * @returns whether it did anything: a heal does nothing at full HP
   */
  private give(unit: Unit, kind: DropKind, taker: Unit): boolean {
    const buff = (status: StatusKind, { time, share }: { time: number; share: number }) => {
      this.world.applyStatus(unit, { kind: status, time, amount: share });
      return true;
    };
    const { hp, superCharge } = unit;
    switch (kind) {
      case 'heal':
        this.world.heal(unit, unit.def.hp * BOXES.heal.share, taker);
        return unit.hp > hp;
      case 'speed':
        return buff('haste', BOXES.speed);
      case 'damage':
        return buff('strength', BOXES.damage);
      case 'ammo':
        unit.attack.refill();
        return buff('reload', BOXES.ammo);
      case 'special':
        unit.superCharge = 1;
        return superCharge < 1;
    }
  }

  /** A new one after a while, if one of this kind is missing. */
  private refill(kind: 'normal' | 'barrels', dt: number): void {
    const { count, newEvery } = BOXES[kind];
    const explosive = kind === 'barrels';
    let there = 0;
    for (const c of this.world.arena.crates) if (c.explosive === explosive && !c.lucky) there++;
    if (there >= count) this.wait[kind] = newEvery;
    else if ((this.wait[kind] -= dt) <= 0) {
      const free = this.world.map.boxes.filter((at) => this.isFree(at));
      // Nothing free: tries again in the next step.
      if (!free.length) return;
      this.place(free[Math.floor(this.random() * free.length)], explosive);
      this.wait[kind] = newEvery;
    }
  }

  /** The next lucky one, once the last one is gone long enough. */
  private stepLucky(dt: number, luck: Random): void {
    const { world } = this;
    if (world.arena.crates.some((c) => c.lucky)) this.luckyIn = LUCKY.again;
    else if ((this.luckyIn -= dt) <= 0) {
      const middle = (at: Vec2) => Math.hypot(at.x, at.z);
      const free = world.map.boxes.filter((at) => this.isFree(at)).sort((a, b) => middle(a) - middle(b));
      const near = free.filter((at) => middle(at) <= LUCKY.near);
      // Nothing free: tries again in the next step.
      if (free.length) this.place(near[Math.floor(luck() * near.length)] ?? free[0], false, true);
    }
  }

  /** @param by who broke it. A skeleton does it for its player */
  private openLucky(by: number, luck: Random): void {
    const { world } = this;
    const unit = world.all[world.all[by].owner ?? by];
    // A shot can arrive after its shooter fell: the dead have nothing from it.
    const kind = pickFrom({ ...LUCKY.chances, ...(unit.alive ? {} : { breaker: 0 }) }, luck) as LuckyKind;
    world.change({ type: 'lucky', kind, by: unit.id, left: LUCKY.bigHeads.time });
    if (kind === 'breaker') world.applyStatus(unit, { kind, time: LUCKY.breaker.time });
    for (const u of world.units) {
      if (!u.alive) continue;
      if (kind === 'slow' && u.team !== unit.team) world.applyStatus(u, { kind, time: LUCKY.slow.time, amount: LUCKY.slow.share }, unit);
      if (kind === 'specials' && u.kind.player) {
        u.superCharge = 1;
        world.got(u, 'special');
      }
    }
  }

  /**
   * Something hit a crate. How much damage it does to units means nothing here.
   * @param by unit id of who did it
   * @param count Infinity breaks it at once
   */
  hit(crate: Crate, by?: number, count = 1): void {
    const { world } = this;
    // An explosive one that is lit goes off by itself.
    const most = hitsFor(crate);
    if (crate.lit || crate.hits >= most) return;
    const { id, x, z } = crate;
    const at = { x, z };
    if (by !== undefined && !crate.explosive) world.all[by].box = id;
    world.change({ type: 'crateHit', crate: id, hits: Math.min(most, crate.hits + count), at });
    if (crate.hits < most) return;
    if (crate.explosive) {
      const { warning, ...blast } = BOXES.explosion;
      world.mark({ kind: 'blast', ...at, left: warning, crate: id, by, ...blast });
      return;
    }
    world.change({ type: 'crateGone', crate: id, at });
    if (crate.lucky) {
      if (by !== undefined && this.luck) this.openLucky(by, this.luck);
      return;
    }
    // Not decided before, so that nothing can give it away: no bot, and no message to a page.
    const kind = pickFrom(BOXES.dropChances, this.random);
    if (kind !== 'nothing') world.change({ type: 'drop', drop: { id, kind, ...at } });
  }

  /** Hits every crate that a circle touches. Infinity breaks them, as something that goes off on the floor does. */
  hitAround(at: Vec2, radius: number, by: number | undefined, count: number): void {
    for (const c of [...this.world.arena.crates]) if (toEdge(at, c) < radius) this.hit(c, by, count);
  }

  private place({ x, z }: Vec2, explosive: boolean, lucky = false): void {
    const half = BOXES.size / 2;
    this.world.change({ type: 'crate', crate: { id: this.nextId++, x, z, hx: half, hz: half, hits: 0, explosive, lit: false, ...(lucky && { lucky }) } });
  }

  private isFree(at: Vec2): boolean {
    const { arena } = this.world;
    const taken = [...arena.crates, ...arena.drops].some((c) => distance(c, at) < 1);
    return !taken && this.world.occupied.every((u) => distance(u, at) >= BOXES.awayFromUnits);
  }

  /** First the boxes, then the barrels. Both are mirrored, as far as the number allows, so that nobody has more of them near. */
  private firstPlaces(): Vec2[] {
    const groups = new Map<string, Vec2[]>();
    for (const at of this.world.map.boxes) {
      const key = `${Math.abs(at.x)},${Math.abs(at.z)}`;
      groups.set(key, [...(groups.get(key) ?? []), at]);
    }
    let left = this.shuffled([...groups.values()]);
    const take = (count: number) => {
      const chosen: Vec2[] = [];
      const rest: Vec2[][] = [];
      for (const group of left) {
        if (chosen.length + group.length <= count) chosen.push(...group);
        else rest.push(group);
      }
      const extra = this.shuffled(rest.flat()).slice(0, count - chosen.length);
      left = rest.map((group) => group.filter((at) => !extra.includes(at))).filter((group) => group.length > 0);
      return [...chosen, ...extra];
    };
    return [...take(BOXES.normal.count), ...take(BOXES.barrels.count)];
  }

  private shuffled<T>(list: T[]): T[] {
    const all = [...list];
    for (let i = all.length - 1; i > 0; i--) {
      const k = Math.floor(this.random() * (i + 1));
      [all[i], all[k]] = [all[k], all[i]];
    }
    return all;
  }
}

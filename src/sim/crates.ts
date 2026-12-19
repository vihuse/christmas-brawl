// The boxes: where they stand, what breaks them and what they leave behind. Players read "box";
// here they are crates, because a Box is a shape in collision.ts.
import { BOXES, type DropKind } from '../data/arena';
import { CHAMPIONS } from '../data/champions';
import type { Area, Crate } from './arena';
import type { Box, Vec2 } from './collision';
import type { Random } from './random';
import type { World } from './world';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
/** From a point to the nearest edge of a box, 0 inside. */
const toEdge = (p: Vec2, b: Box) => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.hx), Math.max(0, Math.abs(p.z - b.z) - b.hz));

/** The smallest hit that any champion does. */
const WEAKEST_HIT = Math.min(...Object.values(CHAMPIONS).map((c) => c.basic.damage));

/** How broken a crate looks: not hit, hit, or so weak that one more hit from any champion breaks it. */
export type CrateState = 'whole' | 'cracked' | 'breaking';

export function crateState({ hp, lit }: Crate): CrateState {
  if (lit) return 'breaking';
  if (hp >= BOXES.hp) return 'whole';
  return hp <= WEAKEST_HIT ? 'breaking' : 'cracked';
}

export class Crates {
  private nextId = 1;
  private wait = BOXES.newEvery;

  constructor(private readonly world: World, private readonly random: Random) {
    for (const at of this.firstPlaces()) this.place(at);
  }

  step(dt: number): void {
    const { world } = this;
    for (const { id, kind, x, z } of [...world.arena.drops]) {
      const at = { x, z };
      const near = world.units.filter((u) => u.alive && distance(u, at) <= BOXES.pickUpDistance);
      if (!near.length) continue;
      const unit = near.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a));
      world.change({ type: 'taken', drop: id, kind, at });
      if (kind === 'heal') unit.hp = Math.min(unit.def.hp, unit.hp + unit.def.hp * BOXES.heal.share);
      else world.applyStatus(unit, kind === 'speed' ? { kind: 'haste', time: BOXES.speed.time, amount: BOXES.speed.share } : { kind: 'strength', time: BOXES.damage.time, amount: BOXES.damage.share });
    }
    if (world.arena.crates.length >= BOXES.count) this.wait = BOXES.newEvery;
    else if ((this.wait -= dt) <= 0) {
      const free = world.map.boxes.filter((at) => this.isFree(at));
      // Nothing free: tries again in the next step.
      if (!free.length) return;
      this.place(free[Math.floor(this.random() * free.length)]);
      this.wait = BOXES.newEvery;
    }
  }

  /**
   * Something hit a crate.
   * @param by unit id of who did it
   */
  hit(crate: Crate, damage: number, by?: number): void {
    const { world } = this;
    // An explosive one that is lit goes off by itself.
    if (crate.lit || crate.hp <= 0) return;
    const { id, x, z } = crate;
    const at = { x, z };
    world.change({ type: 'crateHit', crate: id, hp: Math.max(0, crate.hp - damage), at });
    if (crate.hp > 0) return;
    if (crate.explosive) {
      const { warning, ...blast } = BOXES.explosion;
      world.mark({ kind: 'blast', ...at, left: warning, crate: id, by, ...blast });
      return;
    }
    world.change({ type: 'crateGone', crate: id, at });
    const kind = this.pickDrop();
    if (kind !== 'nothing') world.change({ type: 'drop', drop: { id, kind, ...at } });
  }

  /** Something went off on the floor: it breaks every crate it touches. */
  blast(area: Area): void {
    for (const c of [...this.world.arena.crates]) if (toEdge(area, c) < area.radius) this.hit(c, c.hp, area.by);
  }

  private place({ x, z }: Vec2): void {
    const half = BOXES.size / 2;
    const explosive = this.random() < BOXES.explosiveShare;
    this.world.change({ type: 'crate', crate: { id: this.nextId++, x, z, hx: half, hz: half, hp: BOXES.hp, explosive, lit: false } });
  }

  private isFree(at: Vec2): boolean {
    const { arena } = this.world;
    const taken = [...arena.crates, ...arena.drops].some((c) => distance(c, at) < 1);
    return !taken && this.world.standing.every((u) => distance(u, at) >= BOXES.awayFromUnits);
  }

  /** At the start the places are mirrored, as far as the number allows, so that nobody has more boxes near. */
  private firstPlaces(): Vec2[] {
    const groups = new Map<string, Vec2[]>();
    for (const at of this.world.map.boxes) {
      const key = `${Math.abs(at.x)},${Math.abs(at.z)}`;
      groups.set(key, [...(groups.get(key) ?? []), at]);
    }
    const chosen: Vec2[] = [];
    const rest: Vec2[] = [];
    for (const group of this.shuffled([...groups.values()])) {
      (chosen.length + group.length <= BOXES.count ? chosen : rest).push(...group);
    }
    return [...chosen, ...this.shuffled(rest).slice(0, Math.max(0, BOXES.count - chosen.length))];
  }

  private shuffled<T>(list: T[]): T[] {
    const all = [...list];
    for (let i = all.length - 1; i > 0; i--) {
      const k = Math.floor(this.random() * (i + 1));
      [all[i], all[k]] = [all[k], all[i]];
    }
    return all;
  }

  private pickDrop(): DropKind | 'nothing' {
    const chances = Object.entries(BOXES.dropChances) as [DropKind | 'nothing', number][];
    let left = this.random() * chances.reduce((sum, [, n]) => sum + n, 0);
    return chances.find(([, n]) => (left -= n) < 0)?.[0] ?? 'nothing';
  }
}

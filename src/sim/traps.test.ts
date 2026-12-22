import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import type { UnitDef } from '../data/types';
import type { Vec2 } from './collision';
import { parseMap } from './map';
import { Match } from './match';
import { raise } from './necromancers';
import { REVEAL_DISTANCE, seesTrap } from './targeting';
import { trapSpot } from './traps';
import type { Unit } from './unit';
import { STEP, World } from './world';

const OPEN = ['XXXXXXXXXXX', 'X.........X', 'X....2....X', 'X...12....X', 'X...13....X', 'X...33....X', 'X...444...X', 'X.........X', 'XXXXXXXXXXX'];
const { trapper } = CHAMPIONS;
const { effect } = trapper.skill;
const [poison, slow] = effect.statuses;

/** Trappers in the corners, a skeleton for each. */
function stage(...teams: number[]) {
  const slots = teams.map((team) => ({ team, def: trapper as UnitDef }));
  const helpers = teams.map((team, owner) => ({ team, owner, def: SKELETON_DEF, kind: SKELETON }));
  const world = new World(parseMap(OPEN.join('\n')), slots, { helpers });
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) world.step(new Map());
  };
  const put = (id: number, x: number, z: number) => Object.assign(world.all[id], { x, z });
  world.players.forEach((u, i) => put(u.id, i % 2 ? 8 : -8, i < 2 ? -6 : 6));
  /** One of the first, in the middle or somewhere else. */
  const trap = (x = 0, z = 0) => world.setTrap(world.players[0], { x, z }, effect);
  return { world, run, put, trap, all: world.players };
}

describe('traps', () => {
  it('come from the special: at his feet, or where he aims', () => {
    for (const [aim, reach, x] of [[null, 0, 0], [{ x: 1, z: 0 }, 0, 0], [{ x: 1, z: 0 }, 0.5, 2], [{ x: 1, z: 0 }, 1, 4]] as const) {
      const { world, put, all } = stage(1, 2);
      put(0, 0, 0);
      all[0].superCharge = 1;
      world.step(new Map([[0, { move: { x: 0, z: 0 }, aim, reach, attack: false, skill: true }]]));
      for (let i = 0; i < 10; i++) world.step(new Map());
      expect(world.traps).toHaveLength(1);
      expect(world.traps[0]).toMatchObject({ owner: 0, team: 1, x, z: 0 });
      expect(all[0].superCharge).toBe(0);
    }
  });

  it('never go into a rock, a wall or out of the arena, but to the nearest free place', () => {
    const map = parseMap(arena01);
    const { solids } = new World(map, [{ team: 1, def: trapper }]);
    const r = trapper.radius;
    const isIn = ({ x, z }: Vec2, by = r) => solids.some((s) => Math.hypot(Math.max(0, Math.abs(x - s.x) - s.hx), Math.max(0, Math.abs(z - s.z) - s.hz)) < by);
    for (let x = -map.halfWidth - 3; x <= map.halfWidth + 3; x += 0.37) {
      for (let z = -map.halfDepth - 3; z <= map.halfDepth + 3; z += 0.37) {
        const spot = trapSpot({ x, z }, r, map, solids);
        expect(isIn(spot, r - 0.02)).toBe(false);
        expect(Math.abs(spot.x) < map.halfWidth - 2 && Math.abs(spot.z) < map.halfDepth - 2).toBe(true);
        if (!isIn({ x, z }) && Math.abs(x) < map.halfWidth - 2.5 && Math.abs(z) < map.halfDepth - 2.5) expect(spot).toEqual({ x, z });
      }
    }
    // Just inside the side of a rock: out on that side, not further.
    const { x, z } = map.rocks[0];
    const near = trapSpot({ x: x + 0.9, z }, r, { ...map }, [{ x, z, hx: 1, hz: 1 }]);
    expect(near.x - x).toBeGreaterThan(1.4);
    expect(Math.hypot(near.x - x - 0.9, near.z - z)).toBeLessThan(0.75);
  });

  it('explode once after a second: damage, then poison and slow', () => {
    const { world, run, put, trap, all } = stage(1, 2, 1);
    trap();
    put(1, 0, 0);
    run(effect.arm - 0.1);
    expect(all[1].status.kinds).toEqual([]);
    run(0.15);
    expect(all[1].status.has('poison') && all[1].status.has('slow')).toBe(true);
    expect(all[1].status.moveRate).toBeCloseTo(1 - slow.amount);
    expect(world.traps).toHaveLength(0);
    run(slow.time);
    expect(all[1].status.moveRate).toBe(1);
    run(3);
    const total = effect.damage + poison.amount * poison.time;
    expect(trapper.hp - all[1].hp).toBeCloseTo(total);
    expect(world.scores[0].damage).toBeCloseTo(total);
    // Poison charges nothing.
    expect(all[0].superCharge).toBe(0);
  });

  it('hurt every enemy within the explosion, and tell who', () => {
    const { world, put, trap } = stage(1, 2, 3, 1, 4);
    trap();
    for (let i = 0; i < 31; i++) world.step(new Map());
    put(1, 0.5, 0);
    put(2, -effect.blast + 0.2, 0);
    put(3, 0, effect.radius);
    put(4, 0, effect.blast + 0.5);
    const blast = world.step(new Map()).filter((e) => e.type === 'trapBlast');
    expect(blast).toEqual([{ type: 'trapBlast', unit: 0, at: { x: 0, z: 0 }, radius: effect.blast, caught: [1, 2] }]);
    expect(world.players.map((u) => trapper.hp - u.hp)).toEqual([0, effect.damage, effect.damage, 0, 0]);
    expect(world.players.map((u) => u.status.has('poison') && u.status.has('slow'))).toEqual([false, true, true, false, false]);
  });

  it('are gone without a bang after their time', () => {
    const { world, run, put, trap, all } = stage(1, 2);
    trap();
    run(effect.lasts - 0.1);
    expect(world.traps).toHaveLength(1);
    run(0.2);
    expect(world.traps).toHaveLength(0);
    put(1, 0, 0);
    run(1);
    expect(all[1].hp).toBe(trapper.hp);
  });

  it('do nothing to their own team, and stay', () => {
    const { world, run, put, trap } = stage(1, 2, 1);
    trap();
    put(2, 0, 0);
    run(2);
    expect(world.traps).toHaveLength(1);
  });

  it('are set off by someone with a shield, who is spared, while others are not', () => {
    const shields: ((u: Unit) => void)[] = [(u) => u.protect(), (u) => u.addStatus(CHAMPIONS.tank.skill.effect.statuses[0])];
    for (const shield of shields) {
      const { world, put, trap, all } = stage(1, 2, 3);
      trap();
      for (let i = 0; i < 31; i++) world.step(new Map());
      put(1, 0, 0);
      put(2, 2, 0);
      shield(all[1]);
      const events = world.step(new Map());
      expect(events.filter((e) => e.type === 'trapBlast')).toMatchObject([{ caught: [2] }]);
      expect(events).toContainEqual({ type: 'hit', unit: 1, amount: 0 });
      expect(world.traps).toHaveLength(0);
      for (let i = 0; i < 90; i++) world.step(new Map());
      expect(all[1].hp).toBe(trapper.hp);
      expect(all[2].hp).toBeLessThan(trapper.hp - effect.damage);
    }
  });

  it('are at most four for each, the oldest goes', () => {
    const { world, trap } = stage(1, 2);
    for (let i = 0; i < effect.most + 1; i++) trap(i - 2, 3);
    world.setTrap(world.players[1], world.players[1], effect);
    expect(world.traps.map((t) => [t.owner, t.x])).toEqual([[0, -1], [0, 0], [0, 1], [0, 2], [1, 8]]);
  });

  it('are set off by skeletons, whose death by poison charges nothing', () => {
    const { world, run, trap, all } = stage(1, 2);
    trap();
    const helper = raise(world, all[1])!;
    Object.assign(helper, { x: 0, z: 0 });
    // A new one has a shield: it sets off the first, and lives.
    helper.addStatus({ kind: 'shield', time: 1.5, amount: 1 });
    run(1.2);
    expect(world.traps).toHaveLength(0);
    expect(helper.alive).toBe(true);
    trap();
    Object.assign(helper, { x: 0, z: 0 });
    run(2.5);
    expect(world.traps).toHaveLength(0);
    expect(helper.alive).toBe(false);
    expect(all[0].superCharge).toBe(0);
  });

  it('are destroyed by meteors and barrels, not by circles that heal', () => {
    const { world, run, trap } = stage(1, 2);
    trap();
    trap(3, 0);
    const area = { x: 0, z: 0, radius: 2, left: 0.1, damage: 60, breaksCover: false };
    world.mark({ ...area, kind: 'heal', field: { team: 2, heal: 1, damage: 1 } });
    run(0.5);
    expect(world.traps).toHaveLength(2);
    world.mark({ ...area, kind: 'blast' });
    run(0.5);
    expect(world.traps.map((t) => t.x)).toEqual([3]);
  });

  it('are seen by enemies only while they are put, by their own team always', () => {
    const { world, run, put, trap } = stage(1, 2);
    trap();
    const [t] = world.traps;
    const seen = () => [1, 2].map((team) => seesTrap(team, t, world.units));
    expect(seen()).toEqual([true, true]);
    // In a bush only from near.
    t.inBush = true;
    expect(seen()).toEqual([true, false]);
    put(1, REVEAL_DISTANCE - 0.1, 0);
    expect(seen()).toEqual([true, true]);
    t.inBush = false;
    run(effect.arm - 0.1);
    expect(seen()).toEqual([true, true]);
    run(0.15);
    expect(world.traps).toHaveLength(1);
    expect(seen()).toEqual([true, false]);
  });

  it('give the kill to their owner, also after his death', () => {
    const { world, run, put, trap, all } = stage(1, 2, 3);
    trap();
    run(1.1);
    world.damage(all[0], 1e9);
    all[1].hp = 10;
    put(1, 0, 0);
    run(2);
    expect(all[1].alive).toBe(false);
    expect(world.scores[0].kills).toBe(1);
  });
});

describe('bots with traps', () => {
  it('put them, and step on those of others', () => {
    let [put, used] = [0, 0];
    for (let seed = 1; seed <= 4; seed++) {
      const match = new Match(parseMap(arena01), { teams: [1, 1, 1, 1], bots: Array(4).fill(['trapper']) }, [], seed);
      const seen = new Set<number>();
      for (let i = 0; i < 60 / STEP && !match.world.over; i++) {
        const events = match.step(new Map());
        for (const t of match.world.traps) seen.add(t.id);
        used += events.filter((e) => e.type === 'status' && e.kind === 'poison').length;
      }
      put += seen.size;
    }
    expect(put).toBeGreaterThan(8);
    expect(used).toBeGreaterThan(3);
  });
});

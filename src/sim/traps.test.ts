import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { TRAP_SEEN } from '../data/rules';
import type { UnitDef } from '../data/types';
import { parseMap } from './map';
import { Match } from './match';
import { raise } from './necromancers';
import { seesTrap } from './targeting';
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
  /** One in the middle, put by the first, who then goes back. */
  const trap = (x = 0, z = 0) => {
    const [me] = world.players;
    const { x: oldX, z: oldZ } = me;
    put(0, x, z);
    world.setTrap(me, effect);
    put(0, oldX, oldZ);
  };
  return { world, run, put, trap, all: world.players };
}

describe('traps', () => {
  it('come from the special, where the unit stands', () => {
    const { world, all } = stage(1, 2);
    all[0].superCharge = 1;
    world.step(new Map([[0, { move: { x: 0, z: 0 }, aim: null, reach: 0, attack: false, skill: true }]]));
    for (let i = 0; i < 10; i++) world.step(new Map());
    expect(world.traps).toHaveLength(1);
    expect(world.traps[0]).toMatchObject({ owner: 0, team: 1, x: all[0].x, z: all[0].z });
    expect(all[0].superCharge).toBe(0);
  });

  it('work after a second, once, for the first enemy only', () => {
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
    expect(trapper.hp - all[1].hp).toBeCloseTo(poison.amount * poison.time);
    expect(world.scores[0].damage).toBeCloseTo(poison.amount * poison.time);
    // Poison charges nothing.
    expect(all[0].superCharge).toBe(0);
  });

  it('do nothing to their own team, or to someone under a spawn shield, and stay', () => {
    const { world, run, put, trap, all } = stage(1, 2, 1);
    trap();
    put(2, 0, 0);
    run(2);
    expect(world.traps).toHaveLength(1);
    put(2, 8, 6);
    put(1, 0, 0);
    all[1].protect();
    run(2);
    expect(world.traps).toHaveLength(1);
    expect(all[1].hp).toBe(trapper.hp);
    run(1.2);
    expect(world.traps).toHaveLength(0);
  });

  it('are at most four for each, the oldest goes', () => {
    const { world, trap } = stage(1, 2);
    for (let i = 0; i < effect.most + 1; i++) trap(i - 2, 3);
    world.setTrap(world.players[1], effect);
    expect(world.traps.map((t) => [t.owner, t.x])).toEqual([[0, -1], [0, 0], [0, 1], [0, 2], [1, 8]]);
  });

  it('are set off by skeletons, whose death by poison charges nothing', () => {
    const { world, run, trap, all } = stage(1, 2);
    trap();
    const helper = raise(world, all[1])!;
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

  it('are seen by enemies only from near, by their own team always', () => {
    const { world, put, trap } = stage(1, 2);
    trap();
    const [t] = world.traps;
    expect(seesTrap(1, t, world.units)).toBe(true);
    put(1, TRAP_SEEN + 0.1, 0);
    expect(seesTrap(2, t, world.units)).toBe(false);
    put(1, TRAP_SEEN - 0.1, 0);
    expect(seesTrap(2, t, world.units)).toBe(true);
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

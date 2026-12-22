import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { GUARD, SKELETON, SKELETON_DEF } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from './map';
import { necromancers } from './necromancers';
import { SkeletonBrain } from './skeletonBrain';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP, World } from './world';

const OPEN = ['XXXXXXXXXXXXX', ...Array<string>(9).fill('X...........X'), 'X.....1.....X', ...Array<string>(6).fill('X...........X'), 'X.....22....X', 'XXXXXXXXXXXXX'];
const put = (unit: Unit, x: number, z: number) => void Object.assign(unit, { x, z });

/** Player 0 with skeletons, against others that stand still. */
function stage(rows = OPEN, count = 1, enemies = 1) {
  const slots = [{ team: 1, def: CHAMPIONS.archer }, ...Array.from({ length: enemies }, () => ({ team: 2, def: CHAMPIONS.tank }))];
  const world = new World(parseMap(rows.join('\n')), slots, { helpers: Array(count).fill({ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }) });
  const [me, enemy, other] = world.players;
  const guards = Array.from({ length: count }, () => world.summon(me)!);
  const brains = guards.map((g) => new SkeletonBrain(g.id));
  const run = (seconds: number, each: () => void = () => {}, mine: Intent = IDLE) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      world.step(new Map([[me.id, mine], ...brains.map((b): [number, Intent] => [b.unitId, b.think(world)])]));
      each();
    }
  };
  return { world, run, me, enemy, other, guards };
}
const gap = (a: Unit, b: Unit) => Math.hypot(a.x - b.x, a.z - b.z);

describe('SkeletonBrain', () => {
  it('attacks an enemy near its player, once per second', () => {
    const { run, me, enemy, guards } = stage();
    put(me, 0, 0);
    put(guards[0], 0, 1);
    put(enemy, 0, 6);
    run(4);
    const { damage } = SKELETON_DEF.basic;
    const hits = (enemy.def.hp - enemy.hp) / damage;
    expect(hits).toBeGreaterThanOrEqual(2);
    expect(hits).toBeLessThanOrEqual(4);
    const { chargeHits, specialHitCharge } = me.def.skill!;
    expect(me.superCharge).toBeCloseTo((hits * specialHitCharge) / chargeHits);
  });

  it('takes the weakest of them, not the nearest', () => {
    const { run, me, enemy, other, guards } = stage(OPEN, 1, 2);
    put(me, 0, 0);
    put(guards[0], 0, 1);
    put(enemy, 3, 3);
    put(other, -6, 5);
    other.hp = 60;
    run(3);
    expect(enemy.hp).toBe(enemy.def.hp);
    expect(other.hp).toBeLessThan(60);
  });

  it('leaves enemies alone that are far from its player, and comes back', () => {
    const { run, me, enemy, guards } = stage();
    put(me, 0, -10);
    put(guards[0], 0, 0);
    put(enemy, 0, 2);
    run(3);
    expect(enemy.hp).toBe(enemy.def.hp);
    expect(gap(guards[0], me)).toBeLessThanOrEqual(GUARD.wander + 1);
  });

  it('never goes further from a living player than its distance', () => {
    const { run, me, enemy, guards } = stage(OPEN, 3);
    put(me, 0, -8);
    guards.forEach((g, i) => put(g, i - 1, -7));
    put(enemy, 0, -4);
    // The enemy runs away slowly and is followed only so far.
    run(6, () => {
      enemy.z = Math.min(12, enemy.z + 0.08);
      for (const g of guards) expect(gap(g, me)).toBeLessThan(GUARD.distance + SKELETON_DEF.basic.range);
    });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    for (const g of guards) expect(gap(g, me)).toBeLessThan(GUARD.wander + 1);
  });

  it('hunts across the map once its player is dead, also around rocks', () => {
    const rows = ['XXXXXXXXXXX', 'X....2....X', 'X.........X', 'X..#####..X', 'X..#...#..X', 'X..#...#..X', 'X....1....X', 'XXXXXXXXXXX'];
    const { world, run, me, enemy, guards } = stage(rows, 2);
    world.damage(me, 1e9);
    run(7);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    expect(guards.every((g) => gap(g, enemy) < 3)).toBe(true);
  });

  it('does the same whether an enemy is in a bush or not there', () => {
    const rows = ['XXXXXXXXXXXXX', 'X.....2.....X', 'X...........X', 'X....BBB....X', 'X...........X', 'X...........X', 'X.....1.....X', 'XXXXXXXXXXXXX'];
    const play = (there: boolean, dead: boolean) => {
      const { world, run, me, enemy, guards } = stage(rows, 1);
      // Not where it walks through.
      put(enemy, 2, -1);
      if (!there) world.units.splice(world.units.indexOf(enemy), 1);
      if (dead) world.damage(me, 1e9);
      // From now on it counts as being in the bush.
      world.step(new Map());
      const way: number[] = [];
      run(1, () => way.push(guards[0].x, guards[0].z));
      return way;
    };
    for (const dead of [false, true]) expect(play(true, dead)).toEqual(play(false, dead));
  });

  it('waits in the bush with its player', () => {
    const rows = ['XXXXXXXXXXXXX', 'X.....2.....X', ...Array<string>(8).fill('X...........X'), 'X....BBB....X', 'X....BBB....X', 'X.....1.....X', 'XXXXXXXXXXXXX'];
    const { world, run, me, guards } = stage(rows, 3);
    const [tile] = world.map.bushes[0].tiles;
    put(me, tile.x, tile.z);
    run(4);
    expect(guards.map((g) => g.bush === me.bush)).toEqual([true, true, true]);
    const before = guards.map((g) => [g.x, g.z]);
    run(2);
    expect(guards.map((g) => [g.x, g.z])).toEqual(before);
  });

  it('runs out of a circle on the floor, and does not walk into one', () => {
    for (const ahead of [0, 4]) {
      const { world, run, me, enemy, guards } = stage();
      put(me, 0, 0);
      put(guards[0], 0, 1);
      put(enemy, 0, 9);
      world.mark({ kind: 'meteor', x: 0, z: 1 + ahead, radius: 2, left: 1.5, damage: 60, breaksCover: false });
      run(1.6);
      expect(guards[0].alive, `${ahead} ahead`).toBe(true);
    }
  });

  it('follows a player who runs, and is never left behind for good', () => {
    const { run, me, enemy, guards } = stage(OPEN, 3);
    enemy.hp = 0;
    put(me, -9, -8);
    const go = (x: number, z: number, seconds: number) => run(seconds, () => {}, { ...IDLE, move: { x, z } });
    go(1, 0, 3);
    go(0, 1, 3);
    go(-1, 0, 3);
    run(2);
    for (const g of guards) expect(gap(g, me)).toBeLessThan(GUARD.wander + 1);
  });

  it('is spread out behind a player who runs, and not in their way when they turn around', () => {
    const { run, me, enemy, guards } = stage(OPEN, 3);
    enemy.hp = 0;
    put(me, 0, -11);
    guards.forEach((g, i) => put(g, i - 1, -12.5));
    const go = (z: number, seconds: number) => run(seconds, () => {}, { ...IDLE, move: { x: 0, z } });
    go(1, 3);
    const across = guards.map((g) => g.x - me.x).sort((a, b) => a - b);
    expect(across[2] - across[0]).toBeGreaterThan(2);
    for (const g of guards) expect(g.z).toBeLessThan(me.z);
    const from = me.z;
    go(-1, 2);
    // They do not slow him down.
    expect(from - me.z).toBeCloseTo(2 * me.def.speed);
  });

  it('steps out of the way of its player, also in a fight', () => {
    for (const fighting of [false, true]) {
      const { run, me, enemy, guards } = stage(OPEN, 3);
      put(me, 0, -10);
      guards.forEach((g, i) => put(g, (i - 1) * 0.95, -7.5));
      if (fighting) put(enemy, 0, 0);
      else enemy.hp = 0;
      const from = me.z;
      const before = guards.map((g) => Math.abs(g.x));
      run(1.2, () => {}, { ...IDLE, move: { x: 0, z: 1 } });
      expect(me.z - from, fighting ? 'fighting' : 'alone').toBeCloseTo(1.2 * me.def.speed);
      expect(guards.filter((g, i) => Math.abs(g.x) > before[i] + 0.3).length).toBeGreaterThan(1);
    }
  });

  it('does not stay inside a player who stands still', () => {
    const { run, me, enemy, guards } = stage(OPEN, 3);
    enemy.hp = 0;
    put(me, 0, 0);
    guards.forEach((g, i) => put(g, 0.2 * i, 0.1));
    run(2.5);
    for (const g of guards) expect(gap(g, me)).toBeGreaterThan(me.def.radius + g.def.radius - 0.1);
  });

  it('wanders close around a player who stands, with stops, and never all at once', () => {
    const { run, me, enemy, guards } = stage(OPEN, 3);
    enemy.hp = 0;
    put(me, 0, 0);
    run(4);
    const home = { x: me.x, z: me.z };
    const walked = guards.map(() => 0);
    const last = guards.map((g) => ({ x: g.x, z: g.z }));
    let steps = 0;
    run(40, () => {
      steps++;
      let moving = 0;
      guards.forEach((g, i) => {
        if (g.gait !== 0) moving++;
        walked[i] += Math.hypot(g.x - last[i].x, g.z - last[i].z);
        last[i] = { x: g.x, z: g.z };
        expect(gap(g, me)).toBeLessThan(GUARD.wander + 0.7);
      });
      expect(moving).toBeLessThan(3);
    });
    expect(me).toMatchObject(home);
    for (const w of walked) {
      expect(w).toBeGreaterThan(6);
      expect(w).toBeLessThan(steps * STEP * SKELETON_DEF.speed * GUARD.pace * 0.7);
    }
  });

  describe('and boxes', () => {
    const crate = (explosive: boolean) => ({ type: 'crate' as const, crate: { id: 50, x: 4, z: 0, hx: 0.75, hz: 0.75, hits: 0, explosive, lit: false } });
    const at = (explosive = false) => {
      const world = new World(parseMap(OPEN.join('\n')), [{ team: 1, def: CHAMPIONS.archer }, { team: 2, def: CHAMPIONS.tank }], { boxes: true, helpers: Array(2).fill({ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }) });
      const [me, enemy] = world.players;
      const guards = [world.summon(me)!, world.summon(me)!];
      const brains = guards.map((g) => new SkeletonBrain(g.id));
      const run = (seconds: number, mine: Intent = IDLE) => {
        for (let i = 0; i < Math.round(seconds / STEP); i++) {
          world.step(new Map([[me.id, mine], ...brains.map((b): [number, Intent] => [b.unitId, b.think(world)])]));
        }
      };
      world.change(crate(explosive));
      put(me, 0, 0);
      guards.forEach((g, i) => put(g, 0, i ? 1.5 : -1.5));
      put(enemy, 0, 13);
      return { world, me, enemy, guards, run, box: () => world.arena.crates.find((c) => c.id === 50) };
    };
    const SHOOT: Intent = { ...IDLE, aim: { x: 1, z: 0 }, attack: true };

    it('helps with one that its player hits, but never starts one', () => {
      const { run, box, world } = at();
      run(5);
      expect(box()!.hits).toBe(0);
      run(0.1, SHOOT);
      run(4);
      expect(box()).toBeUndefined();
      // Nobody but a player takes what was in it.
      expect(world.arena.drops).toHaveLength(1);
      run(3);
      expect(world.arena.drops).toHaveLength(1);
    });

    it('leaves it for an enemy', () => {
      const { run, box, enemy, guards } = at();
      run(0.1, SHOOT);
      put(enemy, 0, 6);
      run(4);
      expect(enemy.hp).toBeLessThan(enemy.def.hp);
      expect(guards.every((g) => gap(g, enemy) < 3)).toBe(true);
      expect(box()!.hits).toBeLessThanOrEqual(1);
    });

    it('never hits a barrel, and moves away from one that is about to explode', () => {
      const { run, box, me, world, guards } = at(true);
      run(0.1, SHOOT);
      run(3);
      expect(box()!.hits).toBe(1);
      world.change({ type: 'crateHit', crate: 50, hits: 2, at: { x: 4, z: 0 } });
      guards.forEach((g, i) => put(g, 1.8, i ? 1.5 : -1.5));
      run(2);
      for (const g of guards) expect(Math.hypot(g.x - 4, g.z)).toBeGreaterThan(3);
      expect(box()!.hits).toBe(2);
      expect(me.box).toBeNull();
    });
  });

  /** Whole matches of bots, everyone with 3 skeletons. */
  it('never gets stuck and does not shake in whole matches', { timeout: 60_000 }, () => {
    const map = parseMap(arena01);
    for (const teams of [[1, 1], [1, 1, 1, 1], [3, 3]]) {
      for (let seed = 1; seed <= 5; seed++) {
        const match = necromancers(map, teams, seed, { meteors: true });
        const { world } = match;
        const track = new Map<number, { x: number; z: number; still: number; last: Intent['move'] | null; side: number; swings: number[] }>();
        for (let t = 0; !world.over && t < 90; t += STEP) {
          match.step(new Map(), (id, { move }) => {
            const u = world.all[id];
            if (u.kind.player) return;
            let k = track.get(id);
            if (!k) track.set(id, (k = { x: u.x, z: u.z, still: 0, last: null, side: 0, swings: [] }));
            const wants = u.alive && u.status.canAct && Math.hypot(move.x, move.z) > 0.5;
            if (!wants || gap(u, k as unknown as Unit) > 0.5) Object.assign(k, { x: u.x, z: u.z, still: 0 });
            else k.still += STEP;
            const where = `${teams.join(' v ')}, seed ${seed}, unit ${id}, ${t.toFixed(1)} s`;
            expect(k.still, `stuck: ${where}`).toBeLessThan(4);
            if (!wants) return;
            const turn = k.last ? Math.atan2(k.last.x * move.z - k.last.z * move.x, k.last.x * move.x + k.last.z * move.z) : 0;
            k.last = move;
            if (Math.abs(turn) < Math.PI / 18) return;
            if (Math.sign(turn) === -k.side) k.swings = [...k.swings.filter((s) => s > t - 1), t];
            k.side = Math.sign(turn);
            expect(k.swings.length, `shakes: ${where}`).toBeLessThanOrEqual(7);
          });
        }
      }
    }
  });
});

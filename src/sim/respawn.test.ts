import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { RESPAWN, SPAWN_SHIELD } from '../data/rules';
import { parseMap } from './map';
import { Match } from './match';
import { IDLE, type Intent, type Unit } from './unit';
import { respawnWait, STEP, World, type SimEvent } from './world';

const OPEN = ['XXXXXXXXX', 'X...22..X', 'X.......X', 'X.......X', 'X.......X', 'X...11..X', 'XXXXXXXXX'];
const RIGHT = { x: 1, z: 0 };

function pairs(rows = OPEN) {
  const world = new World(parseMap(rows.join('\n')), [1, 1, 2, 2].map((team) => ({ team, def: CHAMPIONS.archer })));
  const run = (seconds: number, intents: Map<number, Intent> = new Map()) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(intents));
    return events;
  };
  const kill = (unit: Unit) => world.damage(unit, 1e9);
  return { world, run, kill, all: [...world.units] };
}

describe('respawn', () => {
  it('brings a dead player back after the delay, beside the living team mate', () => {
    const { world, run, kill, all } = pairs();
    const [me, mate] = all;
    me.superCharge = 0.5;
    kill(me);
    expect(run(RESPAWN.delay[2] - 0.2).some((e) => e.type === 'respawn')).toBe(false);
    expect(world.units).not.toContain(me);
    expect(run(0.3).filter((e) => e.type === 'respawn')).toEqual([{ type: 'respawn', unit: me.id }]);
    expect(world.units).toContain(me);
    expect(me).toMatchObject({ hp: me.def.hp, superCharge: 0, deadTime: 0 });
    expect(Math.hypot(me.x - mate.x, me.z - mate.z)).toBeLessThan(RESPAWN.distance + 0.1);
    expect(me.status.has('spawnShield')).toBe(true);
  });

  it('takes longer the later in the match someone dies', () => {
    expect([0, 59.9, 60, 119.9, 120, 900].map((time) => respawnWait(2, time))).toEqual([10, 10, 15, 15, 20, 20]);
    expect([0, 59.9, 60, 119.9, 120, 900].map((time) => respawnWait(3, time))).toEqual([15, 15, 20, 20, 25, 25]);
  });

  it('counts the time from the end of the count, and keeps the wait of who is dead already', () => {
    const world = new World(parseMap(OPEN.join('\n')), [1, 1, 2, 2].map((team) => ({ team, def: CHAMPIONS.archer })), { countdown: 3 });
    const [early, , late] = world.players;
    const run = (seconds: number) => Array.from({ length: Math.round(seconds / STEP) }, () => world.step(new Map())).flat();
    run(3 + 59);
    world.damage(early, 1e9);
    expect(run(2)).toContainEqual(expect.objectContaining({ type: 'death', unit: early.id, wait: 10 }));
    world.damage(late, 1e9);
    expect(run(7.9).some((e) => e.type === 'respawn')).toBe(false);
    expect(run(0.2).filter((e) => e.type === 'respawn')).toEqual([{ type: 'respawn', unit: early.id }]);
    expect(late.respawnDelay).toBe(15);
    expect(run(6.8).some((e) => e.type === 'respawn')).toBe(false);
    expect(run(0.2).filter((e) => e.type === 'respawn')).toEqual([{ type: 'respawn', unit: late.id }]);
  });

  it('marks the place 2 s before, for all to see, and the place does not move', () => {
    const { world, run, kill, all } = pairs();
    const [me, mate, , enemy] = all;
    const walk = new Map([[mate.id, { ...IDLE, move: { x: 0, z: -1 } }]]);
    kill(me);
    expect(run(RESPAWN.delay[2] - RESPAWN.telegraph - 0.1).some((e) => e.type === 'respawnSoon')).toBe(false);
    const marks = run(0.2).filter((e) => e.type === 'respawnSoon');
    expect(marks).toMatchObject([{ unit: me.id, team: 1 }]);
    const { at } = marks[0];
    expect(Math.hypot(at.x - mate.x, at.z - mate.z)).toBeCloseTo(RESPAWN.distance);
    // The mate runs away, and an enemy stands on the mark.
    Object.assign(enemy, at);
    const events = run(RESPAWN.telegraph - 0.2, walk);
    expect(Math.hypot(at.x - mate.x, at.z - mate.z)).toBeGreaterThan(RESPAWN.distance + 2);
    expect(events.some((e) => e.type === 'respawnSoon' || e.type === 'respawn')).toBe(false);
    for (let i = 0; i < 10 && !me.alive; i++) world.step(walk);
    expect(me).toMatchObject({ ...at, hp: me.def.hp });
  });

  it('still brings the player back to the mark if that mate falls but another lives', () => {
    const rows = ['XXXXXXXXX', 'X..222..X', 'X.......X', 'X.......X', 'X.......X', 'X..111..X', 'XXXXXXXXX'];
    const world = new World(parseMap(rows.join('\n')), [1, 1, 1, 2].map((team) => ({ team, def: CHAMPIONS.archer })));
    const [a, b] = [...world.units];
    const events: SimEvent[] = [];
    const run = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(new Map()));
    };
    // Three of them, so it takes longer than for two.
    world.damage(a, 1e9);
    run(RESPAWN.delay[3] - RESPAWN.telegraph - 0.1);
    expect(events.some((e) => e.type === 'respawnSoon')).toBe(false);
    run(RESPAWN.telegraph / 2 + 0.1);
    world.damage(b, 1e9);
    run(1.1);
    const mark = events.find((e) => e.type === 'respawnSoon');
    expect(a.alive).toBe(true);
    expect(Math.hypot(a.x - mark!.at.x, a.z - mark!.at.z)).toBeLessThan(0.1);
  });

  it('brings a marked player back even if the last mate falls, and the team plays on', () => {
    const { world, run, kill, all } = pairs();
    const [me, mate] = all;
    kill(me);
    const mark = run(RESPAWN.delay[2] - RESPAWN.telegraph / 2).find((e) => e.type === 'respawnSoon')!;
    kill(mate);
    run(0.3);
    expect([me.alive, mate.alive]).toEqual([false, false]);
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['playing', 'playing']);
    run(0.3);
    expect(me.alive).toBe(true);
    expect(Math.hypot(me.x - mark.at.x, me.z - mark.at.z)).toBeLessThan(0.1);
    // The mate then comes back beside the one who was saved.
    expect(run(RESPAWN.delay[2]).filter((e) => e.type === 'respawn')).toEqual([{ type: 'respawn', unit: mate.id }]);
    expect(world.resultFor(1)).toBe('playing');
  });

  it('puts the team out if the one who came back falls before the mate is marked', () => {
    const { world, run, kill, all } = pairs();
    kill(all[0]);
    run(RESPAWN.delay[2] - RESPAWN.telegraph / 2);
    kill(all[1]);
    run(2);
    all[0].status.clear();
    kill(all[0]);
    run(0.1);
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['lost', 'won']);
    expect(run(2 * RESPAWN.delay[2]).some((e) => e.type === 'respawn')).toBe(false);
  });

  it('decides nothing while both teams only have a mark', () => {
    const { world, run, kill, all } = pairs();
    kill(all[0]);
    kill(all[2]);
    run(RESPAWN.delay[2] - RESPAWN.telegraph / 2);
    kill(all[1]);
    kill(all[3]);
    run(0.3);
    expect(world.over).toBe(false);
    run(1);
    expect([all[0].alive, all[2].alive]).toEqual([true, true]);
  });

  it('puts a team out when all of it is dead at the same time, and nobody comes back', () => {
    const { world, run, kill, all } = pairs();
    kill(all[0]);
    run(5);
    expect(world.resultFor(1)).toBe('playing');
    kill(all[1]);
    run(0.1);
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['lost', 'won']);
    expect(run(2 * RESPAWN.delay[2]).some((e) => e.type === 'respawn')).toBe(false);
  });

  it('saves the team if one is back before the other falls', () => {
    const { world, run, kill, all } = pairs();
    kill(all[0]);
    run(RESPAWN.delay[2] + 0.1);
    kill(all[1]);
    run(RESPAWN.delay[2] + 0.1);
    expect(world.resultFor(1)).toBe('playing');
    expect(world.units).toHaveLength(4);
  });

  it('does not exist in a free-for-all', () => {
    const { world, run, kill, all } = (() => {
      const w = new World(parseMap(['XXXXX', 'X1.2X', 'X...X', 'X3..X', 'XXXXX'].join('\n')), [1, 2, 3].map((team) => ({ team, def: CHAMPIONS.archer })));
      return { world: w, run: (s: number) => Array.from({ length: s / STEP }, () => w.step(new Map())).flat(), kill: (u: Unit) => w.damage(u, 1e9), all: [...w.units] };
    })();
    kill(all[0]);
    expect(run(15).some((e) => e.type === 'respawn')).toBe(false);
    expect(world.places.get(1)).toBe(3);
  });

  it('never puts anyone into a wall or a rock', () => {
    const map = parseMap(arena01);
    const world = new World(map, [1, 1, 2].map((team) => ({ team, def: CHAMPIONS.tank })));
    const [me, mate] = world.units;
    for (let i = 0; i < 40; i++) {
      // Runs into every corner it can find.
      const a = i * 2.4;
      const move = new Map([[mate.id, { ...IDLE, move: { x: Math.cos(a), z: Math.sin(a) } }]]);
      me.status.clear();
      world.damage(me, 1e9);
      const steps = (me.respawnDelay + 0.1) / STEP;
      for (let s = 0; s < steps; s++) world.step(move);
      expect(me.alive).toBe(true);
      const r = me.def.radius - 0.01;
      const inside = world.solids.some((b) => Math.abs(me.x - b.x) < b.hx + r * 0.7 && Math.abs(me.z - b.z) < b.hz + r * 0.7);
      expect(inside, `${me.x.toFixed(1)}, ${me.z.toFixed(1)}`).toBe(false);
    }
  });
});

describe('spawn shield', () => {
  const protectedPair = () => {
    const rig = pairs();
    for (const u of rig.all) u.protect();
    return rig;
  };

  it('is there for everyone at the start of a match, bots too', () => {
    const match = new Match(parseMap(arena01), { teams: [2, 2] }, [{ team: 1, champion: 'tank' }], 1);
    expect(match.world.units.every((u) => u.status.has('spawnShield'))).toBe(true);
  });

  it('blocks damage and stuns for its time, then ends', () => {
    const { world, run, all } = protectedPair();
    const [me] = all;
    run(SPAWN_SHIELD - 0.1);
    world.damage(me, 50);
    world.applyStatus(me, { kind: 'stun', time: 1 });
    expect(me.hp).toBe(me.def.hp);
    expect(me.status.has('stun')).toBe(false);
    run(0.2);
    world.damage(me, 50);
    expect(me.hp).toBe(me.def.hp - 50);
  });

  it('ends at once with an attack or the special, but not with running', () => {
    for (const use of ['attack', 'skill'] as const) {
      const { run, all } = protectedPair();
      const [me, mate] = all;
      me.superCharge = 1;
      run(STEP, new Map([[me.id, { ...IDLE, aim: RIGHT, [use]: true }], [mate.id, { ...IDLE, move: RIGHT }]]));
      expect(me.status.has('spawnShield'), use).toBe(false);
      expect(mate.status.has('spawnShield')).toBe(true);
    }
  });

  it('is not wasted on by bots, which wait until it is over', () => {
    const match = new Match(parseMap(OPEN.join('\n')), { teams: [1, 1] }, [], 3);
    const events: SimEvent[] = [];
    for (let i = 0; i < (SPAWN_SHIELD - 0.1) / STEP; i++) events.push(...match.step(new Map()));
    expect(events.some((e) => e.type === 'attack' || e.type === 'skill')).toBe(false);
  });
});

describe('damage', () => {
  it('tells the whole hit, also when less was left, and HP stop at 0', () => {
    const { run, all } = pairs();
    const [me, , enemy] = all;
    Object.assign(enemy, { hp: 4, x: me.x - 4, z: me.z });
    const events = run(1, new Map([[me.id, { ...IDLE, aim: { x: -1, z: 0 }, attack: true }]]));
    expect(enemy.hp).toBe(0);
    expect(events.find((e) => e.type === 'hit')).toEqual({ type: 'hit', unit: enemy.id, amount: me.def.basic.damage });
  });
});

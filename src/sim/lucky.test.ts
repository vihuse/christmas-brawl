import { afterEach, describe, expect, it } from 'vitest';
import { BOXES, LUCKY, type LuckyKind } from '../data/arena';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { Arena } from './arena';
import { parseMap } from './map';
import { Match } from './match';
import { IDLE, type Intent } from './unit';
import { STEP, World, type SimEvent } from './world';

const map = parseMap(arena01);
const UP = { x: 0, z: -1 };
const defaults = structuredClone({ BOXES, LUCKY });
afterEach(() => {
  Object.assign(BOXES, structuredClone(defaults.BOXES));
  Object.assign(LUCKY, structuredClone(defaults.LUCKY));
});

/** Team 1 at the bottom, `middle` above it, team 2 at the top. The next lucky box does what is asked, and comes at once. */
function field(champion: ChampionKey, kind: LuckyKind, middle = ['.', 'o', '.']) {
  Object.assign(BOXES, { normal: { ...BOXES.normal, count: 0 }, barrels: { ...BOXES.barrels, count: 0 }, awayFromUnits: 0 });
  Object.assign(LUCKY, { first: 0, chances: { slow: 0, bigHeads: 0, breaker: 0, specials: 0, [kind]: 1 } });
  const rows = ['2', ...middle, '1'].map((c) => `X.${c}.X`);
  const slots = [1, 2].map((team) => ({ team, def: CHAMPIONS[team === 1 ? champion : 'tank'] }));
  const world = new World(parseMap(['XXXXX', ...rows, 'XXXXX'].join('\n')), slots, { boxes: true, lucky: true });
  const run = (seconds: number, intent: Partial<Intent> = {}) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(new Map([[0, { ...IDLE, ...intent }]])));
    return events;
  };
  const open = () => {
    run(STEP);
    const crate = world.arena.crates.find((c) => c.lucky)!;
    const events: SimEvent[] = [];
    for (let i = 0; i < 300 && world.arena.crates.includes(crate); i++) events.push(...run(STEP, { aim: UP, attack: true }));
    return events.filter((e) => e.type === 'lucky');
  };
  const [me, enemy] = world.units;
  return { world, run, open, me, enemy };
}

describe('the lucky box', () => {
  it('comes at 30 s, near the middle, one at a time, and again 45 s after it broke', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { world } = new Match(map, { teams: [1, 1], lucky: true }, [], seed);
      const lucky = () => world.arena.crates.filter((c) => c.lucky);
      const until = (there: boolean) => {
        let steps = 0;
        while (lucky().length !== (there ? 1 : 0) && steps < 9999) {
          world.step(new Map());
          steps++;
        }
        return steps * STEP;
      };
      expect(until(true)).toBeCloseTo(LUCKY.first, 0);
      expect(Math.hypot(lucky()[0].x, lucky()[0].z)).toBeLessThanOrEqual(LUCKY.near);
      for (let i = 0; i < 60 / STEP; i++) world.step(new Map());
      expect(lucky()).toHaveLength(1);
      // Without a player, as a meteor does it: nobody gets anything.
      world.arena.apply({ type: 'crateGone', crate: lucky()[0].id, at: lucky()[0] });
      expect(until(true)).toBeCloseTo(LUCKY.again, 0);
    }
  });
  it('is not there without its switch, and changes nothing about the other boxes', () => {
    const boxes = (lucky: boolean) => {
      const { world } = new Match(map, { teams: [1, 1], lucky }, [], 3);
      const first = JSON.stringify(world.arena.crates);
      for (let i = 0; i < 40 / STEP; i++) world.step(new Map());
      return { first, lucky: world.arena.crates.filter((c) => c.lucky).length };
    };
    expect(boxes(false).lucky).toBe(0);
    expect(boxes(true)).toEqual({ first: boxes(false).first, lucky: 1 });
  });
  it('needs three hits and says who broke it, and what it does', () => {
    for (const kind of ['slow', 'bigHeads', 'breaker', 'specials'] as const) {
      const events = field('archer', kind).open();
      expect(events).toEqual([{ type: 'lucky', kind, by: 0, left: LUCKY.bigHeads.time }]);
    }
  });
  it('slows all enemies, not the one who broke it', () => {
    const { open, me, enemy } = field('archer', 'slow');
    open();
    expect(enemy.status.moveRate).toBeCloseTo(1 - LUCKY.slow.share);
    expect(me.status.moveRate).toBe(1);
  });
  it('charges the special of everybody', () => {
    const { open, me, enemy } = field('archer', 'specials');
    open();
    expect([me.superCharge, enemy.superCharge]).toEqual([1, 1]);
  });
  it('makes heads big for a while, also for someone who comes back meanwhile', () => {
    const { open, run, world } = field('archer', 'bigHeads');
    open();
    const copy = new Arena(map);
    for (const e of world.arena.saved()) copy.apply(e);
    expect(copy.bigHeads).toBeCloseTo(LUCKY.bigHeads.time, 0);
    run(LUCKY.bigHeads.time + 0.1);
    expect(world.arena.bigHeads).toBe(0);
  });
  it('lets basic attacks break rocks and bushes, one rock per shot, for its time only, and never walls', () => {
    const { open, run, me, world } = field('archer', 'breaker', ['.', '#', '#', 'B', 'o']);
    open();
    expect(world.map.bushes).toHaveLength(1);
    expect(me.status.has('breaker')).toBe(true);
    const walls = world.map.walls.length;
    const rocks = () => world.map.rocks.length;
    const seen = new Set([rocks()]);
    for (let i = 0; i < 150; i++) {
      run(STEP, { aim: UP, attack: true });
      seen.add(rocks());
    }
    expect([...seen]).toEqual([2, 1, 0]);
    expect(world.map.bushes).toHaveLength(0);
    run(LUCKY.breaker.time, { aim: { x: 1, z: 0 }, attack: true });
    expect(world.map.walls).toHaveLength(walls);
    expect(me.status.has('breaker')).toBe(false);
  });
  it('lets a swing break them too', () => {
    const { run, me, world } = field('tank', 'breaker', ['.', '.', '#', 'B']);
    world.applyStatus(me, { kind: 'breaker', time: 9 });
    run(3, { aim: UP, attack: true });
    expect(world.map.bushes).toHaveLength(0);
    run(3, { move: UP, aim: UP, attack: true });
    expect(world.map.rocks).toHaveLength(0);
  });
});

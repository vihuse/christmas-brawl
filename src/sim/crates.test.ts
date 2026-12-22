import { afterEach, describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { CHAMPION_KEYS } from '../data/picks';
import { arena01 } from '../data/maps/arena01';
import { Arena, type Crate } from './arena';
import { crateState } from './crates';
import { parseMap } from './map';
import { Match } from './match';
import { boxInReach } from './targeting';
import { IDLE, type Intent } from './unit';
import { STEP, World, type SimEvent } from './world';

const UP = { x: 0, z: -1 };
const map = parseMap(arena01);
const defaults = structuredClone(BOXES);
afterEach(() => void Object.assign(BOXES, structuredClone(defaults)));

/** Team 1 at the bottom, a box two tiles above it, team 2 at the top. */
function field(champion: ChampionKey, explosive: boolean, middle = ['.', 'o', '.']) {
  Object.assign(BOXES, {
    normal: { ...BOXES.normal, count: explosive ? 0 : 1 },
    barrels: { ...BOXES.barrels, count: explosive ? 1 : 0 },
    awayFromUnits: 0,
  });
  const rows = ['2', ...middle, '1'].map((c) => `X.${c}.X`);
  const slots = [1, 2].map((team) => ({ team, def: CHAMPIONS[team === 1 ? champion : 'tank'] }));
  const world = new World(parseMap(['XXXXX', ...rows, 'XXXXX'].join('\n')), slots, { boxes: true });
  const run = (seconds: number, intent: Partial<Intent> = {}) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(new Map([[0, { ...IDLE, ...intent }]])));
    return events;
  };
  const [me, enemy] = world.units;
  return { world, run, me, enemy, arena: world.arena, crate: world.arena.crates[0] };
}
const only = <T extends SimEvent['type']>(events: SimEvent[], type: T) => events.filter((e) => e.type === type) as Extract<SimEvent, { type: T }>[];

describe('boxes', () => {
  it('stop shots and units, and break after enough bolts', () => {
    const { run, enemy, arena, me } = field('archer', false);
    run(1, { move: UP });
    expect(me.z).toBeGreaterThan(0);
    const events: SimEvent[] = [];
    while (arena.crates.length && events.length < 99) events.push(...run(STEP, { aim: UP, attack: true }));
    expect(only(events, 'crateHit')).toHaveLength(BOXES.normal.hits);
    expect(only(events, 'crateGone')).toHaveLength(1);
    expect(arena.crates).toHaveLength(0);
    expect(me.superCharge).toBe(0);
    expect(arena.solids).not.toContainEqual(expect.objectContaining({ explosive: false }));
    run(6, { aim: UP, attack: true });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
  it('break under swings of the Tank', () => {
    const { run, arena } = field('tank', false);
    run(1, { move: UP });
    run(3, { aim: UP, attack: true });
    expect(arena.crates).toHaveLength(0);
  });
  it('leave something for whoever walks over it first', () => {
    for (const kind of ['heal', 'speed', 'damage', 'ammo', 'special'] as const) {
      BOXES.dropChances = { heal: 0, speed: 0, damage: 0, ammo: 0, special: 0, nothing: 0, [kind]: 1 };
      const { run, arena, me, world, crate } = field('archer', false);
      me.hp = 20;
      run(STEP);
      const hit = world.change.bind(world);
      hit({ type: 'crateHit', crate: crate.id, hits: BOXES.normal.hits - 1, at: crate });
      run(1, { aim: UP, attack: true });
      expect(arena.drops.map((d) => d.kind)).toEqual([kind]);
      const events = run(1.2, { move: UP });
      expect(only(events, 'taken')).toHaveLength(1);
      expect(arena.drops).toHaveLength(0);
      if (kind === 'special') expect([me.superCharge, me.skillReady]).toEqual([1, true]);
      else if (kind === 'ammo') expect([me.attack.ammo, me.status.left('reload') > BOXES.ammo.time - 1.2]).toEqual([me.def.basic.ammo!.max, true]);
      else if (kind === 'heal') expect(me.hp).toBeGreaterThanOrEqual(20 + me.def.hp * BOXES.heal.share);
      else expect(me.status.has(kind === 'speed' ? 'haste' : 'strength')).toBe(true);
    }
  });
  it('reload shots faster with the ammo drop', () => {
    const { max, rechargeTime } = CHAMPIONS.archer.basic.ammo;
    for (const share of [0, BOXES.ammo.share]) {
      const { run, me, world } = field('archer', false);
      if (share) world.applyStatus(me, { kind: 'reload', time: 99, amount: share });
      me.attack.ammo = 0;
      run(rechargeTime + 2 * STEP);
      expect(me.attack.ammo).toBe(Math.min(max, 1 + share));
    }
  });
  it('do more damage with the damage drop', () => {
    const { run, world, me, enemy } = field('archer', false, ['.']);
    world.applyStatus(me, { kind: 'strength', time: 9, amount: 0.5 });
    const [hit] = only(run(0.8, { aim: UP, attack: true }), 'hit');
    expect(hit).toMatchObject({ unit: enemy.id, amount: me.def.basic.damage * 1.5 });
  });
  it('explode after a warning, and hurt everyone near, also who shot them', () => {
    const { run, arena, me, enemy, crate, world } = field('archer', true);
    Object.assign(enemy, { z: crate.z - 2 });
    world.change({ type: 'crateHit', crate: crate.id, hits: BOXES.barrels.hits - 1, at: crate });
    Object.assign(me, { z: crate.z + 2 });
    const before = run(0.3, { aim: UP, attack: true });
    expect(only(before, 'mark')).toHaveLength(1);
    expect(arena.crates[0].lit).toBe(true);
    const after = run(BOXES.explosion.warning);
    expect(only(after, 'landed')).toHaveLength(1);
    expect(only(after, 'hit').map((e) => e.unit).sort()).toEqual([me.id, enemy.id]);
    expect([arena.crates, arena.areas, arena.drops]).toEqual([[], [], []]);
  });
  it('break the rocks and bushes in their circle when they explode, but no walls', () => {
    const { world } = new Match(map, { teams: [1, 1] }, [], 1);
    const { rocks, walls } = world.map;
    const [rock] = rocks;
    world.change({ type: 'crate', crate: { id: 99, x: rock.x + 2, z: rock.z, hx: 0.75, hz: 0.75, hits: 0, explosive: true, lit: false } });
    world.mark({ kind: 'blast', x: rock.x + 2, z: rock.z, left: 0, radius: 0.5, damage: 0, breaksCover: false });
    for (let i = 0; i < (BOXES.explosion.warning + 0.2) / STEP; i++) world.step(new Map());
    const inside = (p: { x: number; z: number }) => Math.hypot(p.x - rock.x - 2, p.z - rock.z) <= BOXES.explosion.radius;
    expect(world.map.rocks).toEqual(rocks.filter((r) => !inside(r)));
    expect(world.map.rocks.length).toBeLessThan(map.rocks.length);
    expect(world.map.walls).toEqual(walls);
  });
  it('break after as many hits as the data says, whoever hits them and with the damage buff too', () => {
    for (const champion of CHAMPION_KEYS) {
      for (const explosive of [false, true]) {
        for (const buff of [false, true]) {
          const { run, world, me, arena, crate } = field(champion, explosive);
          if (buff) world.applyStatus(me, { kind: 'strength', time: 99, amount: 5 });
          me.z = crate.z + 2;
          const looks = [crateState(crate)];
          while (looks.length < 9 && !arena.crates[0]?.lit && arena.crates.length) {
            for (const _ of only(run(STEP, { aim: UP, attack: true }), 'crateHit')) looks.push(crateState(crate));
          }
          expect(looks.slice(0, 3), `${champion} ${explosive} ${buff}`).toEqual(['whole', 'cracked', 'breaking']);
          expect(looks).toHaveLength(1 + BOXES[explosive ? 'barrels' : 'normal'].hits);
        }
      }
    }
  });
  it('count a special as one hit', () => {
    const { run, me, crate } = field('archer', false);
    me.superCharge = 1;
    expect(only(run(1.5, { aim: UP, skill: true }), 'crateHit').map((e) => e.hits)).toEqual([1]);
    expect(crateState(crate)).toBe('cracked');
  });
  it('get one hit from a circle of the Healer, however long it lasts, also barrels', () => {
    for (const explosive of [false, true]) {
      const { run, me, crate } = field('healer', explosive);
      me.superCharge = 1;
      const reach = (me.z - crate.z) / 7;
      const events = run(7, { aim: UP, reach, skill: true });
      expect(only(events, 'crateHit').map((e) => e.hits)).toEqual([1]);
      expect(crateState(crate)).toBe('cracked');
    }
  });
  it('are not touched by a circle beside them', () => {
    const { run, me, crate } = field('healer', false, ['.', 'o', '.', '.', '.']);
    me.superCharge = 1;
    expect(Math.abs(me.z - crate.z)).toBeGreaterThan(4);
    expect(only(run(6, { skill: true }), 'crateHit')).toEqual([]);
  });
  it('have their own number of hits for each kind', () => {
    BOXES.normal.hits = 2;
    BOXES.barrels.hits = 5;
    for (const explosive of [false, true]) {
      const { run, me, crate } = field('tank', explosive);
      me.z = crate.z + 2;
      expect(only(run(8, { aim: UP, attack: true }), 'crateHit').filter((e) => e.crate === crate.id)).toHaveLength(explosive ? 5 : 2);
    }
  });
  it('break at once under a meteor or another explosion', () => {
    for (const explosive of [false, true]) {
      for (const kind of ['meteor', 'blast'] as const) {
        const { world, run, arena, crate } = field('archer', explosive);
        world.mark({ kind, x: crate.x, z: crate.z, radius: 1, left: 0, damage: 0, breaksCover: false });
        run(BOXES.explosion.warning + 2 * STEP);
        expect(arena.crates).toEqual([]);
      }
    }
  });
  it('set each other off', () => {
    const { world, arena, run } = field('archer', true);
    const { id: _, ...first } = arena.crates[0];
    world.change({ type: 'crate', crate: { ...first, id: 99, x: first.x + 2 } });
    world.mark({ kind: 'blast', x: first.x - 2, z: first.z, radius: 2, left: 0, damage: 0, breaksCover: false });
    const events = run(2);
    expect(only(events, 'crateGone').map((e) => e.crate).sort()).toEqual([1, 99]);
  });

  it('stand mirrored at the start, and come back one by one, never near a unit', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { world } = new Match(map, { teams: [1, 1] }, [], seed);
      const { crates } = world.arena;
      const normal = crates.filter((c) => !c.explosive);
      expect([normal.length, crates.length]).toEqual([BOXES.normal.count, BOXES.normal.count + BOXES.barrels.count]);
      const mirrored = (c: Crate) => normal.some((o) => Math.abs(o.x + c.x) < 0.1 && Math.abs(o.z + c.z) < 0.1);
      expect(normal.every(mirrored)).toBe(true);
      for (const c of [...crates]) world.change({ type: 'crateGone', crate: c.id, at: c });
      const seconds = BOXES.normal.newEvery + 1;
      for (let i = 0; i < seconds / STEP; i++) {
        for (const e of only(world.step(new Map()), 'crate')) {
          for (const u of world.units) expect(Math.hypot(u.x - e.crate.x, u.z - e.crate.z)).toBeGreaterThanOrEqual(BOXES.awayFromUnits);
        }
      }
      expect(world.arena.crates.map((c) => c.explosive).sort()).toEqual([false, true]);
    }
  });
  it('have limits and timers of their own: a barrel never takes the place of a box', () => {
    BOXES.barrels.newEvery = 4;
    for (let seed = 1; seed <= 10; seed++) {
      const { world } = new Match(map, { teams: [1, 1] }, [], seed);
      const count = (explosive: boolean) => world.arena.crates.filter((c) => c.explosive === explosive).length;
      const run = (seconds: number) => {
        for (let i = 0; i < seconds / STEP; i++) world.step(new Map());
      };
      for (const c of world.arena.crates.filter((c) => !c.explosive)) world.change({ type: 'crateGone', crate: c.id, at: c });
      run(10);
      expect([count(false), count(true)]).toEqual([0, BOXES.barrels.count]);
      run(BOXES.normal.count * BOXES.normal.newEvery);
      expect([count(false), count(true)]).toEqual([BOXES.normal.count, BOXES.barrels.count]);
    }
  });
  it('are not there when they are switched off', () => {
    expect(new Match(map, { teams: [1, 1], boxes: false }, [], 1).world.arena.crates).toHaveLength(0);
  });
  it('say nothing about what is inside, not even to a page that comes later', () => {
    const { world } = new Match(map, { teams: [1, 1] }, [], 5);
    expect(world.arena.crates).toHaveLength(BOXES.normal.count + BOXES.barrels.count);
    for (const e of world.arena.saved()) if (e.type === 'crate') expect(Object.keys(e.crate).sort()).toEqual(['explosive', 'hits', 'hx', 'hz', 'id', 'lit', 'x', 'z']);
  });
  it('leave each thing as often as the values say, a full special half as often', () => {
    const found: Record<string, number> = {};
    for (let seed = 1; seed <= 400; seed++) {
      const { world } = new Match(map, { teams: [1, 1] }, [], seed);
      for (const { x, z, explosive } of world.arena.crates) if (!explosive) world.mark({ kind: 'meteor', x, z, radius: 0.5, left: 0, damage: 0, breaksCover: false });
      for (const e of world.step(new Map())) if (e.type === 'drop') found[e.drop.kind] = (found[e.drop.kind] ?? 0) + 1;
    }
    const { special, ...others } = found;
    for (const n of Object.values(others)) expect(special / n).toBeCloseTo(BOXES.dropChances.special, 0.5);
    expect(Object.keys(found)).toHaveLength(5);
  });
  it('may be empty', () => {
    BOXES.dropChances = { heal: 0, speed: 0, damage: 0, ammo: 0, special: 0, nothing: 1 };
    const { world } = new Match(map, { teams: [1, 1] }, [], 5);
    const box = world.arena.crates.find((c) => !c.explosive)!;
    world.mark({ kind: 'meteor', x: box.x, z: box.z, radius: 1, left: 0, damage: 0, breaksCover: false });
    world.step(new Map());
    expect(world.arena.crates).not.toContain(box);
    expect(world.arena.drops).toEqual([]);
  });
  it('can be rebuilt from what is saved', () => {
    const { world } = new Match(map, { teams: [1, 1] }, [], 3);
    world.breakCover(world.map.rocks[0], 2);
    world.change({ type: 'drop', drop: { id: 50, kind: 'heal', x: 0, z: 0 } });
    world.mark({ kind: 'blast', x: 1, z: 1, radius: 2, left: 1, damage: 5, breaksCover: true });
    const copy = new Arena(map);
    for (const e of JSON.parse(JSON.stringify(world.arena.saved()))) copy.apply(e);
    expect(copy.map).toEqual(world.map);
    expect(copy.solids).toEqual(world.solids);
    expect([copy.crates, copy.drops, copy.areas]).toEqual([world.arena.crates, world.arena.drops, world.arena.areas]);
  });
  describe('what they leave also goes to mates', () => {
    const team = (at: [team: number, x: number][]) => {
      const world = new World(map, at.map(([team]) => ({ team, def: CHAMPIONS.archer })), { boxes: true });
      for (const c of [...world.arena.crates]) world.change({ type: 'crateGone', crate: c.id, at: c });
      world.units.forEach((u, i) => Object.assign(u, { x: at[i][1], z: -14, hp: 50 }));
      const take = (kind: 'heal' | 'speed' | 'damage' | 'ammo' | 'special') => {
        world.change({ type: 'drop', drop: { id: 900, kind, x: world.units[0].x, z: -14 } });
        return only(world.step(new Map()), 'got').map((e) => e.unit);
      };
      return { world, take };
    };
    it('that are near, but not to those further away, to the dead or to enemies', () => {
      const near = BOXES.shareWithin;
      for (const [kind, status] of [['speed', 'haste'], ['damage', 'strength'], ['ammo', 'reload']] as const) {
        const { world, take } = team([[1, 0], [1, near - 0.1], [1, -near - 0.1], [2, -2]]);
        expect(take(kind)).toEqual([0, 1]);
        expect(world.units.map((u) => u.status.has(status))).toEqual([true, true, false, false]);
      }
      const { world, take } = team([[1, 0], [1, 3], [2, -3]]);
      world.damage(world.units[1], 1e9);
      expect(take('speed')).toEqual([0]);
    });
    it('and says nothing about those for whom it does nothing', () => {
      const { world, take } = team([[1, 0], [1, 3], [1, -3]]);
      const [me, hurt, well] = world.units;
      me.hp = me.def.hp;
      well.hp = well.def.hp;
      expect(take('heal')).toEqual([hurt.id]);
      expect(hurt.hp).toBeCloseTo(50 + hurt.def.hp * BOXES.heal.share);
      well.superCharge = 1;
      expect(take('special')).toEqual([me.id, hurt.id]);
      expect(hurt.superCharge).toBe(1);
    });
  });
  it('are picked by a tap in reach, but not an explosive one that would hurt the player', () => {
    const { me, arena, crate } = field('archer', true);
    expect(boxInReach(me, 11, arena)).toEqual(UP);
    expect(boxInReach(me, 2, arena)).toBeNull();
    me.z = crate.z + 2;
    expect(boxInReach(me, 11, arena)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import { CHAMPIONS } from '../data/champions';
import { MOST_SKELETONS, PLAYER, SKELETON, SKELETON_DEF, type UnitKind } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { LAST_STAND, RESPAWN } from '../data/rules';
import { parseMap } from './map';
import { Match } from './match';
import { autoAim, canSee } from './targeting';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP, World, type HelperSlot, type SimEvent } from './world';

const OPEN = ['XXXXXXXXX', 'X...22..X', 'X.......X', 'X.......X', 'X.......X', 'X...11..X', 'XXXXXXXXX'];

/** One skeleton in reserve for each player, or other helpers. */
function stage(teams: readonly number[], helpers?: readonly HelperSlot[], rows = OPEN) {
  const slots = teams.map((team) => ({ team, def: CHAMPIONS.archer }));
  const mine = helpers ?? teams.map((team, owner) => ({ team, owner, def: SKELETON_DEF, kind: SKELETON }));
  const world = new World(parseMap(rows.join('\n')), slots, { helpers: mine });
  const run = (seconds: number, intents: Map<number, Intent> = new Map()) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(intents));
    return events;
  };
  const kill = (...units: Unit[]) => units.forEach((u) => world.damage(u, 1e9));
  return { world, run, kill };
}

const shoot = (x: number, z: number): Intent => ({ ...IDLE, aim: { x, z }, attack: true });
const put = (unit: Unit, x: number, z: number) => void Object.assign(unit, { x, z });

describe('the reserve', () => {
  it('keeps helpers out of the match, without a spawn tile, until they are called', () => {
    const { world, run } = stage([1, 2]);
    expect(world.units).toHaveLength(2);
    expect(world.all.map((u) => u.id)).toEqual([0, 1, 2, 3]);
    run(1);
    expect(world.units).toHaveLength(2);
    const skeleton = world.summon(world.all[0])!;
    expect(run(STEP)).toContainEqual({ type: 'appear', unit: skeleton.id });
    expect(skeleton).toMatchObject({ alive: true, hp: 1, team: 1, owner: 0 });
    expect(world.summon(world.all[0])).toBeNull();
  });

  it('takes a dead one back, for the next time', () => {
    const { world, run, kill } = stage([1, 2]);
    const skeleton = world.summon(world.all[0])!;
    kill(skeleton);
    run(STEP);
    // Its body still lies there.
    expect(world.summon(world.all[0])).toBeNull();
    expect(run(RESPAWN.delay + 1).some((e) => e.type === 'respawn' || e.type === 'respawnSoon' || e.type === 'appear')).toBe(false);
    expect(world.summon(world.all[0])).toBe(skeleton);
    expect(skeleton.alive).toBe(true);
  });
});

describe('a skeleton', () => {
  it('holds its team for a while after the last player died, and then falls', () => {
    const { world, run, kill } = stage([1, 2]);
    const [me] = world.all;
    const skeleton = world.summon(me)!;
    run(LAST_STAND + 5);
    expect(skeleton.alive).toBe(true);
    kill(me);
    run(LAST_STAND - 0.2);
    expect(world.resultFor(1)).toBe('playing');
    expect(world.lastStand(1)).toBeCloseTo(0.2);
    expect(skeleton.alive).toBe(true);
    expect(run(0.3)).toContainEqual({ type: 'death', unit: skeleton.id, by: undefined });
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['lost', 'won']);
    expect(world.lastStand(1)).toBeNull();
  });

  it('is the last hope only: without one the team is out at once', () => {
    const { world, run, kill } = stage([1, 2]);
    const skeleton = world.summon(world.all[0])!;
    kill(world.all[0]);
    run(1);
    kill(skeleton);
    run(STEP);
    expect(world.resultFor(1)).toBe('lost');
  });

  it('wins for its team if the last enemy dies first, and then stays', () => {
    const { world, run, kill } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = world.summon(me)!;
    kill(me);
    run(3);
    world.damage(enemy, 1e9, skeleton);
    run(STEP);
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['won', 'lost']);
    run(LAST_STAND + 1);
    expect(skeleton.alive).toBe(true);
    expect(world.places).toEqual(new Map([[1, 1], [2, 2]]));
  });

  it('gives a draw if both teams are gone in the same step', () => {
    const { world, run, kill } = stage([1, 2]);
    const both = [world.all[0], world.all[1]];
    const skeletons = both.map((u) => world.summon(u)!);
    kill(...both);
    run(1);
    expect(world.over).toBe(false);
    // Their time runs out together.
    run(LAST_STAND);
    expect(skeletons.some((s) => s.alive)).toBe(false);
    expect([world.resultFor(1), world.resultFor(2)]).toEqual(['draw', 'draw']);
  });

  it('stays while a mate lives, and only that mate brings the dead back', () => {
    const { world, run, kill } = stage([1, 1, 2]);
    const [me, mate] = world.all;
    const skeleton = world.summon(me)!;
    put(mate, -5, 3);
    put(skeleton, 5, -3);
    kill(me);
    const back = run(RESPAWN.delay + 0.1).find((e) => e.type === 'respawnSoon');
    expect(back).toBeDefined();
    expect(Math.hypot(me.x - mate.x, me.z - mate.z)).toBeLessThan(RESPAWN.distance + 0.1);
    expect(skeleton.alive).toBe(true);
    expect(world.lastStand(1)).toBeNull();
  });

  it('brings nobody back when all players of its team are dead', () => {
    const { world, run, kill } = stage([1, 1, 2]);
    const [me, mate] = world.all;
    world.summon(me);
    kill(me);
    // The first one would come back while the skeleton still stands.
    run(RESPAWN.delay - RESPAWN.telegraph - 1);
    kill(mate);
    const events = run(LAST_STAND + 1);
    expect(events.some((e) => e.type === 'respawnSoon' || e.type === 'respawn')).toBe(false);
    expect(world.resultFor(1)).toBe('lost');
  });

  it('does not start to count while a player is about to come back', () => {
    const { world, run, kill } = stage([1, 1, 2]);
    const [me, mate] = world.all;
    const skeleton = world.summon(me)!;
    kill(me);
    run(RESPAWN.delay - RESPAWN.telegraph + 0.2);
    kill(mate);
    run(LAST_STAND + 1);
    expect(me.alive).toBe(true);
    expect(skeleton.alive).toBe(true);
    expect(world.resultFor(1)).toBe('playing');
  });

  it('dies in one hit, stops an enemy shot and charges nothing', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = world.summon(enemy)!;
    put(me, 0, 3);
    put(skeleton, 0, 0);
    put(enemy, 0, -3);
    const events = run(1, new Map([[me.id, shoot(0, -1)]]));
    expect(events).toContainEqual({ type: 'death', unit: skeleton.id, by: me.id });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    // The first shot met the skeleton, the later ones the enemy.
    const hits = events.filter((e) => e.type === 'shotHit').map((e) => e.unit);
    expect(hits[0]).toBe(skeleton.id);
    expect(me.superCharge).toBeCloseTo(hits.filter((id) => id === enemy.id).length / me.def.skill!.chargeHits);
  });

  it('charges nothing for a swing either', () => {
    const world = new World(parseMap(OPEN.join('\n')), [{ team: 1, def: CHAMPIONS.tank }, { team: 2, def: CHAMPIONS.archer }], { helpers: [{ team: 2, owner: 1, def: SKELETON_DEF, kind: SKELETON }] });
    const [tank, enemy] = world.all;
    const skeleton = world.summon(enemy)!;
    put(tank, 0, 0);
    put(skeleton, 0, 1.5);
    for (let i = 0; i < 10; i++) world.step(new Map([[tank.id, shoot(0, 1)]]));
    expect(skeleton.alive).toBe(false);
    expect(tank.superCharge).toBe(0);
  });

  it('lets shots of its own team pass', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = world.summon(me)!;
    put(me, 0, 3);
    put(skeleton, 0, 1);
    put(enemy, 0, -3);
    run(0.6, new Map([[me.id, shoot(0, -1)]]));
    expect(skeleton.alive).toBe(true);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });

  it('is a target for a tap like everyone, but finds nobody in a bush', () => {
    const { world, run } = stage([1, 2], undefined, ['XXXXXXXXX', 'X...2...X', 'X.......X', 'X...B...X', 'X.......X', 'X...1...X', 'XXXXXXXXX']);
    const [me, enemy] = world.all;
    const skeleton = world.summon(enemy)!;
    put(skeleton, 0, 0.5);
    put(enemy, 5, -3);
    put(me, 0, 4);
    run(STEP);
    expect(skeleton.bush).toBeDefined();
    expect(canSee(1, skeleton, world.units)).toBe(false);
    put(skeleton, 0, 2);
    run(STEP);
    expect(autoAim(me, world.units, world.solids)!.dir.z).toBeCloseTo(-1);
    // Now the player hides, and the skeleton stands beside them.
    put(me, 0, 0);
    put(skeleton, 0, 1.6);
    run(STEP);
    expect(canSee(2, me, world.units)).toBe(false);
    put(enemy, 0, -1.8);
    run(STEP);
    expect(canSee(2, me, world.units)).toBe(true);
  });

  it('takes nothing that lies on the floor and breaks no box', () => {
    const { world } = stage([1, 2]);
    const crates = new World(parseMap(arena01), [1, 2].map((team) => ({ team, def: CHAMPIONS.archer })), {
      boxes: true,
      helpers: [{ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }],
    });
    expect(world.arena.crates).toHaveLength(0);
    const skeleton = crates.summon(crates.all[0])!;
    const crate = crates.arena.crates.find((c) => !c.explosive)!;
    put(skeleton, crate.x, crate.z + crate.hx + skeleton.def.radius + 0.05);
    crates.change({ type: 'drop', drop: { id: 999, kind: 'speed', x: skeleton.x, z: skeleton.z } });
    for (let i = 0; i < 120; i++) crates.step(new Map([[skeleton.id, shoot(0, -1)]]));
    expect(crate.hits).toBe(0);
    expect(crates.arena.drops.some((d) => d.id === 999)).toBe(true);
    // A player there takes it.
    put(crates.all[0], skeleton.x + BOXES.pickUpDistance / 2, skeleton.z);
    crates.step(new Map());
    expect(crates.arena.drops.some((d) => d.id === 999)).toBe(false);
  });
});

describe('solid skeletons', () => {
  const RIGHT: Intent = { ...IDLE, move: { x: 1, z: 0 } };

  it('stop an enemy, and are never inside someone', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = world.summon(me)!;
    put(me, -5, -3);
    put(enemy, -2, 0);
    put(skeleton, 0, 0);
    run(1, new Map([[enemy.id, RIGHT]]));
    expect(enemy.x).toBeCloseTo(-(enemy.def.radius + skeleton.def.radius));
    expect(skeleton).toMatchObject({ x: 0, z: 0 });
  });

  it('give way to their own team, which loses speed but is not stopped', () => {
    for (const walker of [0, 1]) {
      const { world, run } = stage([1, 1, 2]);
      const skeleton = world.summon(world.all[0])!;
      const unit = world.all[walker];
      put(world.all[1 - walker], -5, -3);
      put(unit, -2, 0);
      put(skeleton, 0, 0);
      run(1, new Map([[unit.id, RIGHT]]));
      expect(unit.x).toBeGreaterThan(0);
      expect(unit.x).toBeLessThan(-2 + unit.def.speed);
      expect(Math.hypot(unit.x - skeleton.x, unit.z - skeleton.z)).toBeGreaterThan(unit.def.radius + skeleton.def.radius - 0.15);
    }
  });

  it('can never lock in a player of their team, not even in a corner or in a passage', () => {
    const NARROW = ['XXXXXXXXX', 'X.XXXXX2X', 'X.XXXXX.X', 'X.XXXXX.X', 'X1......X', 'XXXXXXXXX'];
    const three = Array.from({ length: 3 }, () => ({ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }));
    for (const def of Object.values(CHAMPIONS)) {
      for (const rows of [OPEN, NARROW]) {
        const world = new World(parseMap(rows.join('\n')), [{ team: 1, def }, { team: 2, def }], { helpers: three });
        const [me] = world.all;
        const guards = three.map(() => world.summon(me)!);
        // The lower left corner, with the skeletons all around, or behind each other in the passage.
        const corner = { x: -7 + def.radius, z: world.map.halfDepth - 2 - def.radius };
        put(me, corner.x, corner.z);
        const near = def.radius + 0.45;
        const at = rows === OPEN ? [[near, 0], [near * 0.7, -near * 0.7], [0, -near]] : [[near, 0], [near + 0.9, 0], [near + 1.8, 0]];
        guards.forEach((g, i) => put(g, corner.x + at[i][0], corner.z + at[i][1]));
        // They push back as hard as they can.
        const go = new Map<number, Intent>([[me.id, RIGHT], ...guards.map((g): [number, Intent] => [g.id, { ...IDLE, move: { x: -1, z: 0 } }])]);
        for (let i = 0; i < 90; i++) world.step(go);
        expect(me.x - corner.x, `${def.name} ${rows === OPEN ? 'corner' : 'passage'}`).toBeGreaterThan(3);
      }
    }
  });
});

describe('other helpers', () => {
  const BOSS: UnitKind = { ...SKELETON, holds: false };

  it('a boss needs no player, no spawn and no place in the ranking', () => {
    const { world, run, kill } = stage([1, 2], [{ team: 9, def: CHAMPIONS.tank, kind: BOSS }]);
    const boss = world.all[2];
    world.bringIn(boss, { x: 0, z: 0 }, 0);
    run(1);
    expect(world.over).toBe(false);
    kill(world.all[1]);
    run(STEP);
    expect(world.resultFor(1)).toBe('won');
    expect([...world.places.keys()].sort()).toEqual([1, 2]);
    expect(boss.alive).toBe(true);
  });

  it('a clone does not hold its team if the table says so', () => {
    const { world, run, kill } = stage([1, 2], [{ team: 1, owner: 0, def: CHAMPIONS.archer, kind: { ...PLAYER, player: false, holds: false } }]);
    expect(world.summon(world.all[0])).not.toBeNull();
    kill(world.all[0]);
    run(STEP);
    expect(world.resultFor(1)).toBe('lost');
  });
});

describe('a match with the test switch', () => {
  it('starts with three skeletons for everyone, and ends', { timeout: 60_000 }, () => {
    const map = parseMap(arena01);
    for (const teams of [[1, 1], [2, 2], Array<number>(8).fill(1)]) {
      const match = new Match(map, { teams, skeletons: true }, [], 5);
      const { world } = match;
      const players = teams.reduce((a, b) => a + b, 0);
      expect(world.units.filter((u) => !u.kind.player && u.alive)).toHaveLength(MOST_SKELETONS * players);
      expect(match.step(new Map()).filter((e) => e.type === 'appear')).toHaveLength(MOST_SKELETONS * players);
      for (let t = 0; !world.over && t < 900; t += STEP) match.step(new Map());
      expect(world.over, teams.join(' v ')).toBe(true);
    }
  });
});

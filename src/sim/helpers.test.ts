import { describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import { CHAMPIONS } from '../data/champions';
import { GUARD, PLAYER, SKELETON, SKELETON_DEF, type UnitKind } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { LAST_STAND, RESPAWN, TAP } from '../data/rules';
import { resolveCollisions } from './collision';
import { parseMap } from './map';
import { Match } from './match';
import { necromancers, raise } from './necromancers';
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
    const skeleton = raise(world, world.all[0])!;
    expect(run(STEP)).toContainEqual({ type: 'appear', unit: skeleton.id });
    expect(skeleton).toMatchObject({ alive: true, hp: 1, team: 1, owner: 0 });
    expect(raise(world, world.all[0])).toBeNull();
  });

  it('takes a dead one back, for the next time', () => {
    const { world, run, kill } = stage([1, 2]);
    const skeleton = raise(world, world.all[0])!;
    kill(skeleton);
    run(STEP);
    expect(run(RESPAWN.delay[2] + 1).some((e) => e.type === 'respawn' || e.type === 'respawnSoon' || e.type === 'appear')).toBe(false);
    expect(raise(world, world.all[0])).toBe(skeleton);
    expect(skeleton.alive).toBe(true);
  });

  it('makes a body that still lies there get up, if there is nobody else', () => {
    const { world, run, kill } = stage([1, 2]);
    const skeleton = raise(world, world.all[0])!;
    kill(skeleton);
    run(0.5);
    expect(raise(world, world.all[0])).toBe(skeleton);
    expect(world.units.filter((u) => u === skeleton)).toHaveLength(1);
    expect(skeleton.alive).toBe(true);
  });
});

describe('a skeleton', () => {
  it('holds its team for a while after the last player died, and then falls', () => {
    const { world, run, kill } = stage([1, 2]);
    const [me] = world.all;
    const skeleton = raise(world, me)!;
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
    const skeleton = raise(world, world.all[0])!;
    kill(world.all[0]);
    run(1);
    kill(skeleton);
    run(STEP);
    expect(world.resultFor(1)).toBe('lost');
  });

  it('wins for its team if the last enemy dies first, and then stays', () => {
    const { world, run, kill } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = raise(world, me)!;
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
    const skeletons = both.map((u) => raise(world, u)!);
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
    const skeleton = raise(world, me)!;
    put(mate, -5, 3);
    put(skeleton, 5, -3);
    kill(me);
    const back = run(RESPAWN.delay[2] + 0.1).find((e) => e.type === 'respawnSoon');
    expect(back).toBeDefined();
    expect(Math.hypot(me.x - mate.x, me.z - mate.z)).toBeLessThan(RESPAWN.distance + 0.1);
    expect(skeleton.alive).toBe(true);
    expect(world.lastStand(1)).toBeNull();
  });

  it('brings nobody back when all players of its team are dead', () => {
    const { world, run, kill } = stage([1, 1, 2]);
    const [me, mate] = world.all;
    raise(world, me);
    kill(me);
    // The first one would come back while the skeleton still stands.
    run(RESPAWN.delay[2] - RESPAWN.telegraph - 1);
    kill(mate);
    const events = run(LAST_STAND + 1);
    expect(events.some((e) => e.type === 'respawnSoon' || e.type === 'respawn')).toBe(false);
    expect(world.resultFor(1)).toBe('lost');
  });

  it('does not start to count while a player is about to come back', () => {
    const { world, run, kill } = stage([1, 1, 2]);
    const [me, mate] = world.all;
    const skeleton = raise(world, me)!;
    kill(me);
    run(RESPAWN.delay[2] - RESPAWN.telegraph + 0.2);
    kill(mate);
    run(LAST_STAND + 1);
    expect(me.alive).toBe(true);
    expect(skeleton.alive).toBe(true);
    expect(world.resultFor(1)).toBe('playing');
  });

  it('dies in one hit, stops an enemy shot and charges only a little', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = raise(world, enemy)!;
    put(me, 0, 3);
    put(skeleton, 0, 0);
    put(enemy, 0, -3);
    const events = run(1, new Map([[me.id, shoot(0, -1)]]));
    expect(events).toContainEqual({ type: 'death', unit: skeleton.id, by: me.id });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    // The first shot met the skeleton, the later ones the enemy.
    const hits = events.filter((e) => e.type === 'shotHit').map((e) => e.unit);
    expect(hits[0]).toBe(skeleton.id);
    expect(me.superCharge).toBeCloseTo((hits.filter((id) => id === enemy.id).length + SKELETON.killCharge) / me.def.skill!.chargeHits);
  });

  it('charges as little for a swing', () => {
    const world = new World(parseMap(OPEN.join('\n')), [{ team: 1, def: CHAMPIONS.tank }, { team: 2, def: CHAMPIONS.archer }], { helpers: [{ team: 2, owner: 1, def: SKELETON_DEF, kind: SKELETON }] });
    const [tank, enemy] = world.all;
    const skeleton = raise(world, enemy)!;
    put(tank, 0, 0);
    put(skeleton, 0, 1.5);
    for (let i = 0; i < 10; i++) world.step(new Map([[tank.id, shoot(0, 1)]]));
    expect(skeleton.alive).toBe(false);
    expect(tank.superCharge).toBeCloseTo(SKELETON.killCharge / tank.def.skill!.chargeHits);
  });

  it('lets shots of its own team pass', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = raise(world, me)!;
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
    const skeleton = raise(world, enemy)!;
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

describe('the shield of a new skeleton', () => {
  it('lets nothing through for a moment, stops shots, and stays while it attacks', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    put(me, 0, 0);
    put(enemy, 0, 5);
    me.facing = 0;
    const guard = world.summon(me)!;
    const shots = run(GUARD.shield - 0.1, new Map([[enemy.id, shoot(0, -1)], [guard.id, shoot(1, 0)]]));
    expect(shots.some((e) => e.type === 'shotHit' && e.unit === guard.id)).toBe(true);
    expect(shots.some((e) => e.type === 'attack' && e.unit === guard.id)).toBe(true);
    world.damage(guard, 1e9);
    expect(guard.alive).toBe(true);
    expect(me.hp).toBe(me.def.hp);
    run(0.2);
    world.damage(guard, 1e9);
    expect(guard.alive).toBe(false);
  });

  it('does not save the oldest, which falls for a new one', () => {
    const { world } = stage([1, 2], Array(2).fill({ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }));
    const first = world.summon(world.all[0], 1)!;
    world.summon(world.all[0], 1);
    expect(first.alive).toBe(false);
  });
});

describe('killing a skeleton', () => {
  /** Someone of team 1 hits the skeleton of team 2, which stands beside everyone. */
  const duel = (shielded: boolean) => {
    const s = stage([1, 2]);
    const [me, enemy] = s.world.all;
    put(me, 0, 0);
    put(enemy, -6, -4);
    const guard = shielded ? s.world.summon(enemy)! : raise(s.world, enemy)!;
    put(guard, 0, 2);
    return { ...s, me, enemy, guard };
  };
  const third = SKELETON.killCharge / CHAMPIONS.archer.skill!.chargeHits;

  it('charges the special of the player by a part of a hit', () => {
    const { run, me, guard } = duel(false);
    run(0.5, new Map([[me.id, shoot(0, 1)]]));
    expect(guard.alive).toBe(false);
    expect(me.superCharge).toBeCloseTo(third);
    expect(SKELETON.killCharge).toBeCloseTo(1 / 3);
  });

  it('charges nothing while its shield blocks the hit', () => {
    const { run, me, guard } = duel(true);
    const events = run(0.5, new Map([[me.id, shoot(0, 1)]]));
    expect(events.some((e) => e.type === 'hit' && e.unit === guard.id && e.amount === 0)).toBe(true);
    expect(guard.alive).toBe(true);
    expect(me.superCharge).toBe(0);
  });

  it('charges nobody if a skeleton did it, or its own team, or nobody', () => {
    const { world, me, enemy, guard } = duel(false);
    const mine = raise(world, me)!;
    world.damage(guard, 1e9, mine);
    world.damage(raise(world, enemy)!, 1e9);
    world.damage(raise(world, enemy)!, 1e9, enemy);
    expect([me.superCharge, enemy.superCharge]).toEqual([0, 0]);
  });
});

describe('solid skeletons', () => {
  const RIGHT: Intent = { ...IDLE, move: { x: 1, z: 0 } };

  it('stop an enemy, and are never inside someone', () => {
    const { world, run } = stage([1, 2]);
    const [me, enemy] = world.all;
    const skeleton = raise(world, me)!;
    put(me, -5, -3);
    put(enemy, -2, 0);
    put(skeleton, 0, 0);
    run(1, new Map([[enemy.id, RIGHT]]));
    expect(enemy.x).toBeCloseTo(-(enemy.def.radius + skeleton.def.radius));
    expect(skeleton).toMatchObject({ x: 0, z: 0 });
  });

  it('do not stop, slow or move with their own team, which walks straight through', () => {
    for (const walker of [0, 1]) {
      const { world, run } = stage([1, 1, 2]);
      const skeleton = raise(world, world.all[0])!;
      const unit = world.all[walker];
      put(world.all[1 - walker], -5, -3);
      put(unit, -2, 0);
      put(skeleton, 0, 0);
      run(0.4, new Map([[unit.id, RIGHT]]));
      // Right on top of it now, and neither moves the other.
      expect(unit).toMatchObject({ x: expect.closeTo(-2 + 0.4 * unit.def.speed), z: 0 });
      expect(skeleton).toMatchObject({ x: 0, z: 0 });
      run(0.6, new Map([[unit.id, RIGHT]]));
      expect(unit.x).toBeCloseTo(-2 + unit.def.speed);
    }
  });

  it('can never lock in a player of their team, not even in a corner or in a passage', () => {
    const NARROW = ['XXXXXXXXX', 'X.XXXXX2X', 'X.XXXXX.X', 'X.XXXXX.X', 'X1......X', 'XXXXXXXXX'];
    const three = Array.from({ length: 3 }, () => ({ team: 1, owner: 0, def: SKELETON_DEF, kind: SKELETON }));
    for (const def of Object.values(CHAMPIONS)) {
      for (const rows of [OPEN, NARROW]) {
        const world = new World(parseMap(rows.join('\n')), [{ team: 1, def }, { team: 2, def }], { helpers: three });
        const [me] = world.all;
        const guards = three.map(() => raise(world, me)!);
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
    expect(raise(world, world.all[0])).not.toBeNull();
    kill(world.all[0]);
    run(STEP);
    expect(world.resultFor(1)).toBe('lost');
  });
});

describe('The Necromancer', () => {
  const map = parseMap(arena01);
  const { necromancer } = CHAMPIONS;
  const { most } = necromancer.skill.effect;
  /** A person who plays him against a bot that never does anything. */
  const start = () => {
    const match = new Match(map, { teams: [1, 1], bots: [[], ['tank']], boxes: false }, [{ team: 1, champion: 'necromancer' }], 1);
    const { world } = match;
    const [me, enemy] = world.players;
    const run = (seconds: number, intent: Intent = IDLE) => {
      const events: SimEvent[] = [];
      for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...world.step(new Map([[me.id, intent]])));
      return events;
    };
    const living = () => world.units.filter((u) => u.owner === me.id && u.alive).map((u) => u.id);
    return { world, me, enemy, run, living };
  };

  it('starts without skeletons, and each special brings one, never more than three', () => {
    const { world, me, run, living } = start();
    expect(world.all).toHaveLength(2 + most + 1);
    expect(living()).toEqual([]);
    const born: number[] = [];
    for (let i = 1; i <= 8; i++) {
      me.superCharge = 1;
      const events = run(0.5, { ...IDLE, skill: true });
      born.push(...events.filter((e) => e.type === 'appear').map((e) => (e as { unit: number }).unit));
      expect(born).toHaveLength(i);
      // The last three to come are those that live, however fast it goes.
      expect(living().sort()).toEqual(born.slice(-most).sort());
      expect(me.superCharge).toBe(0);
    }
  });

  describe('has them rise', () => {
    const at = (angle: number, distance: number) => ({ x: Math.sin(angle) * distance, z: -13 + Math.cos(angle) * distance });
    /** Where one rises, as seen from him: how far away, and the angle from `way` in degrees. */
    const rise = (s: ReturnType<typeof start>, way: number) => {
      const guard = raise(s.world, s.me, most)!;
      const x = guard.x - s.me.x;
      const z = guard.z - s.me.z;
      const off = Math.atan2(x, z) - way;
      return { guard, distance: Math.hypot(x, z), turn: (Math.atan2(Math.sin(off), Math.cos(off)) * 180) / Math.PI };
    };
    /** He stands or runs at a place with room all around. */
    const field = (heading: number | null, enemyAt: { x: number; z: number } | null) => {
      const s = start();
      put(s.me, 0, -13);
      s.me.facing = heading ?? 0;
      s.me.heading = heading;
      if (enemyAt) put(s.enemy, enemyAt.x, enemyAt.z);
      else s.world.units.splice(s.world.units.indexOf(s.enemy), 1);
      return s;
    };

    it('between him and the nearest enemy, without touching him', () => {
      for (const angle of [-1.4, -0.7, 0, 0.7, 1.4]) {
        const s = field(null, at(angle, 6));
        const { distance, turn, guard } = rise(s, angle);
        expect(turn).toBeCloseTo(0);
        expect(distance).toBeCloseTo(GUARD.riseAt);
        expect(distance).toBeGreaterThan(s.me.def.radius + guard.def.radius + 0.2);
        // The next one beside the first.
        const second = rise(s, angle);
        expect(Math.abs(second.turn)).toBeLessThan(70);
      }
    });

    it('behind him when he runs away from the enemy', () => {
      const s = field(Math.PI / 2, at(-Math.PI / 2, 6));
      expect(Math.abs(rise(s, Math.PI / 2).turn)).toBeCloseTo(180);
    });

    it('diagonally ahead when he runs at the enemy, on the side of that one, and never in his way', () => {
      for (const off of [-40, -10, 10, 40]) {
        const s = field(Math.PI / 2, at(Math.PI / 2 + (off * Math.PI) / 180, 6));
        expect(rise(s, Math.PI / 2).turn).toBeCloseTo(Math.sign(off) * GUARD.riseBeside);
        for (let i = 0; i < 2; i++) {
          const { guard } = rise(s, Math.PI / 2);
          if (guard.x > s.me.x) expect(Math.abs(guard.z - s.me.z)).toBeGreaterThanOrEqual(s.me.def.radius + guard.def.radius);
        }
      }
    });

    it('beside him when he sees no enemy, one on each side', () => {
      for (const heading of [null, 0.5]) {
        const s = field(heading, null);
        const turns = [rise(s, heading ?? 0).turn, rise(s, heading ?? 0).turn].sort((a, b) => a - b);
        expect(turns[0]).toBeCloseTo(-90);
        expect(turns[1]).toBeCloseTo(90);
      }
    });

    it('where it takes the shot that comes next, also while he runs away', () => {
      const s = field(null, { x: 6, z: -13 });
      for (let i = 0; i < 4 / STEP; i++) s.world.step(new Map());
      for (let i = 0; i < 5; i++) s.world.step(new Map([[s.me.id, { ...IDLE, move: { x: -1, z: 0 } }]]));
      const { guard } = rise(s, 0);
      s.world.fire(s.enemy, CHAMPIONS.archer.basic, { x: -1, z: 0 });
      s.run(0.6, { ...IDLE, move: { x: -1, z: 0 } });
      expect(guard.alive).toBe(false);
      expect(s.me.hp).toBe(s.me.def.hp);
    });
  });

  it('finds the nearest free spot at a wall, and never locks him in', () => {
    const { world, me } = start();
    const spots = { corner: [-20.4, 16.4], wall: [0, 16.4] };
    for (const [where, [x, z]] of Object.entries(spots)) {
      for (let turn = 0; turn < 8; turn++) {
        put(me, x, z);
        me.facing = (turn * Math.PI) / 4;
        const three = [0, 1, 2].map(() => raise(world, me, most)!);
        for (const u of three) {
          expect(Math.hypot(u.x - me.x, u.z - me.z), `${where}, ${turn}`).toBeGreaterThan(me.def.radius + u.def.radius);
          for (const o of three) if (o !== u) expect(Math.hypot(u.x - o.x, u.z - o.z)).toBeGreaterThan(2 * u.def.radius);
          expect(resolveCollisions(u.body, world.solids)).toMatchObject({ x: u.x, z: u.z });
        }
        // The skeletons do nothing, so he has to get past them by himself.
        for (let t = 0; t < 1.5; t += STEP) world.step(new Map([[me.id, { ...IDLE, move: { x: x ? 0.7 : 0, z: -0.7 } }]]));
        expect(Math.hypot(me.x - x, me.z - z), `${where}, ${turn}`).toBeGreaterThan(2);
        for (const u of three) world.damage(u, 1e9);
      }
    }
  });

  it('gets a third of a hit for each hit of a skeleton on a player, none on a skeleton, and none while he is dead', () => {
    const match = new Match(map, { teams: [1, 1], bots: [[], ['necromancer']], boxes: false }, [{ team: 1, champion: 'necromancer' }], 1);
    const { world } = match;
    const [me, enemy] = world.players;
    const [mine, theirs] = [raise(world, me)!, raise(world, enemy)!];
    /** One swing of my skeleton at someone beside it. */
    const swing = (at: Unit) => {
      for (const [i, u] of [me, enemy, theirs].entries()) put(u, -6 + 6 * i, -14);
      put(mine, at.x - 1, at.z);
      const hit: SimEvent[] = [];
      for (let i = 0; i < 1.2 / STEP; i++) hit.push(...world.step(new Map([[mine.id, i ? IDLE : shoot(1, 0)]])).filter((e) => e.type === 'hit' && e.unit === at.id));
      expect(hit).toHaveLength(1);
    };
    for (let i = 0; i < 4 / STEP; i++) world.step(new Map());
    const { chargeHits, specialHitCharge } = necromancer.skill;
    for (let i = 1; i <= 3; i++) {
      swing(enemy);
      expect(me.superCharge).toBeCloseTo((i * specialHitCharge) / chargeHits);
    }
    expect(me.superCharge).toBeCloseTo(1 / chargeHits);
    const before = me.superCharge;
    swing(theirs);
    expect(me.superCharge).toBe(before);
    expect(enemy.superCharge).toBe(0);
    world.damage(me, 1e9);
    swing(enemy);
    expect(me.superCharge).toBe(0);
  });

  it('charges with three of his own hits on players', () => {
    const { me, enemy, run } = start();
    run(4);
    put(me, 0, -7);
    put(enemy, 0, -2);
    let hits = 0;
    while (me.superCharge < 1 && hits < 9) hits += run(STEP, shoot(0, 1)).filter((e) => e.type === 'shotHit').length;
    expect(hits).toBe(necromancer.skill.chargeHits);
  });

  it('is aimed at like everyone by a tap, which can be told to prefer players', () => {
    const { world, me, enemy, run } = start();
    // Until the shield of the start is gone.
    run(4);
    const guard = raise(world, me)!;
    put(enemy, 0, -7);
    put(me, 6, -7);
    put(guard, 0, -5);
    expect(autoAim(enemy, world.units, world.solids)!.dir.z).toBeCloseTo(1);
    TAP.prefersPlayers = true;
    expect(autoAim(enemy, world.units, world.solids)!.dir.x).toBeCloseTo(1);
    // Alone it is still a target.
    world.damage(me, 1e9);
    expect(autoAim(enemy, world.units, world.solids)!.dir.z).toBeCloseTo(1);
    TAP.prefersPlayers = false;
  });

  it('is played by bots, which bring skeletons as soon as they can, but replace none', () => {
    const match = new Match(map, { teams: [1, 1], bots: [['necromancer'], ['tank']], boxes: false }, [], 2);
    const { world } = match;
    const [me] = world.players;
    let came = 0;
    let replaced = 0;
    for (let t = 0; t < 40 && !world.over; t += STEP) {
      me.superCharge = 1;
      me.hp = me.def.hp;
      const before = world.units.filter((u) => u.owner === me.id && u.alive).length;
      for (const e of match.step(new Map())) {
        if (e.type === 'appear') came++;
        if (e.type === 'death' && before === most && e.by === undefined) replaced++;
      }
    }
    expect(came).toBeGreaterThanOrEqual(most);
    expect(replaced).toBe(0);
  });

  it('gives matches that end, also when everyone is one', { timeout: 60_000 }, () => {
    for (const teams of [[1, 1], [2, 2], [3, 3], Array<number>(8).fill(1)]) {
      for (let seed = 1; seed <= 4; seed++) {
        const match = necromancers(map, teams, seed);
        for (let t = 0; !match.world.over && t < 900; t += STEP) match.step(new Map());
        expect(match.world.over, `${teams.join(' v ')}, seed ${seed}`).toBe(true);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { REGEN } from '../data/rules';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from './map';
import { Match } from './match';
import { autoAim, canSee } from './targeting';
import { IDLE, type Intent } from './unit';
import { STEP, World, type SimEvent } from './world';

const DT = STEP;
const UP = { x: 0, z: -1 };

/** A player of team 1 at the bottom, a Tank of team 2 above, `middle` in between. */
function duel(champion: ChampionKey, middle: string[]) {
  const rows = ['2', ...middle, '1'].map((c) => `X.${c}.X`);
  const enemies = rows.filter((r) => r.includes('2')).map(() => ({ team: 2, def: CHAMPIONS.tank }));
  const world = new World(parseMap(['XXXXX', ...rows, 'XXXXX'].join('\n')), [{ team: 1, def: CHAMPIONS[champion] }, ...enemies]);
  const player = world.units[0];
  const run = (seconds: number, intent: Partial<Intent>) => {
    const events: SimEvent[] = [];
    const intents = new Map([[player.id, { ...IDLE, ...intent }]]);
    for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...world.step(intents));
    return events;
  };
  return { world, run, player, enemy: world.units[1] };
}

describe('World', () => {
  it('lets the Archer hit, kill and remove an enemy', () => {
    const { world, run, player, enemy } = duel('archer', ['.', '.']);
    run(0.5, { aim: UP, attack: true });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    const events = run(25, { aim: UP, attack: true });
    expect(events.filter((e) => e.type === 'death')).toEqual([{ type: 'death', unit: enemy.id, by: player.id, killer: player.id }]);
    expect(world.units).toEqual([player]);
    expect(world.resultFor(1)).toBe('won');
    expect(world.resultFor(2)).toBe('lost');
  });
  it('stops bolts at rocks but not at bushes', () => {
    const rock = duel('archer', ['.', '#', '.']);
    rock.run(2, { aim: UP, attack: true });
    expect(rock.enemy.hp).toBe(rock.enemy.def.hp);
    const bush = duel('archer', ['.', 'B', '.']);
    bush.run(2, { aim: UP, attack: true });
    expect(bush.enemy.hp).toBeLessThan(bush.enemy.def.hp);
  });
  it('lets the Tank hit only what is in front of it', () => {
    const { run, enemy } = duel('tank', []);
    run(0.5, { aim: { x: 0, z: 1 }, attack: true });
    expect(enemy.hp).toBe(enemy.def.hp);
    run(1.5, { aim: UP, attack: true });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
  it('keeps the direction an attack started with, even if the aim changes', () => {
    const { world, run } = duel('archer', ['.', '.']);
    run(DT, { aim: UP, attack: true });
    run(0.2, { aim: { x: 1, z: 0 } });
    expect(world.projectiles[0].dir).toEqual(UP);
  });
  it('still fires when asked slightly too early', () => {
    const { run } = duel('archer', ['.', '.']);
    run(DT, { aim: UP, attack: true });
    run(0.2, {});
    run(DT, { aim: UP, attack: true });
    expect(run(0.3, {}).filter((e) => e.type === 'attack')).toHaveLength(1);
  });
  it('needs a full charge for the skill, and empties it', () => {
    const { run, player } = duel('archer', ['.']);
    // Away from the enemy, because a hit would start the next charge.
    const uses = () => run(1, { aim: { x: 0, z: 1 }, skill: true }).filter((e) => e.type === 'skill').length;
    player.superCharge = 0.99;
    expect(uses()).toBe(0);
    player.superCharge = 1;
    expect(uses()).toBe(1);
    expect(player.superCharge).toBe(0);
  });
  it('lets units, shots and paths through where a rock broke, and leaves the map of the next match whole', () => {
    const { world, run, player, enemy } = duel('archer', ['.', '#', '.']);
    const whole = parseMap('XXXXX\nX.2.X\nX.#BX\nX.1.X\nXXXXX');
    const other = new World(whole, [{ team: 1, def: CHAMPIONS.archer }, { team: 2, def: CHAMPIONS.tank }]);
    const solids = other.solids;
    other.breakCover({ x: 0, z: 0 }, 2);
    expect([other.map.rocks, other.map.bushes]).toEqual([[], []]);
    expect(other.solids).toBe(solids);
    expect([whole.rocks.length, whole.bushes.length]).toEqual([1, 1]);

    expect(world.paths.clear(player, enemy, 0.5)).toBe(false);
    world.breakCover(world.map.rocks[0], 1);
    expect(world.paths.clear(player, enemy, 0.5)).toBe(true);
    run(0.8, { aim: UP, attack: true });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
  it('never lets a running unit through the border', () => {
    const { world, run, player } = duel('archer', ['.']);
    run(3, { move: { x: 1, z: 0 } });
    expect(player.x).toBeCloseTo(world.map.halfWidth - 2 - player.def.radius);
  });
});

describe('skills', () => {
  it('Heavy Arrow pierces, hits each enemy once and stuns for 1.2 s', () => {
    const { world, run, player, enemy } = duel('archer', ['2', '.']);
    player.superCharge = 1;
    const other = world.units[2];
    run(DT, { aim: UP, skill: true });
    const events = run(1.1, {});
    for (const u of [enemy, other]) {
      expect(u.def.hp - u.hp).toBe(45);
      expect(events.filter((e) => e.type === 'shotHit' && e.unit === u.id)).toHaveLength(1);
      expect(u.status.has('stun')).toBe(true);
    }
    run(1.2, {});
    expect(enemy.status.has('stun')).toBe(false);
  });
  it('Heavy Arrow stops at rocks', () => {
    const { run, player, enemy } = duel('archer', ['#', '.']);
    player.superCharge = 1;
    run(DT, { aim: UP, skill: true });
    run(2, {});
    expect(enemy.hp).toBe(enemy.def.hp);
  });
  it('a stunned unit cannot move or attack, and an interrupted skill is ready again', () => {
    const { world, run, player } = duel('archer', ['.']);
    player.superCharge = 1;
    run(DT, { aim: UP, skill: true });
    world.applyStatus(player, { kind: 'stun', time: 1 });
    const before = { x: player.x, ammo: player.attack.ammo };
    const events = run(0.9, { move: { x: 1, z: 0 }, aim: UP, attack: true });
    expect(events.filter((e) => e.type === 'attack' || e.type === 'skillLanded')).toEqual([]);
    expect({ x: player.x, ammo: player.attack.ammo }).toEqual(before);
    expect(player.superCharge).toBe(1);
  });
  it('Bulwark blocks its share of damage until it ends', () => {
    const [shield] = CHAMPIONS.tank.skill.effect.statuses;
    const taken = 50 * (1 - shield.amount);
    const { world, run, player } = duel('tank', ['.']);
    player.superCharge = 1;
    run(DT, { skill: true });
    world.damage(player, 50);
    expect(player.def.hp - player.hp).toBeCloseTo(taken);
    run(shield.time, {});
    world.damage(player, 50);
    expect(player.def.hp - player.hp).toBeCloseTo(taken + 50);
  });
  it('a full shield blocks all damage but not a stun', () => {
    const { world, run, player } = duel('tank', ['.']);
    world.applyStatus(player, { kind: 'shield', time: 1.5, amount: 1 });
    world.damage(player, 1000);
    world.applyStatus(player, { kind: 'stun', time: 1 });
    expect(player.hp).toBe(player.def.hp);
    expect(player.status.canAct).toBe(false);
    expect(run(0.5, { aim: UP, attack: true }).filter((e) => e.type === 'attack')).toEqual([]);
  });
  it('shows the same range that the Heavy Arrow flies', () => {
    const { aim, effect } = CHAMPIONS.archer.skill;
    expect(aim.length).toBe(effect.shot.range);
  });
  it('heals up to full HP, and poison can kill', () => {
    const { world, run, player, enemy } = duel('archer', ['.']);
    world.damage(player, 10);
    world.applyStatus(player, { kind: 'heal', time: 2, amount: 20 });
    world.applyStatus(enemy, { kind: 'poison', time: 2, amount: 1000 });
    run(1, {});
    expect(player.hp).toBe(player.def.hp);
    expect(enemy.alive).toBe(false);
  });
});

describe('healing circle', () => {
  const { heal, damage, time } = CHAMPIONS.healer.skill.effect;
  const { castRange, radius } = CHAMPIONS.healer.skill.aim;
  /** A Healer and an Archer of team 1 side by side, and a Tank of team 2 far above them. All are hurt. */
  const scene = () => {
    const rows = ['XXXXXXXXX', 'X...2...X', ...Array(8).fill('X.......X'), 'X...11..X', 'XXXXXXXXX'];
    const world = new World(parseMap(rows.join('\n')), [
      { team: 1, def: CHAMPIONS.healer },
      { team: 1, def: CHAMPIONS.archer },
      { team: 2, def: CHAMPIONS.tank },
    ]);
    const [healer, mate, enemy] = world.units;
    for (const u of world.units) u.hp = 50;
    const run = (seconds: number, intent: Partial<Intent> = {}) => {
      const events: SimEvent[] = [];
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        // Healing outside combat would come on top.
        for (const u of world.units) u.calmFor = 0;
        events.push(...world.step(new Map([[healer.id, { ...IDLE, ...intent }]])));
      }
      return events;
    };
    const cast = (intent: Partial<Intent> = {}) => {
      healer.superCharge = 1;
      run(DT, { skill: true, ...intent });
      run(CHAMPIONS.healer.skill.windup + DT);
    };
    return { world, healer, mate, enemy, run, cast };
  };

  it('heals the Healer and her mates, hurts enemies, and is gone after its time', () => {
    const { world, healer, mate, enemy, run, cast } = scene();
    Object.assign(enemy, { x: healer.x, z: healer.z - radius + 0.5, hp: 200 });
    cast();
    expect(world.arena.areas).toHaveLength(1);
    const events = run(time + 0.1);
    expect(healer.hp).toBeCloseTo(50 + heal * time);
    expect(mate.hp).toBeCloseTo(50 + heal * time);
    expect(enemy.hp).toBeCloseTo(200 - damage * time);
    expect(world.arena.areas).toHaveLength(0);
    expect(events.filter((e) => e.type === 'landed')).toHaveLength(1);
    run(1);
    expect(healer.hp).toBeCloseTo(50 + heal * time);
  });
  it('goes to the spot it was aimed at, also if she runs on', () => {
    const { world, healer, cast } = scene();
    const { x, z } = healer;
    cast({ aim: UP, reach: 0.5, move: { x: -1, z: 0 } });
    expect(healer.x).toBeLessThan(x);
    expect(world.arena.areas[0].x).toBeCloseTo(x);
    expect(world.arena.areas[0].z).toBeCloseTo(z - castRange / 2);
  });
  it('gives her the kill, and does not charge her special', () => {
    const { healer, enemy, run, cast } = scene();
    Object.assign(enemy, { x: healer.x, z: healer.z - 1.5, hp: 5 });
    cast();
    expect(run(1)).toContainEqual({ type: 'death', unit: enemy.id, by: healer.id, killer: healer.id });
    expect(healer.superCharge).toBe(0);
  });
  it('does not heal more if several lie over each other', () => {
    const { mate, run, cast } = scene();
    cast();
    cast();
    const { hp } = mate;
    run(2);
    expect(mate.hp).toBeCloseTo(hp + heal * 2);
  });
});

describe('super charge', () => {
  it('fills after as many hits as the data says', () => {
    for (const champion of ['archer', 'tank'] as const) {
      const hits = CHAMPIONS[champion].skill.chargeHits;
      const { run, player } = duel(champion, []);
      let landed = 0;
      while (landed < hits) {
        expect(player.superCharge).toBeLessThan(1);
        landed += run(DT, { aim: UP, attack: true }).filter((e) => e.type === 'hit').length;
      }
      expect(player.superCharge).toBe(1);
      expect(player.skillReady).toBe(true);
    }
  });
  it('counts a hit on a shield like any other', () => {
    const { world, run, player, enemy } = duel('tank', []);
    world.applyStatus(enemy, { kind: 'shield', time: 5, amount: 1 });
    run(0.5, { aim: UP, attack: true });
    expect(enemy.hp).toBe(enemy.def.hp);
    expect(player.superCharge).toBeCloseTo(1 / CHAMPIONS.tank.skill.chargeHits);
  });
  it('counts every enemy that one swing hits', () => {
    const map = parseMap(['XXXXX', 'X2.3X', 'X.1.X', 'XXXXX'].join('\n'));
    const world = new World(map, [CHAMPIONS.tank, CHAMPIONS.archer, CHAMPIONS.archer].map((def, i) => ({ team: i + 1, def })));
    const [player, ...enemies] = world.units;
    enemies.forEach((e, i) => Object.assign(e, { x: player.x + (i ? 0.8 : -0.8), z: player.z - 1.6 }));
    for (let i = 0; i < 0.5 / DT; i++) world.step(new Map([[player.id, { ...IDLE, aim: UP, attack: true }]]));
    for (const e of enemies) expect(e.hp).toBeLessThan(e.def.hp);
    expect(player.superCharge).toBeCloseTo(2 / CHAMPIONS.tank.skill.chargeHits);
  });
  it('does not charge from damage taken', () => {
    const { world, player, enemy } = duel('archer', ['.']);
    world.damage(player, 50, enemy);
    expect([player.superCharge, enemy.superCharge]).toEqual([0, 0]);
  });
  it('charges from each enemy the special hits, at the rate of the champion', () => {
    for (const rate of [0, 0.5]) {
      const { run, player, enemy } = duel('archer', ['2', '2', '.']);
      const skill = { ...CHAMPIONS.archer.skill, chargeHits: 4, specialHitCharge: rate };
      Object.assign(player, { def: { ...player.def, skill } });
      player.superCharge = 1;
      run(DT, { aim: UP, skill: true });
      run(1.5, {});
      expect(enemy.hp).toBeLessThan(enemy.def.hp);
      expect(player.superCharge).toBeCloseTo((3 * rate) / 4);
    }
  });
  it('gives damage over time to the unit that caused it', () => {
    const { world, run, player, enemy } = duel('archer', ['.']);
    const poison = { kind: 'poison', time: 2, amount: 20 } as const;
    world.applyStatus(enemy, { ...poison, amount: 1000 }, player);
    expect(run(0.6, {})).toContainEqual({ type: 'death', unit: enemy.id, by: player.id, killer: player.id });
  });
  it('counts the basic hit that poisons, not the poison ticks', () => {
    const { world, run, player, enemy } = duel('archer', ['.']);
    const shot = { ...CHAMPIONS.archer.basic, onHit: { kind: 'poison', time: 1, amount: 20 } } as const;
    Object.assign(player, { def: { ...player.def, basic: shot } });
    world.fire(player, shot, UP);
    run(2, {});
    expect(enemy.def.hp - enemy.hp).toBeCloseTo(shot.damage + 20);
    expect(player.superCharge).toBeCloseTo(1 / 4);
  });
  it('is lost on death', () => {
    const { world, player } = duel('archer', ['.']);
    player.superCharge = 1;
    world.damage(player, 1000);
    expect(player.superCharge).toBe(0);
    expect(player.skillReady).toBe(false);
  });
});

describe('healing outside combat', () => {
  const { delay, rate } = REGEN;
  it('starts after the delay, at the given rate, and stops at full HP', () => {
    const { world, run, player } = duel('archer', ['.']);
    world.damage(player, 100);
    run(delay - 0.1, {});
    expect(player.hp).toBe(player.def.hp - 100);
    run(1.1, {});
    expect(player.regenerating).toBe(true);
    expect(player.hp - (player.def.hp - 100)).toBeCloseTo(player.def.hp * rate, 0);
    run(20, {});
    expect(player.hp).toBe(player.def.hp);
    expect(player.regenerating).toBe(false);
  });
  it('waits again after taking damage and after attacking, hit or miss', () => {
    const { world, run, player } = duel('archer', ['#', '.']);
    const fights: [string, () => void][] = [
      ['hurt', () => world.damage(player, 1)],
      ['a shot that misses', () => run(DT, { aim: UP, attack: true })],
      ['the special', () => run(DT, { aim: UP, skill: true })],
    ];
    for (const [name, fight] of fights) {
      player.hp = 20;
      player.superCharge = 1;
      run(delay + 0.5, {});
      expect(player.regenerating, name).toBe(true);
      fight();
      expect(player.regenerating, name).toBe(false);
      const { hp } = player;
      run(delay - 0.1, {});
      expect(player.hp, name).toBe(hp);
      run(0.3, {});
      expect(player.hp, name).toBeGreaterThan(hp);
    }
  });
  it('goes on while damage over time hurts someone else', () => {
    const { world, run, player, enemy } = duel('archer', ['.']);
    world.damage(player, 100);
    run(delay + 0.5, {});
    world.applyStatus(enemy, { kind: 'poison', time: 2, amount: 10 }, player);
    run(1, {});
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    expect(player.regenerating).toBe(true);
  });
  it('does not bring back the dead', () => {
    const { world, run, player } = duel('archer', ['.']);
    world.damage(player, 1000);
    run(1, {});
    expect(player.regenerating).toBe(false);
    expect(player.hp).toBe(0);
  });
});

describe('autoAim', () => {
  it('prefers an enemy in the open over a closer one behind a rock', () => {
    const map = parseMap(['XXXXXXX', 'X..2..X', 'X..#..X', 'X..1.2X', 'X.....X', 'XXXXXXX'].join('\n'));
    const { archer, tank } = CHAMPIONS;
    const world = new World(map, [{ team: 1, def: archer }, { team: 2, def: tank }, { team: 2, def: tank }]);
    expect(autoAim(world.units[0], world.units, world.solids)).toEqual({ dir: { x: 1, z: 0 }, distance: 4 });
  });
  it('ignores enemies hidden in a bush until they are close', () => {
    const { world, player, enemy, run } = duel('archer', ['B', '.', '.']);
    enemy.z += 2;
    run(DT, {});
    expect(autoAim(player, world.units, world.solids)).toBeNull();
    player.z = enemy.z + 2;
    expect(autoAim(player, world.units, world.solids)?.dir).toEqual(UP);
  });
});

describe('teams', () => {
  const map = parseMap(['XXXXXX', 'X1.2.X', 'X3..4X', 'XXXXXX'].join('\n'));
  const { archer, tank } = CHAMPIONS;
  const four = () => new World(map, [1, 2, 3, 4].map((team) => ({ team, def: archer })));
  const kill = (world: World, ...teams: number[]) => {
    for (const u of world.units) if (teams.includes(u.team)) world.damage(u, 1000);
    world.step(new Map());
  };

  it('ranks teams in the order they fall', () => {
    const world = four();
    kill(world, 3);
    expect(world.resultFor(3)).toBe('lost');
    expect(world.resultFor(1)).toBe('playing');
    kill(world, 1);
    expect(world.over).toBe(false);
    kill(world, 4);
    expect(world.over).toBe(true);
    expect([1, 2, 3, 4].map((t) => world.places.get(t))).toEqual([3, 1, 4, 2]);
  });
  it('calls it a draw if the last teams fall together', () => {
    const world = four();
    kill(world, 1, 2);
    kill(world, 3, 4);
    expect([1, 2, 3, 4].map((t) => world.resultFor(t))).toEqual(['lost', 'lost', 'draw', 'draw']);
  });
  it('plays on while a team mate is alive', () => {
    const pairs = parseMap(['XXXX', 'X11X', 'X22X', 'XXXX'].join('\n'));
    const world = new World(pairs, [1, 1, 2, 2].map((team) => ({ team, def: archer })));
    world.damage(world.units[0], 1000);
    world.step(new Map());
    expect(world.resultFor(1)).toBe('playing');
  });
  it('never hurts a team mate', () => {
    const line = parseMap(['XXX', 'X2X', 'X1X', 'X1X', 'XXX'].join('\n'));
    const world = new World(line, [{ team: 1, def: archer }, { team: 1, def: archer }, { team: 2, def: tank }]);
    const [shooter, mate, enemy] = [...world.units].sort((a, b) => b.z - a.z);
    for (let i = 0; i < 30; i++) world.step(new Map([[shooter.id, { ...IDLE, aim: UP, attack: true }]]));
    expect(mate.hp).toBe(mate.def.hp);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
  it('explains a map with too few spawns', () => {
    expect(() => new World(map, [1, 1].map((team) => ({ team, def: archer })))).toThrow('member 2 of team 1');
  });
});

describe('bushes', () => {
  it('hide a unit from the other team only, until it attacks or someone comes close', () => {
    const { world, run, player, enemy } = duel('archer', ['B', '.', '.']);
    enemy.z += 2;
    run(DT, {});
    const seen = () => canSee(1, enemy, world.units);
    expect(seen()).toBe(false);
    expect(canSee(2, enemy, world.units)).toBe(true);
    world.step(new Map([[enemy.id, { ...IDLE, attack: true }]]));
    expect(seen()).toBe(true);
    run(1.3, {});
    expect(seen()).toBe(false);
    player.z = enemy.z + 2;
    expect(seen()).toBe(true);
  });
  it('stop hiding a unit for 1 s after any damage', () => {
    const { world, run, player, enemy } = duel('archer', ['B', '.', '.']);
    enemy.z += 2;
    run(DT, {});
    const seen = () => canSee(1, enemy, world.units);
    const hurt = [
      () => world.damage(enemy, 1, player),
      () => {
        world.applyStatus(enemy, { kind: 'poison', time: 0.5, amount: 10 }, player);
        run(0.5, {});
      },
    ];
    for (const act of hurt) {
      expect(seen()).toBe(false);
      act();
      expect(seen()).toBe(true);
      run(0.9, {});
      expect(seen()).toBe(true);
      run(0.2, {});
      expect(seen()).toBe(false);
    }
  });
});

describe('simulation boundary', () => {
  const sources = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  it('imports nothing from rendering, input, UI or libraries', () => {
    for (const [file, code] of Object.entries(sources)) {
      if (file.endsWith('.test.ts')) continue;
      for (const [, path] of code.matchAll(/from '([^']+)'/g)) {
        expect(path, `${file} imports ${path}`).toMatch(/^(\.\/|\.\.\/data\/)/);
      }
    }
  });
});

describe('the count at the start of a match', () => {
  const run = (match: Match, seconds: number) => {
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...match.step(new Map([[match.people[0], { ...IDLE, move: { x: 1, z: 0 }, attack: true }]])));
    return events;
  };
  const make = (countdown: number) => new Match(parseMap(arena01), { teams: [1, 1, 1], meteors: true, countdown }, [{ team: 1, champion: 'archer' }], 5);

  it('lets nobody do anything, bots neither, and hurts nobody', () => {
    const match = make(3);
    const before = JSON.stringify(match.world.all.map((u) => u.save()));
    expect(run(match, 3 - STEP)).toEqual([]);
    expect(match.world.startsIn).toBeCloseTo(STEP);
    run(match, STEP);
    expect(match.world.startsIn).toBe(0);
    expect(JSON.stringify(match.world.all.map((u) => u.save()))).toBe(before);
    expect(run(match, 1).length).toBeGreaterThan(0);
  });
  it('moves everything else back by as long, boxes and meteors too', () => {
    const [late, plain] = [make(3), make(0)];
    run(late, 3);
    expect(run(late, 70)).toEqual(run(plain, 70));
  });
});

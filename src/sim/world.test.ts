import { describe, expect, it } from 'vitest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { ENEMY_UNITS } from '../data/enemies';
import { parseMap } from './map';
import { autoAim } from './targeting';
import { IDLE, type Intent } from './unit';
import { World, type SimEvent } from './world';

const DT = 1 / 60;
const UP = { x: 0, z: -1 };

/** Player at the bottom, one enemy `gap` tiles above, `middle` in between. */
function duel(champion: ChampionKey, middle: string[]) {
  const rows = ['E', ...middle, 'P'].map((c) => `X.${c}.X`);
  const world = new World(parseMap(['XXXXX', ...rows, 'XXXXX'].join('\n')), CHAMPIONS[champion], ENEMY_UNITS);
  const run = (seconds: number, intent: Partial<Intent>) => {
    const events: SimEvent[] = [];
    const intents = new Map([[world.player.id, { ...IDLE, ...intent }]]);
    for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...world.step(intents, DT));
    return events;
  };
  return { world, run, enemy: world.units[1] };
}

describe('World', () => {
  it('lets the Archer hit, kill and remove an enemy', () => {
    const { world, run, enemy } = duel('archer', ['.', '.']);
    run(0.5, { aim: UP, attack: true });
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    const events = run(12, { aim: UP, attack: true });
    expect(events.filter((e) => e.type === 'death')).toEqual([{ type: 'death', unit: enemy.id }]);
    expect(world.units).toEqual([world.player]);
    expect(world.result).toBe('won');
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
  it('puts skills on cooldown', () => {
    const { world, run } = duel('archer', ['.']);
    expect(run(1, { aim: UP, skill: true }).filter((e) => e.type === 'skill')).toHaveLength(1);
    expect(world.player.skillCooldown).toBeGreaterThan(0);
  });
  it('gives rocks HP', () => {
    expect(duel('archer', ['#']).world.rocks[0].hp).toBeGreaterThan(0);
  });
  it('never lets a running unit through the border', () => {
    const { world, run } = duel('archer', ['.']);
    run(3, { move: { x: 1, z: 0 } });
    expect(world.player.x).toBeCloseTo(world.map.halfWidth - 2 - world.player.def.radius);
  });
});

describe('skills', () => {
  it('Heavy Arrow pierces, hits each enemy once and stuns for 1.2 s', () => {
    const { world, run, enemy } = duel('archer', ['E', '.']);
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
    const { run, enemy } = duel('archer', ['#', '.']);
    run(DT, { aim: UP, skill: true });
    run(2, {});
    expect(enemy.hp).toBe(enemy.def.hp);
  });
  it('a stunned unit cannot move or attack, and an interrupted skill is ready again', () => {
    const { world, run } = duel('archer', ['.']);
    const { player } = world;
    run(DT, { aim: UP, skill: true });
    world.applyStatus(player, { kind: 'stun', time: 1 });
    const before = { x: player.x, ammo: player.attack.ammo };
    const events = run(0.9, { move: { x: 1, z: 0 }, aim: UP, attack: true });
    expect(events.filter((e) => e.type === 'attack' || e.type === 'skillLanded')).toEqual([]);
    expect({ x: player.x, ammo: player.attack.ammo }).toEqual(before);
    expect(player.skillCooldown).toBe(0);
  });
  it('Bulwark blocks 60% of damage for 3 s', () => {
    const { world, run } = duel('tank', ['.']);
    const { player } = world;
    run(DT, { skill: true });
    world.damage(player, 50);
    expect(player.def.hp - player.hp).toBeCloseTo(20);
    run(3, {});
    world.damage(player, 50);
    expect(player.def.hp - player.hp).toBeCloseTo(70);
  });
  it('shows the same range that the Heavy Arrow flies', () => {
    const { aim, effect } = CHAMPIONS.archer.skill;
    expect(aim.length).toBe(effect.shot.range);
  });
  it('heals up to full HP, and poison can kill', () => {
    const { world, run, enemy } = duel('archer', ['.']);
    world.damage(world.player, 10);
    world.applyStatus(world.player, { kind: 'heal', time: 2, amount: 20 });
    world.applyStatus(enemy, { kind: 'poison', time: 2, amount: 1000 });
    run(1, {});
    expect(world.player.hp).toBe(world.player.def.hp);
    expect(enemy.alive).toBe(false);
  });
});

describe('autoAim', () => {
  it('prefers an enemy in the open over a closer one behind a rock', () => {
    const map = parseMap(['XXXXXXX', 'X..E..X', 'X..#..X', 'X..P.EX', 'X.....X', 'XXXXXXX'].join('\n'));
    const world = new World(map, CHAMPIONS.archer, ENEMY_UNITS);
    expect(autoAim(world.player, world.units, world.solids)).toEqual({ dir: { x: 1, z: 0 }, distance: 4 });
  });
  it('ignores enemies hidden in a bush until they are close', () => {
    const { world, enemy, run } = duel('archer', ['B', '.', '.']);
    enemy.z += 2;
    run(DT, {});
    expect(autoAim(world.player, world.units, world.solids)).toBeNull();
    world.player.z = enemy.z + 2;
    expect(autoAim(world.player, world.units, world.solids)?.dir).toEqual(UP);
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

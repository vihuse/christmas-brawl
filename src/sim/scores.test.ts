import { describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import { CHAMPIONS } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { CREDIT_TIME } from '../data/rules';
import { parseMap } from './map';
import { Match } from './match';
import { raise } from './necromancers';
import { STEP, World } from './world';

const OPEN = ['XXXXXXXXXXX', 'X.........X', 'X....2....X', 'X...12....X', 'X...13....X', 'X...33....X', 'X...444...X', 'X.........X', 'XXXXXXXXXXX'];

/** Archers who stand still. A skeleton for each. */
function stage(...teams: number[]) {
  const slots = teams.map((team) => ({ team, def: CHAMPIONS.archer }));
  const helpers = teams.map((team, owner) => ({ team, owner, def: SKELETON_DEF, kind: SKELETON }));
  const world = new World(parseMap(OPEN.join('\n')), slots, { helpers });
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) world.step(new Map());
  };
  const kda = () => world.scores.map((s) => [s.kills, s.deaths, s.assists]);
  return { world, run, kda, all: world.players };
}

describe('scores', () => {
  it('gives the kill to the last who hurt the victim, and an assist to a mate who did', () => {
    const { world, kda, all } = stage(1, 1, 2, 2);
    const [a, b, c] = all;
    world.damage(c, 10, a);
    world.damage(c, 10, b);
    world.damage(c, 10, a);
    world.damage(c, 1e9, b);
    expect(kda()).toEqual([[0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 0]]);
  });

  it('gives it to them too if a meteor or a barrel of nobody finishes the job, but not after 10 s', () => {
    for (const [wait, kills] of [[CREDIT_TIME - 0.5, 1], [CREDIT_TIME + 0.5, 0]]) {
      const { world, run, kda, all } = stage(1, 2);
      world.damage(all[1], 10, all[0]);
      run(wait);
      world.damage(all[1], 1e9);
      expect(kda()).toEqual([[kills, 0, 0], [0, 1, 0]]);
    }
  });

  it('tells with the death who gets the kill, and whether a meteor or an explosion did it', () => {
    const land = (kind: 'meteor' | 'blast', hurt: boolean) => {
      const { world, all } = stage(1, 2, 3);
      const [me, enemy] = all;
      if (hurt) world.damage(enemy, 10, world.units.find((u) => u.owner === me.id) ?? me);
      world.mark({ kind, x: enemy.x, z: enemy.z, radius: 0.1, left: 0, damage: 1e9, breaksCover: false });
      return world.step(new Map()).filter((e) => e.type === 'death');
    };
    expect(land('meteor', true)).toEqual([{ type: 'death', unit: 1, killer: 0, cause: 'meteor' }]);
    expect(land('blast', false)).toEqual([{ type: 'death', unit: 1, cause: 'blast' }]);
  });

  it('gives an assist to every other player in a free-for-all, and in teams none to another team', () => {
    const alone = stage(1, 2, 3);
    alone.world.damage(alone.all[2], 10, alone.all[0]);
    alone.world.damage(alone.all[2], 1e9, alone.all[1]);
    expect(alone.kda()).toEqual([[0, 0, 1], [1, 0, 0], [0, 1, 0]]);
    const teams = stage(1, 2, 2, 3, 3);
    teams.world.damage(teams.all[3], 10, teams.all[0]);
    teams.world.damage(teams.all[3], 1e9, teams.all[1]);
    expect(teams.kda()[0]).toEqual([0, 0, 0]);
  });

  it('gives nothing for the own barrel, also if it hurts mates, and remembers the enemy before it', () => {
    const { world, kda, all } = stage(1, 1, 2);
    const [me, mate, enemy] = all;
    world.damage(mate, 10, enemy);
    world.damage(mate, 1e9, me);
    world.damage(me, 1e9, me);
    expect(kda()).toEqual([[0, 1, 0], [0, 1, 0], [1, 0, 0]]);
    expect(world.scores[0].damage).toBe(0);
  });

  it('begins again after a death', () => {
    const { world, run, kda, all } = stage(1, 1, 2, 2);
    world.damage(all[0], 1e9, all[2]);
    run(0.1);
    all[0].respawn({ x: 0, z: 0 }, 0);
    world.damage(all[0], 1e9, all[3]);
    expect(kda().slice(2)).toEqual([[1, 0, 0], [1, 0, 0]]);
  });

  it('counts a skeleton for its owner, also when that one is dead, and nothing for killing one', () => {
    const { world, kda, all } = stage(1, 2, 3);
    const mine = raise(world, all[0])!;
    world.damage(mine, 5, all[1]);
    expect(kda().flat().every((n) => n === 0)).toBe(true);
    expect(world.scores[1].damage).toBe(0);
    const other = raise(world, all[0])!;
    world.damage(all[0], 1e9);
    world.damage(all[1], 1e9, other);
    expect(kda()).toEqual([[1, 1, 0], [0, 1, 0], [0, 0, 0]]);
    expect(world.scores[0].damage).toBe(all[1].def.hp);
  });

  it('counts only HP that is really lost: no shield, no more than there was, and not after a hit that a shield stopped', () => {
    const { world, kda, all } = stage(1, 2, 3);
    all[1].addStatus({ kind: 'shield', time: 5, amount: 1 });
    world.damage(all[1], 50, all[0]);
    expect(world.scores[0].damage).toBe(0);
    all[1].status.remove('shield');
    world.damage(all[1], 1e9);
    expect(kda()[0]).toEqual([0, 0, 0]);
    world.damage(all[2], 1e9, all[0]);
    expect(world.scores[0].damage).toBe(all[2].def.hp);
  });

  it('counts poison for who caused it', () => {
    const { world, run, all } = stage(1, 2);
    world.applyStatus(all[1], { kind: 'poison', time: 4, amount: 15 }, all[0]);
    run(5);
    expect(world.scores[0].damage).toBeCloseTo(60);
  });

  it('counts what a circle and a box give back, but not what comes by itself', () => {
    const { world, run, all } = stage(1, 1, 2);
    const [healer, mate, enemy] = all;
    mate.hp = 50;
    run(8);
    expect(world.scores.map((s) => s.healing)).toEqual([0, 0, 0]);
    mate.hp = 50;
    mate.enterCombat();
    world.mark({ kind: 'heal', x: mate.x, z: mate.z, radius: 0.3, left: 1, damage: 0, breaksCover: false, by: healer.id, field: { team: 1, heal: 18, damage: 0 } });
    run(1.1);
    expect(world.scores[0].healing).toBeCloseTo(18);
    world.heal(mate, enemy.def.hp * BOXES.heal.share, mate);
    expect(world.scores[1].healing).toBeGreaterThan(0);
    mate.hp = mate.def.hp;
    const { healing } = world.scores[0];
    world.heal(mate, 100, healer);
    expect(world.scores[0].healing).toBe(healing);
  });

  it('stops with the match', () => {
    const { world, run, kda, all } = stage(1, 2);
    world.damage(all[1], 1e9, all[0]);
    run(STEP);
    world.damage(all[0], 1e9);
    expect(kda()).toEqual([[1, 0, 0], [0, 1, 0]]);
  });

  it('adds up in whole matches: a kill needs a death, and the same seed gives the same scores', () => {
    const map = parseMap(arena01);
    let kills = 0;
    let deaths = 0;
    for (const teams of [[2, 2, 2], [3, 3], [1, 1, 1, 1, 1, 1]]) {
      const play = () => {
        const match = new Match(map, { teams, meteors: true }, [], 7);
        let died = 0;
        for (let i = 0; i < 30 * 600 && !match.world.over; i++) died += match.step(new Map()).filter((e) => e.type === 'death' && match.world.all[e.unit].kind.player).length;
        expect(match.world.scores.reduce((sum, s) => sum + s.deaths, 0)).toBe(died);
        return match.world.scores;
      };
      const scores = play();
      expect(play()).toEqual(scores);
      for (const s of scores) {
        kills += s.kills;
        deaths += s.deaths;
      }
    }
    expect(kills).toBeGreaterThan(0.8 * deaths);
    expect(kills).toBeLessThanOrEqual(deaths);
  });
});

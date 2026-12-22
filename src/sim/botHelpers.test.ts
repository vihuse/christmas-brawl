// Bots and skeletons: these are no team mates, and little to fear.
import { describe, expect, it } from 'vitest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { arena01 } from '../data/maps/arena01';
import { Bot } from './bot';
import { parseMap } from './map';
import { necromancers, raise } from './necromancers';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP, World } from './world';

const map = parseMap(arena01);
const OPEN = ['XXXXXXXXXXX', 'X....2....X', ...Array<string>(6).fill('X.........X'), 'X....1....X', 'XXXXXXXXXXX'];
const put = (unit: Unit, x: number, z: number) => void Object.assign(unit, { x, z });

/** A bot of team 1 against a Tank with three skeletons in reserve. Nobody else moves. */
function stage(champion: ChampionKey) {
  const helpers = [0, 1, 1, 1].map((owner) => ({ team: owner + 1, owner, def: SKELETON_DEF, kind: SKELETON }));
  const world = new World(parseMap(OPEN.join('\n')), [{ team: 1, def: CHAMPIONS[champion] }, { team: 2, def: CHAMPIONS.tank }], { helpers });
  const [me, enemy] = world.players;
  const bot = new Bot(me.id, 3, 'aggressive');
  const run = (seconds: number) => {
    const intents: Intent[] = [];
    for (let i = 0; i < seconds / STEP; i++) {
      intents.push(bot.think(world));
      world.step(new Map([[me.id, intents[i]]]));
    }
    return intents;
  };
  return { world, run, me, enemy, bot };
}

describe('Bots among skeletons', () => {
  it('go for the player, not for a skeleton that is nearer', () => {
    const { world, run, enemy } = stage('archer');
    const skeleton = raise(world, enemy)!;
    put(skeleton, -8, 2);
    run(3);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
    expect(skeleton.alive).toBe(true);
  });

  it('hit one that is right in front of them', () => {
    for (const champion of ['archer', 'tank'] as const) {
      const { world, run, me, enemy } = stage(champion);
      const skeleton = raise(world, enemy)!;
      put(skeleton, me.x + 1.4, me.z);
      run(2);
      expect(skeleton.alive, champion).toBe(false);
    }
  });

  it('do not waste a special on one', () => {
    for (const champion of ['archer', 'tank', 'barbarian'] as const) {
      const { world, run, me, enemy } = stage(champion);
      const skeleton = raise(world, enemy)!;
      world.units.splice(world.units.indexOf(enemy), 1);
      put(skeleton, me.x + 1.4, me.z);
      me.superCharge = 1;
      expect(run(2).some((i) => i.skill), champion).toBe(false);
      expect(skeleton.alive, champion).toBe(false);
    }
  });

  it('do not take their own for a team mate', () => {
    const { world, run, me, bot } = stage('archer');
    const own = raise(world, me)!;
    put(own, -8, 5);
    me.hp = me.def.hp * 0.9;
    run(6);
    expect(['fight', 'retreat']).toContain(bot.plan);
    world.step(new Map([[me.id, IDLE]]));
    expect(own.alive).toBe(true);
  });

  it('hide from three skeletons about as rarely as from none', { timeout: 60_000 }, () => {
    // A team of Necromancers with skeletons, and one that can bring none.
    const hiding = (skeletons: boolean) => {
      let hides = 0;
      let all = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const match = necromancers(map, [2, 2], seed, {}, skeletons ? 3 : 0);
        if (!skeletons) match.world.summon = () => null;
        for (let t = 0; !match.world.over && t < 60; t += STEP) {
          match.step(new Map());
          for (const u of match.world.players) {
            if (!u.alive) continue;
            all++;
            if (match.planOf(u.id) === 'hide') hides++;
          }
        }
      }
      return hides / all;
    };
    expect(hiding(true)).toBeLessThan(hiding(false) + 0.06);
  });
});

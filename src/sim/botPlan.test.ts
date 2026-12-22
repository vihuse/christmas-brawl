import { describe, expect, it } from 'vitest';
import { FLANK, PLANS, type Character } from '../data/bots';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { Bot } from './bot';
import { bushAt } from './map';
import { parseMap } from './map';
import type { Unit } from './unit';
import { STEP, World } from './world';

type Who = [team: number, champion: ChampionKey];

/** Unit 0 is a bot. The others do nothing. */
function stage(rows: string[] | string, who: Who[], character: Character = 'aggressive', seed = 3) {
  const map = parseMap(typeof rows === 'string' ? rows : rows.join('\n'));
  const world = new World(map, who.map(([team, champion]) => ({ team, def: CHAMPIONS[champion] })));
  const bot = new Bot(0, seed, character);
  const path: { x: number; z: number; plan: string; attack: boolean }[] = [];
  const run = (seconds: number, each = () => {}) => {
    for (let i = 0; i < seconds / STEP; i++) {
      const intent = bot.think(world);
      world.step(new Map([[0, intent]]));
      path.push({ x: me.x, z: me.z, plan: bot.plan, attack: intent.attack });
      each();
    }
  };
  const [me, ...others] = world.all as Unit[];
  return { world, bot, run, me, others, path };
}
const put = (u: Unit, x: number, z: number) => Object.assign(u, { x, z });
const apart = (a: Unit, b: Unit) => Math.hypot(a.x - b.x, a.z - b.z);

describe('plans', () => {
  /** Runs this with bots that only differ by chance. */
  const each = <T>(play: (seed: number) => T) => Array.from({ length: 30 }, (_, seed) => play(seed));

  it('outnumbered after the death of its mate: mostly keeps away until the mate is back', () => {
    const all = each((seed) => {
      const { world, bot, run, me, others } = stage(arena01, [[1, 'tank'], [1, 'archer'], [2, 'tank'], [2, 'tank']], 'aggressive', seed);
      const [mate, a, b] = others;
      put(me, -6, 1);
      put(mate, -7, 1);
      put(a, 1, 1);
      put(b, 2, 3);
      run(0.5);
      expect(bot.plan).toBe('fight');
      world.damage(mate, 1e9);
      run(0.2);
      if (bot.plan !== 'hide' && bot.plan !== 'hold') return false;
      run(3);
      return Math.min(apart(me, a), apart(me, b)) > 6;
    });
    const away = all.filter(Boolean).length;
    expect(away).toBeGreaterThan(8);
    expect(away).toBeLessThan(30);
  });

  describe('with a dead mate and more enemies than friends', () => {
    /** A bot whose first mate dies, with enemies that stand still at some distance. */
    const short = (size: 2 | 3, seed: number, champion: ChampionKey = 'archer', enemies = size as number) => {
      const who: Who[] = [...Array.from({ length: size }, (): Who => [1, champion]), ...Array.from({ length: enemies }, (): Who => [2, 'tank'])];
      const s = stage(arena01, who, 'aggressive', seed);
      const mates = s.others.slice(0, size - 1);
      const foes = s.others.slice(size - 1);
      put(s.me, -6, 1);
      mates.forEach((m, i) => put(m, -9, 1 + 2 * i));
      foes.forEach((f, i) => put(f, 2, 1 + 2 * i));
      s.run(0.3);
      s.world.damage(mates[0], 1e9);
      s.run(0.1);
      return { ...s, mates, foes };
    };

    it('they mostly keep their distance, more often in teams of 3', () => {
      const holding = ([2, 3] as const).map((size) => each((seed) => short(size, seed).bot.plan === 'hold').filter(Boolean).length);
      expect(holding[0]).toBeGreaterThan(12);
      expect(holding[0]).toBeLessThan(28);
      expect(holding[1]).toBeGreaterThan(holding[0]);
    });

    it('they back off from an enemy that runs at them, and shoot at it', () => {
      let shots = 0;
      let tried = 0;
      each((seed) => {
        const { bot, world, me, foes } = short(2, seed);
        if (bot.plan !== 'hold') return;
        tried++;
        let sum = 0;
        const chase = 3 / STEP;
        for (let i = 0; i < chase; i++) {
          const intent = bot.think(world);
          const way = { x: me.x - foes[0].x, z: me.z - foes[0].z };
          const d = Math.hypot(way.x, way.z);
          world.step(new Map([[0, intent], [foes[0].id, { move: { x: way.x / d, z: way.z / d }, aim: null, reach: 0, attack: false, skill: false }]]));
          sum += Math.min(...foes.map((f) => apart(me, f)));
          if (intent.attack) shots++;
        }
        expect(sum / chase, `seed ${seed}`).toBeGreaterThan(3);
      });
      expect(shots / tried).toBeGreaterThan(1);
    });

    it('they stop once the mate is back, and do not start if the numbers are even', () => {
      each((seed) => {
        expect(short(2, seed, 'archer', 1).bot.plan).not.toBe('hold');
        const { bot, run, mates, world } = short(2, seed);
        if (bot.plan !== 'hold') return;
        mates[0].respawn(mates[0], 0);
        if (!world.units.includes(mates[0])) world.units.push(mates[0]);
        run(0.2);
        expect(bot.plan).not.toBe('hold');
      });
    });
  });

  it('bots in the same trouble do different things', () => {
    for (const champion of ['archer', 'tank'] as const) {
      const seen = new Set(
        each((seed) => {
          const { bot, run, me, others } = stage(arena01, [[1, champion], [2, 'archer']], 'aggressive', seed);
          put(me, -6, 1);
          put(others[0], 1, 1);
          run(0.3);
          me.hp = me.def.hp * 0.15;
          run(0.1);
          return bot.choice ?? bot.plan;
        }),
      );
      expect(seen.size, champion).toBeGreaterThanOrEqual(4);
    }
  });

  it('they do not all retreat at the same HP', () => {
    const limits = each((seed) => {
      const { bot, run, me, others } = stage(arena01, [[1, 'tank'], [2, 'tank']], 'aggressive', seed);
      put(me, -6, 1);
      put(others[0], 1, 1);
      for (let share = 0.6; share > 0.05; share -= 0.02) {
        me.hp = me.def.hp * share;
        run(STEP);
        if (bot.choice) return share;
      }
      return 0;
    }).filter((limit) => limit > 0);
    expect(Math.max(...limits) - Math.min(...limits)).toBeGreaterThan(0.1);
  });

  it('outnumbered, but the enemy is almost dead: finishes it', () => {
    const { world, run, me, others } = stage(arena01, [[1, 'tank'], [1, 'archer'], [2, 'tank'], [2, 'tank']]);
    const [mate, a, b] = others;
    put(me, -6, 1);
    put(mate, -7, 1);
    put(a, -2, 1);
    put(b, 1, 3);
    a.hp = a.def.hp * (PLANS.almostDead - 0.1);
    run(0.1);
    world.damage(mate, 1e9);
    run(3);
    expect(a.alive).toBe(false);
  });

  it('low on HP: a Tank that leaves heals, comes back, and then stays', () => {
    let left = 0;
    each((seed) => {
      const { bot, run, me, others, path } = stage(arena01, [[1, 'tank'], [2, 'tank']], 'aggressive', seed);
      const [enemy] = others;
      // It never dies, so it stays the same fight.
      const keepAlive = () => void (enemy.hp = enemy.def.hp);
      put(me, -4, 1);
      put(enemy, -1, 1);
      run(0.5, keepAlive);
      me.hp = me.def.hp * 0.2;
      run(0.1, keepAlive);
      if (bot.plan !== 'retreat') return;
      left++;
      path.length = 0;
      while (bot.plan === 'retreat' && path.length < 40 / STEP) run(STEP, keepAlive);
      while (apart(me, enemy) > 4 && path.length < 80 / STEP) run(STEP, keepAlive);
      expect(apart(me, enemy), `seed ${seed}`).toBeLessThanOrEqual(4);
    });
    expect(left).toBeGreaterThan(8);
  });

  it('a loyal one stays with its mate', () => {
    const { run, me, others } = stage(arena01, [[1, 'tank'], [1, 'archer'], [2, 'tank']], 'loyal');
    const [mate, enemy] = others;
    put(enemy, 20, -17);
    put(me, -14, 17);
    put(mate, -14, 12);
    let far = 0;
    let t = 0;
    // The mate walks along the bottom of the map, slower than the bot.
    run(6, () => {
      put(mate, -14 + 3 * (t += STEP), 12);
      far = Math.max(far, apart(me, mate));
    });
    expect(far).toBeLessThan(PLANS.stayWithin + 3);
  });

  it('a melee bot takes a way behind rocks to a shooter, but only one that is not much longer', () => {
    const wall = (row: string, rows: number) => ['XXXXXXXXXXX', 'X....2....X', ...Array(rows).fill(row), 'X....1....X', 'XXXXXXXXXXX'];
    const widest = (rows: string[], enemy: ChampionKey) => {
      const { run, path, others } = stage(rows, [[1, 'tank'], [2, enemy]]);
      // Only the way there: in the fight it moves about.
      while (others[0].hp === others[0].def.hp && path.length < 5 / STEP) run(STEP);
      expect(others[0].hp).toBeLessThan(others[0].def.hp);
      path.splice(-Math.round(0.8 / STEP));
      return Math.max(...path.map((p) => Math.abs(p.x)));
    };
    // A row of bushes one tile beside the straight line.
    const bushes = wall('X.....B...X', 7);
    expect(FLANK.longer).toBeGreaterThan(1.25);
    expect(widest(bushes, 'archer')).toBeGreaterThan(1);
    expect(widest(bushes, 'tank')).toBeLessThan(0.5);
    // The same cover at the far side of the map is too far away.
    expect(widest(wall('X........BX', 7), 'archer')).toBeLessThan(0.5);
  });
});

describe('hunting', () => {
  // The only enemy is in the corner behind the wall, out of reach.
  const BUSHES = ['XXXXXXXXXXXXX', 'X1....X....2X', 'X.....X.....X', 'X.....X.....X', 'X.....X.....X', 'XBB...XXXXXXX', 'X...........X', 'X.........BBX', 'XBB.........X', 'XXXXXXXXXXXXX'];
  /** What it does in 12 seconds in which it never sees anyone. */
  const probes = (champion: ChampionKey, seed: number, hp = 1) => {
    const { world, run, me, path } = stage(BUSHES, [[1, champion], [2, 'tank']], 'aggressive', seed);
    world.units.splice(1, 1);
    me.hp = me.def.hp * hp;
    const visited = new Set<object>();
    run(12, () => {
      me.hp = me.def.hp * hp;
      if (me.bush) visited.add(me.bush);
    });
    return { attacks: path.filter((p) => p.attack).length, visited: visited.size };
  };

  it('looks into one bush after the other, and often attacks into it first, but not always', () => {
    for (const champion of ['archer', 'tank'] as const) {
      const all = Array.from({ length: 12 }, (_, seed) => probes(champion, seed));
      for (const { visited } of all) expect(visited, champion).toBeGreaterThanOrEqual(2);
      const sum = (of: (p: (typeof all)[0]) => number) => all.reduce((n, p) => n + of(p), 0);
      expect(sum((p) => p.attacks), champion).toBeGreaterThan(5);
      expect(sum((p) => p.attacks), champion).toBeLessThan(sum((p) => p.visited));
    }
  });
  it('does not attack bushes when it is low on HP', () => {
    for (let seed = 0; seed < 12; seed++) expect(probes('archer', seed, 0.2).attacks).toBe(0);
  });
  it('goes to the bush into which it saw someone go, and only knows that place', () => {
    const rows = ['XXXXXXXXXXXXX', 'X.....BB....X', ...Array(5).fill('X...........X'), 'X.....1....2X', ...Array(5).fill('X...........X'), 'X.....BB....X', 'XXXXXXXXXXXXX'];
    const { world, run, me, others } = stage(rows, [[1, 'tank'], [2, 'archer']]);
    const [enemy] = others;
    put(me, 0, 2);
    put(enemy, 1, -9.5);
    run(0.3);
    put(enemy, 1, -12);
    enemy.revealed = 0;
    run(0.2);
    // It is really somewhere else by now.
    put(enemy, 1, 12);
    const bush = bushAt(world.map, { x: 1, z: -12 });
    let looked = false;
    run(4, () => (looked ||= me.bush === bush));
    expect(looked).toBe(true);
  });
});

describe('playing as a team', () => {
  const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);
  const CHARACTERS = ['aggressive', 'aggressive', 'cautious', 'loyal'] as const;
  const who: Who[] = [[1, 'tank'], [1, 'archer'], [2, 'tank'], [2, 'archer']];

  /** A Tank whose mate just died, with one enemy in sight. How often it stays in the fight. */
  const goesIn = (setUp: (world: World, other: Unit) => void) =>
    SEEDS.filter((seed) => {
      const { world, bot, run, me, others } = stage(arena01, who, CHARACTERS[seed % 4], seed);
      const [mate, enemy, other] = others;
      put(me, -9, 1);
      put(mate, -9, 4);
      put(enemy, 0, 1);
      // In a bush.
      put(other, 0, -9);
      run(0.2);
      world.damage(mate, 1e9);
      setUp(world, other);
      run(1);
      return bot.plan === 'fight';
    }).length;

  it('alone, a Tank mostly plays safe while another enemy may be near, and fights if there is none', () => {
    const unsure = goesIn(() => {});
    expect(unsure).toBeGreaterThan(0);
    expect(unsure).toBeLessThan(SEEDS.length * 0.5);
    expect(goesIn((world, other) => void world.damage(other, 1e9))).toBeGreaterThan(SEEDS.length * 0.8);
  });

  it('does not know where an enemy is that its team cannot see', () => {
    const play = (x: number) => {
      const { run, others, path } = stage(arena01, who);
      const [mate, enemy, other] = others;
      put(mate, 18, 17);
      put(enemy, 18, -17);
      // In one bush or in another.
      put(other, x, -9);
      run(1);
      return path;
    };
    expect(play(0)).toEqual(play(2));
  });

  it('mostly goes to its mate first if nobody is near', () => {
    const met = SEEDS.filter((seed) => {
      const { run, me, others } = stage(arena01, who, CHARACTERS[seed % 4], seed);
      const [mate, a, b] = others;
      put(me, -18, 15);
      put(mate, 2, 15);
      put(a, 18, -15);
      put(b, 14, -15);
      let close = false;
      run(6, () => (close ||= apart(me, mate) <= 7));
      return close;
    }).length;
    expect(met).toBeGreaterThan(SEEDS.length * 0.6);
  });
});

import { describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import { AMBUSH, BOT, CAUTIOUS, KITE, NATURE, type Character } from '../data/bots';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { FIRST_EXTRAS, fullTeams, matchName, placesFor, TEAM_SIZES } from '../data/modes';
import { Bot } from './bot';
import { canHit } from './botEscape';
import { FixedClock } from './clock';
import { parseMap } from './map';
import { Match, shuffledStarts, type Person } from './match';
import { seededRandom } from './random';
import { canSee } from './targeting';
import { IDLE, type Intent, type Unit } from './unit';
import { STEP, World } from './world';

const map = parseMap(arena01);
const { archer, tank } = CHAMPIONS;
/** Every setup that a host can pick, full. */
const SETUPS = TEAM_SIZES.flatMap((teamSize) => placesFor(teamSize).map((places) => ({ teams: fullTeams({ places, teamSize }) })));
const DUEL = { teams: [1, 1] };
const FFA = { teams: [1, 1, 1, 1] };

/** No match should last longer than this, in seconds. */
const LONGEST = 600;
/** How often one bot may change its plan in 10 seconds. In 60 matches of 2 v 2 v 2 v 2 two reach 8, most 5. */
const MOST_PLAN_CHANGES = 8;
/** How long a bot may stand in the open or where a visible enemy can hit it, and stay within 1 unit there, in seconds. */
const LONGEST_STAND = 1;
const LONGEST_ON_SPOT = 4;

/** Everything that matters about a match, to compare two of them. */
const snapshot = ({ world }: Match) =>
  JSON.stringify([world.units.map((u) => [u.id, u.x, u.z, u.hp, u.facing, u.superCharge]), world.projectiles]);

describe('Match', () => {
  it('fills every free place with a bot', () => {
    for (const mode of SETUPS) {
      const match = new Match(map, mode, [{ team: 1, champion: 'tank' }], 1);
      expect(match.world.units).toHaveLength(mode.teams.reduce((a, b) => a + b, 0));
      expect(match.world.units[match.people[0]].def).toBe(CHAMPIONS.tank);
    }
  });
  it('gives bots what was picked for them, and others of the team something else', () => {
    for (let seed = 1; seed < 8; seed++) {
      const { world } = new Match(map, { teams: [2, 2], bots: [['random'], ['random', 'tank']] }, [{ team: 1, champion: 'tank' }], seed);
      const [me, mate, bot, picked] = world.units.map((u) => u.def);
      expect([me, picked]).toEqual([tank, tank]);
      expect(mate).not.toBe(tank);
      expect(bot).not.toBe(tank);
    }
  });
  it('makes a random pick of a person any champion, the same for the same seed', () => {
    const play = (seed: number) => new Match(map, { teams: [1, 1] }, [{ team: 1, champion: 'random' }], seed).world.units[0].def.name;
    const all = Array.from({ length: 60 }, (_, seed) => play(seed));
    expect(new Set(all).size).toBe(Object.keys(CHAMPIONS).length);
    expect(all).toEqual(all.map((_, seed) => play(seed)));
  });
  it('gives a team two different champions', () => {
    for (let seed = 1; seed < 8; seed++) {
      const { world } = new Match(map, { teams: [2, 2] }, [{ team: 1, champion: 'archer' }], seed);
      const defs = world.units.map((u) => u.def);
      expect(defs[0]).toBe(archer);
      expect(defs[1]).not.toBe(archer);
      expect(defs[2]).not.toBe(defs[3]);
    }
  });
  it('starts two teams in opposite corners, whatever their numbers', () => {
    for (const [first, second] of [[1, 2], [1, 4], [3, 4], [5, 7], [2, 8]]) {
      const teams = Array.from({ length: 8 }, (_, i) => (i + 1 === first || i + 1 === second ? 1 : 0));
      const [a, b] = new Match(map, { teams }, [], 1).world.units;
      expect([a.team, b.team]).toEqual([first, second]);
      expect([b.x, b.z]).toEqual([-a.x, -a.z]);
    }
  });
  it('shares the same starts between the teams, each in any of them, mates together', () => {
    for (const { teams } of SETUPS) {
      const spots = teams.map((_, i) => map.spawns.get(i + 1)!);
      const taken = teams.map(() => new Set<number>());
      for (let seed = 1; seed <= 80; seed++) {
        const { world, starts } = new Match(map, { teams }, [], seed);
        expect([...starts].sort((a, b) => a - b)).toEqual(teams.map((_, i) => i + 1));
        teams.forEach((size, i) => {
          const at = spots[starts[i] - 1];
          taken[i].add(starts[i]);
          const mates = world.players.filter((u) => u.team === i + 1);
          expect(mates.map(({ x, z }) => ({ x, z }))).toEqual(at.slice(0, size).map(({ x, z }) => ({ x, z })));
        });
        expect(new Match(map, { teams }, [], seed).starts).toEqual(starts);
      }
      for (const starts of taken) expect(starts.size).toBe(teams.length);
    }
  });
  it('shuffles starts evenly', () => {
    const random = seededRandom(1);
    const first = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) first[shuffledStarts(4, random)[0] - 1]++;
    for (const n of first) expect(Math.abs(n - 1000)).toBeLessThan(120);
  });
  it('takes people in any team', () => {
    const people: Person[] = [{ team: 2, champion: 'tank' }, { team: 1, champion: 'archer' }];
    expect(new Match(map, DUEL, people, 1).people).toEqual([1, 0]);
    expect(() => new Match(map, DUEL, [...people, { team: 2, champion: 'tank' }], 1)).toThrow('No place');
  });

  it('always ends when bots play each other', () => {
    for (const extras of [{}, FIRST_EXTRAS]) {
      for (const mode of SETUPS) {
        for (let seed = 1; seed <= 15; seed++) {
          const match = new Match(map, { ...mode, ...extras }, [], seed);
          let steps = 0;
          while (!match.world.over && steps++ < LONGEST / STEP) match.step(new Map());
          expect(match.world.over, `${matchName(mode.teams)}, seed ${seed}, ${Object.keys(extras)}`).toBe(true);
          for (const u of match.world.units) expect(Math.abs(u.x) < map.halfWidth && Math.abs(u.z) < map.halfDepth).toBe(true);
        }
      }
    }
  }, 60000);

  it('has bots that stay with their plans', () => {
    for (const mode of SETUPS) {
      for (let seed = 1; seed <= 6; seed++) {
        const match = new Match(map, { ...mode, ...FIRST_EXTRAS }, [], seed);
        const bots = match.world.units.map((unit) => ({ unit, plan: 'fight', since: 0, changes: [] as number[] }));
        for (let time = 0; !match.world.over && time < 120; time += STEP) {
          match.step(new Map());
          for (const b of bots) {
            const plan = b.unit.alive ? match.planOf(b.unit.id) : 'fight';
            if (plan === b.plan) continue;
            b.plan = plan;
            if (b.unit.alive) b.changes = [...b.changes.filter((t) => t > time - 10), time];
            expect(b.changes.length, `${matchName(mode.teams)}, seed ${seed}, ${time.toFixed(1)} s`).toBeLessThanOrEqual(MOST_PLAN_CHANGES);
          }
        }
      }
    }
  }, 60000);

  it('has bots that never stand around', () => {
    for (const mode of SETUPS) {
      for (let seed = 1; seed <= 6; seed++) {
        const match = new Match(map, { ...mode, ...FIRST_EXTRAS }, [], seed);
        const { world } = match;
        const bots = world.all.map(({ x, z }) => ({ stood: 0, here: 0, x, z }));
        for (let time = 0; !world.over && time < 90; time += STEP) {
          match.step(new Map(), (id, { move }) => {
            const unit = world.all[id];
            // Skeletons do stand guard. skeletonBrain.test.ts has their limits.
            if (!unit.kind.player) return;
            const b = bots[id];
            const helpless = !unit.alive || unit.casting || unit.status.has('stun');
            const hittable = () => world.units.some((e) => e.team !== unit.team && e.alive && canSee(unit.team, e, world.units) && canHit(e, unit, world));
            const counts = !helpless && (!unit.bush || hittable());
            b.stood = counts && Math.hypot(move.x, move.z) < 0.1 ? b.stood + STEP : 0;
            if (counts && Math.hypot(unit.x - b.x, unit.z - b.z) < 1) b.here += STEP;
            else Object.assign(b, { here: 0, x: unit.x, z: unit.z });
            const where = `${matchName(mode.teams)}, seed ${seed}, unit ${id}, ${time.toFixed(1)} s`;
            expect(b.stood, where).toBeLessThanOrEqual(LONGEST_STAND);
            expect(b.here, where).toBeLessThanOrEqual(LONGEST_ON_SPOT);
          });
        }
      }
    }
  }, 60000);

  it('is the same at any frame rate', () => {
    /** Plays 20 seconds of scripted input with the given frame times. */
    const play = (frame: (i: number) => number) => {
      const match = new Match(map, FFA, [{ team: 1, champion: 'archer' }], 7);
      const clock = new FixedClock();
      let steps = 0;
      for (let i = 0; steps < 600; i++) {
        clock.advance(frame(i), () => {
          if (steps >= 600) return;
          const dir = { x: Math.sin(steps / 25), z: Math.cos(steps / 25) };
          const intent: Intent = { ...IDLE, move: dir, aim: dir, attack: steps % 20 === 0, skill: steps % 90 === 0 };
          match.step(new Map([[match.people[0], intent]]));
          steps++;
        });
      }
      return snapshot(match);
    };
    const at60 = play(() => 1 / 60);
    expect(play(() => 1 / 144)).toBe(at60);
    expect(play(() => 1 / 20)).toBe(at60);
    expect(play((i) => 0.005 + (i % 7) * 0.009)).toBe(at60);
  });
});

describe('FixedClock', () => {
  it('runs one step per 1/30 s and reports the rest', () => {
    const clock = new FixedClock();
    let steps = 0;
    expect(clock.advance(STEP * 2.5, () => steps++)).toBeCloseTo(0.5);
    expect(steps).toBe(2);
    expect(clock.advance(STEP / 4, () => steps++)).toBeCloseTo(0.75);
    expect(steps).toBe(2);
  });
});

/** Left-right-left changes of more than 10 degrees, in the worst second. In 300 matches one bot gets to 8, once. */
const MAX_ZIGZAGS = 8;

/** Records how often a direction swings back and forth. */
function zigzagMeter() {
  const times: number[] = [];
  let last: Intent['move'] | null = null;
  let side = 0;
  let step = 0;
  return {
    add({ move }: Intent) {
      step++;
      if (Math.hypot(move.x, move.z) < 0.1) return;
      const turn = last ? Math.atan2(last.x * move.z - last.z * move.x, last.x * move.x + last.z * move.z) : 0;
      last = move;
      if (Math.abs(turn) < Math.PI / 18) return;
      if (Math.sign(turn) === -side) times.push(step * STEP);
      side = Math.sign(turn);
    },
    get worstSecond() {
      return Math.max(0, ...times.map((t) => times.filter((o) => o > t - 1 && o <= t).length));
    },
  };
}

describe('Bot', () => {
  /** A bot of team 1 against a Tank of team 2 that stands still. */
  const setup = (champion: ChampionKey, rows: string[], character: Character = 'aggressive', seed = 3) => {
    const world = new World(parseMap(rows.join('\n')), [
      { team: 1, def: CHAMPIONS[champion] },
      { team: 2, def: CHAMPIONS.tank },
    ]);
    const bot = new Bot(0, seed, character);
    const run = (seconds: number) => {
      const intents: Intent[] = [];
      for (let i = 0; i < seconds / STEP; i++) {
        const intent = bot.think(world);
        intents.push(intent);
        world.step(new Map([[0, intent]]));
      }
      return intents;
    };
    return { world, run, me: world.units[0], enemy: world.units[1] };
  };
  const OPEN = ['XXXXXXX', 'X..2..X', 'X.....X', 'X.....X', 'X..1..X', 'XXXXXXX'];

  it('cannot use the skill before it is charged', () => {
    const { run, me } = setup('archer', OPEN);
    const intents = run(0.6);
    expect(me.superCharge).toBeLessThan(1);
    expect(intents.some((i) => i.skill)).toBe(false);
  });
  it('stuns with the arrow when the target is in range', () => {
    const { run, me, enemy } = setup('archer', OPEN);
    me.superCharge = 1;
    me.z = enemy.z + 4;
    expect(run(1.5).some((i) => i.skill)).toBe(true);
    expect(enemy.status.has('stun')).toBe(true);
  });
  describe('against a warrior', () => {
    const FIELD = ['XXXXXXXXXXXXXXX', ...Array(4).fill('X.............X'), 'X......2......X', ...Array(2).fill('X.............X'), 'X......1......X', ...Array(6).fill('X.............X'), 'XXXXXXXXXXXXXXX'];
    const gap = (a: Unit, b: Unit) => Math.hypot(a.x - b.x, a.z - b.z);

    it('backs off before he is close, and shoots meanwhile', () => {
      for (const champion of ['archer', 'healer', 'necromancer'] as const) {
        const { run, me, enemy } = setup(champion, FIELD, 'cautious');
        run(2.5);
        expect(gap(me, enemy), champion).toBeGreaterThan(me.def.basic.range * KITE.backAt[0]);
        expect(enemy.hp, champion).toBeLessThan(enemy.def.hp);
      }
    });
    it('does not run from one that is almost dead, or from another shooter', () => {
      for (const [hp, def] of [[20, CHAMPIONS.tank], [CHAMPIONS.healer.hp, CHAMPIONS.healer]] as const) {
        const world = new World(parseMap(FIELD.join('\n')), [{ team: 1, def: archer }, { team: 2, def }]);
        const [me, enemy] = world.units;
        enemy.hp = hp;
        const bot = new Bot(0, 3, 'cautious');
        for (let i = 0; i < 1 / STEP; i++) world.step(new Map([[0, bot.think(world)]]));
        expect(gap(me, enemy)).toBeLessThan(me.def.basic.range * 0.85);
      }
    });
    it('mostly keeps the stun until he is close', () => {
      let far = 0;
      const bots = 40;
      for (let seed = 1; seed <= bots; seed++) {
        const { run, me } = setup('archer', FIELD, 'cautious', seed);
        me.superCharge = 1;
        if (run(2).some((i) => i.skill)) far++;
      }
      expect(far).toBeGreaterThan(0);
      expect(far).toBeLessThan(bots * 0.45);
    });
  });
  it('uses Bulwark to close in on a near target', () => {
    const { run, me } = setup('tank', OPEN);
    me.superCharge = 1;
    run(BOT.reaction + 0.1);
    expect(me.status.has('shield')).toBe(true);
  });
  it('goes in with a frenzy, and does not waste it on a far target', () => {
    const far = ['XXXXX', 'X.2.X', ...Array(8).fill('X...X'), 'X.1.X', 'XXXXX'];
    const { world, run, me, enemy } = setup('barbarian', far);
    me.superCharge = 1;
    run(BOT.reaction + 0.1);
    world.damage(me, 10);
    run(0.1);
    expect(me.status.has('frenzy')).toBe(false);
    run(2);
    expect(me.status.has('frenzy')).toBe(true);
    expect(Math.hypot(me.x - enemy.x, me.z - enemy.z)).toBeLessThan(BOT.closeGap);
  });
  it('puts a healing circle on itself when it is hurt, not before', () => {
    const { world, run, me } = setup('healer', OPEN);
    me.superCharge = 1;
    expect(run(0.5).some((i) => i.skill)).toBe(false);
    me.hp = me.def.hp * 0.4;
    run(0.5);
    const [area] = world.arena.areas;
    expect(area.field!.team).toBe(me.team);
    expect(Math.hypot(area.x - me.x, area.z - me.z)).toBeLessThan(area.radius);
  });
  it('puts a healing circle on a mate who needs it', () => {
    const rows = ['XXXXXXXXX', 'X...2...X', ...Array(7).fill('X.......X'), 'X1..1...X', 'XXXXXXXXX'];
    const world = new World(parseMap(rows.join('\n')), [{ team: 1, def: CHAMPIONS.healer }, { team: 1, def: archer }, { team: 2, def: tank }]);
    const [me, mate] = world.units;
    me.superCharge = 1;
    mate.hp = 30;
    const bot = new Bot(me.id, 3, 'aggressive');
    for (let i = 0; i < 2 / STEP && !world.arena.areas.length; i++) world.step(new Map([[me.id, bot.think(world)]]));
    const [area] = world.arena.areas;
    expect(Math.hypot(area.x - mate.x, area.z - mate.z)).toBeLessThan(area.radius);
  });
  it('goes into a healing circle of its team when it is hurt, and stays out of one of the enemy', () => {
    const rows = ['XXXXXXXXXXX', 'X....2....X', ...Array(8).fill('X.........X'), 'X....1....X', 'XXXXXXXXXXX'];
    for (const team of [1, 2]) {
      const { world, run, me } = setup('archer', rows);
      me.hp = me.def.hp * 0.5;
      world.mark({ kind: 'heal', x: me.x + (team === 1 ? 4 : 0), z: me.z, left: 4, radius: 3, damage: 0, breaksCover: false, field: { team, heal: 18, damage: 14 } });
      const [area] = world.arena.areas;
      run(2);
      const distance = Math.hypot(me.x - area.x, me.z - area.z);
      if (team === 1) expect(distance).toBeLessThan(area.radius);
      else expect(distance).toBeGreaterThan(area.radius);
    }
  });
  it('raises the shield against a far target only after taking damage', () => {
    const far = ['XXXXX', 'X.2.X', ...Array(8).fill('X...X'), 'X.1.X', 'XXXXX'];
    const { world, run, me } = setup('tank', far);
    me.superCharge = 1;
    expect(run(0.6).some((i) => i.skill)).toBe(false);
    world.damage(me, 10);
    run(0.1);
    expect(me.status.has('shield')).toBe(true);
  });
  it('does not know about an enemy hidden in a bush', () => {
    const hide = ['XXXXXXXXX', 'X.......X', 'X..2BB..X', 'X.......X', 'X.......X', 'X.......X', 'X1......X', 'XXXXXXXXX'];
    // It does the same whether someone is in there or not.
    const play = (there: boolean) => {
      const { world, run, enemy } = setup('archer', hide);
      if (there) enemy.x += 2;
      else world.units.pop();
      world.step(new Map());
      return run(0.6);
    };
    expect(play(true)).toEqual(play(false));
  });
  it('walks around a rock corner without shaking', () => {
    const corner = ['XXXXXXXXX', 'X.....2.X', 'X.......X', 'X.###...X', 'X.###...X', 'X.......X', 'X1......X', 'XXXXXXXXX'];
    for (const champion of ['archer', 'tank'] as const) {
      const { run, me, enemy } = setup(champion, corner);
      const meter = zigzagMeter();
      run(6).forEach((i) => meter.add(i));
      expect(enemy.hp, champion).toBeLessThan(enemy.def.hp);
      expect(me.x, champion).toBeGreaterThan(-5);
      expect(meter.worstSecond, champion).toBeLessThanOrEqual(3);
    }
  });
  it('does not shake in whole matches either', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const match = new Match(map, { teams: seed % 2 ? FFA.teams : [3, 3], ...FIRST_EXTRAS }, [], seed);
      const meters = match.world.all.map(zigzagMeter);
      for (let i = 0; i < 60 / STEP && !match.world.over; i++) {
        match.step(new Map(), (id, intent) => meters[id].add(intent));
      }
      for (const m of meters) expect(m.worstSecond, `seed ${seed}`).toBeLessThanOrEqual(MAX_ZIGZAGS);
    }
  });
  it('leaves a circle on the floor, and waits before one in its way', () => {
    const rows = ['XXXXXXXXX', 'X...2...X', ...Array(6).fill('X.......X'), 'X...1...X', 'XXXXXXXXX'];
    for (const champion of ['archer', 'tank'] as const) {
      const { world, run, me } = setup(champion, rows);
      world.mark({ kind: 'meteor', x: me.x, z: me.z - 1, left: 1.5, radius: 2, damage: 60, breaksCover: false });
      run(1.6);
      expect(me.hp, champion).toBe(me.def.hp);
    }
    const { world, run, me } = setup('tank', rows);
    world.mark({ kind: 'meteor', x: me.x, z: me.z - 5, left: 1.5, radius: 2, damage: 60, breaksCover: false });
    run(1.6);
    expect(me.hp).toBe(me.def.hp);
  });
  it('shoots an explosive box beside an enemy', () => {
    const rows = ['XXXXXXX', 'X..2..X', ...Array(5).fill('X.....X'), 'X..1..X', 'XXXXXXX'];
    const { world, run, enemy } = setup('archer', rows);
    const half = BOXES.size / 2;
    world.change({ type: 'crate', crate: { id: 1, x: enemy.x + 2, z: enemy.z, hx: half, hz: half, hits: BOXES.barrels.hits - 1, explosive: true, lit: false } });
    const intents = run(1.5);
    expect(intents.find((i) => i.attack)!.aim!.x).toBeGreaterThan(0.1);
  });
  it('ambusher: stays in its bush until the enemy is near or the time is over', () => {
    const rows = ['XXXXXXX', 'X..2..X', ...Array(6).fill('X.....X'), 'X..B..X', 'X..1..X', 'XXXXXXX'];
    const { run, me, enemy } = setup('archer', rows, 'ambusher');
    const { wait } = AMBUSH;
    const intents = run(wait[0]);
    expect(me.bush).toBeDefined();
    expect(intents.some((i) => i.attack)).toBe(false);
    enemy.z = me.z - AMBUSH.distance + 1;
    expect(run(1).some((i) => i.attack)).toBe(true);
  });
  it('cautious: runs when it is hurt, but not for ever', () => {
    const rows = ['XXXXXXXXX', ...Array(4).fill('X.......X'), 'X...2...X', 'X...1...X', ...Array(8).fill('X.......X'), 'XXXXXXXXX'];
    let ran = 0;
    for (let seed = 0; seed < 20; seed++) {
      const { run, me, enemy } = setup('tank', rows, 'cautious', seed);
      me.hp = me.def.hp * (CAUTIOUS.lowHp * NATURE.lowHp[0] - 0.05);
      run(1);
      if (me.z - enemy.z > 5) ran++;
      // Heals and comes back.
      run(60);
      expect(enemy.hp, `seed ${seed}`).toBeLessThan(enemy.def.hp);
    }
    expect(ran).toBeGreaterThan(6);
  });
  it('goes for boxes and takes what they drop when nobody is in sight', () => {
    const { world, run } = setup('tank', ['XXXXXXXXX', 'X1......X', 'X.......X', 'X...XXXXX', 'X...X2..X', 'XXXXXXXXX']);
    const half = BOXES.size / 2;
    world.units.pop();
    world.change({ type: 'crate', crate: { id: 1, x: 5, z: -3, hx: half, hz: half, hits: 0, explosive: false, lit: false } });
    expect(run(4).filter((i) => i.attack).length).toBeGreaterThan(1);
  });
  it('walks around rocks to reach an enemy', () => {
    const { run, enemy } = setup('tank', ['XXXXXXX', 'X..2..X', 'X.###.X', 'X.#...X', 'X.#1#.X', 'X.....X', 'XXXXXXX']);
    run(6);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
});

import { describe, expect, it } from 'vitest';
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { MODES, type ModeDef } from '../data/modes';
import { Bot } from './bot';
import { FixedClock } from './clock';
import { parseMap } from './map';
import { Match, type Person } from './match';
import { IDLE, type Intent } from './unit';
import { STEP, World } from './world';

const map = parseMap(arena01);
const MODE_LIST: ModeDef[] = Object.values(MODES);

/** Everything that matters about a match, to compare two of them. */
const snapshot = ({ world }: Match) =>
  JSON.stringify([world.units.map((u) => [u.id, u.x, u.z, u.hp, u.facing, u.skillCooldown]), world.projectiles]);

describe('Match', () => {
  it('fills every free place with a bot', () => {
    for (const mode of MODE_LIST) {
      const match = new Match(map, mode, [{ team: 1, champion: 'tank' }], 1);
      expect(match.world.units).toHaveLength(mode.teams.reduce((a, b) => a + b));
      expect(match.world.units[match.people[0]].def).toBe(CHAMPIONS.tank);
    }
  });
  it('gives a team two different champions', () => {
    const { world } = new Match(map, MODES.duos, [{ team: 1, champion: 'archer' }], 5);
    expect(world.units.map((u) => u.def.name).slice(0, 2)).toEqual(['Archer', 'Tank']);
    expect(world.units[2].def).not.toBe(world.units[3].def);
  });
  it('takes people in any team', () => {
    const people: Person[] = [{ team: 2, champion: 'tank' }, { team: 1, champion: 'archer' }];
    expect(new Match(map, MODES.duel, people, 1).people).toEqual([1, 0]);
    expect(() => new Match(map, MODES.duel, [...people, { team: 2, champion: 'tank' }], 1)).toThrow('no place');
  });

  it('always ends when bots play each other', () => {
    for (const mode of MODE_LIST) {
      for (let seed = 1; seed <= 12; seed++) {
        const match = new Match(map, mode, [], seed);
        let steps = 0;
        while (!match.world.over && steps++ < 240 / STEP) match.step(new Map());
        expect(match.world.over, `${mode.name}, seed ${seed}`).toBe(true);
      }
    }
  });

  it('is the same at any frame rate', () => {
    /** Plays 20 seconds of scripted input with the given frame times. */
    const play = (frame: (i: number) => number) => {
      const match = new Match(map, MODES.ffa, [{ team: 1, champion: 'archer' }], 7);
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

describe('Bot', () => {
  /** A bot of team 1 against a Tank of team 2 that stands still. */
  const setup = (champion: ChampionKey, rows: string[]) => {
    const world = new World(parseMap(rows.join('\n')), [
      { team: 1, def: CHAMPIONS[champion] },
      { team: 2, def: CHAMPIONS.tank },
    ]);
    const bot = new Bot(0, 3);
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

  it('stuns with the arrow when the target is in range', () => {
    const { run, enemy } = setup('archer', OPEN);
    expect(run(1.5).some((i) => i.skill)).toBe(true);
    expect(enemy.status.has('stun')).toBe(true);
  });
  it('raises the shield only after taking damage', () => {
    const { world, run, me } = setup('tank', OPEN);
    expect(run(1).some((i) => i.skill)).toBe(false);
    world.damage(me, 10);
    run(0.1);
    expect(me.status.has('shield')).toBe(true);
  });
  it('does not know about an enemy hidden in a bush', () => {
    const hide = ['XXXXXXXXX', 'X.......X', 'X..2BB..X', 'X.......X', 'X.......X', 'X.......X', 'X1......X', 'XXXXXXXXX'];
    const { world, run, enemy } = setup('archer', hide);
    enemy.x += 2;
    world.step(new Map());
    expect(run(0.6).some((i) => i.attack || i.skill)).toBe(false);
  });
  it('walks around rocks to reach an enemy', () => {
    const { run, enemy } = setup('tank', ['XXXXXXX', 'X..2..X', 'X.###.X', 'X.#...X', 'X.#1#.X', 'X.....X', 'XXXXXXX']);
    run(6);
    expect(enemy.hp).toBeLessThan(enemy.def.hp);
  });
});

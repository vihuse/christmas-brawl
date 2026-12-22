import { expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from '../sim/map';
import { World } from '../sim/world';
import { isWatchable, nextToWatch } from './watch';

it('goes round the living players in sight, never to one in a bush', () => {
  const map = parseMap(arena01);
  const world = new World(map, [1, 2, 3, 4, 5].map((team) => ({ team, def: CHAMPIONS.archer })));
  const { players } = world;
  world.damage(players[0], 1e9);
  world.damage(players[3], 1e9);
  const next = (after: number) => nextToWatch(1, after, world.units)?.id ?? null;
  expect([next(0), next(1), next(2), next(4)]).toEqual([1, 2, 4, 1]);
  players[2].bush = map.bushes[0];
  expect([next(1), isWatchable(1, players[2], world.units)]).toEqual([4, false]);
  // Who attacks out of it is seen for a moment.
  players[2].reveal();
  expect(next(1)).toBe(2);
  players[2].revealed = 0;
  world.damage(players[4], 1e9);
  expect([next(1), next(4)]).toEqual([null, 1]);
});

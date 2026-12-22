import { expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from '../sim/map';
import { World } from '../sim/world';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { isWatchable, killerToWatch, nearestToWatch, nextToWatch } from './watch';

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

it('goes to who did it, or else to the nearest player in sight', () => {
  const map = parseMap(arena01);
  const helpers = [{ team: 3, owner: 2, def: SKELETON_DEF, kind: SKELETON }];
  const world = new World(map, [1, 2, 3, 4].map((team) => ({ team, def: CHAMPIONS.archer })), { helpers });
  const { players, all } = world;
  players.forEach((u, i) => Object.assign(u, { x: i * 3, z: 0 }));
  const [me] = players;
  world.damage(me, 1e9);
  const killer = (by?: number) => killerToWatch(1, me, by, all, world.units)?.id ?? null;
  const nearest = () => nearestToWatch(1, me, world.units)?.id ?? null;
  // A skeleton stands for its player. A meteor, an own barrel: nobody.
  expect([killer(3), killer(4), killer(), killer(0)]).toEqual([3, 2, null, null]);
  expect(nearest()).toBe(1);
  players[1].bush = map.bushes[0];
  expect([killer(1), nearest()]).toEqual([null, 2]);
  world.damage(players[2], 1e9);
  expect([killer(2), killer(4), nearest()]).toEqual([null, null, 3]);
});

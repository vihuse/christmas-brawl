// For tests: matches in which everyone is a Necromancer and has three skeletons from the start.
import type { ArenaMap } from './map';
import { Match } from './match';
import type { Unit } from './unit';
import type { World } from './world';

export function necromancers(map: ArenaMap, teams: readonly number[], seed: number, extras: { meteors?: boolean } = {}, skeletons = 3): Match {
  const match = new Match(map, { teams, bots: teams.map((size) => Array(size).fill('necromancer')), ...extras }, [], seed);
  for (const unit of match.world.players) for (let i = 0; i < skeletons; i++) match.world.summon(unit);
  return match;
}

/** Raises a skeleton that can be hurt at once. */
export function raise(world: World, owner: Unit, most?: number): Unit | null {
  const helper = world.summon(owner, most);
  helper?.status.remove('shield');
  return helper;
}

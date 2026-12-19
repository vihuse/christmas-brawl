// What stands on the map right now. It only changes through events, and the same events change
// it everywhere: in the World, on the server, and in the copy of it on each player's page.
import type { Box, Vec2 } from './collision';
import { mergeTiles, TILE, type ArenaMap } from './map';
import { PathFinder } from './path';

/** A change of the map. Everyone may know all of them. */
export type ArenaEvent =
  /** A whole tile is gone. `at` is its centre. */
  { type: 'broke'; what: 'rock' | 'bush'; at: Vec2 };

const sameTile = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < TILE / 2 && Math.abs(a.z - b.z) < TILE / 2;

export class Arena {
  /** The map without what is broken. The original stays whole for the next match. */
  readonly map: ArenaMap;
  /** Everything that blocks units and shots, merged into few boxes. Always the same array. */
  readonly solids: Box[] = [];
  readonly paths: PathFinder;
  /** Goes up with every change, so that a view knows when to look. */
  version = 0;
  private readonly broken: ArenaEvent[] = [];

  constructor(map: ArenaMap) {
    this.map = { ...map, rocks: [...map.rocks], bushes: map.bushes.map((b) => ({ tiles: [...b.tiles] })) };
    this.paths = new PathFinder(map, this.solids);
    this.rebuild();
  }

  apply(e: ArenaEvent): void {
    this.version++;
    switch (e.type) {
      case 'broke':
        this.broken.push(e);
        if (e.what === 'rock') {
          this.map.rocks = this.map.rocks.filter((t) => !sameTile(t, e.at));
          this.rebuild();
        } else {
          for (const b of this.map.bushes) b.tiles = b.tiles.filter((t) => !sameTile(t, e.at));
          this.map.bushes = this.map.bushes.filter((b) => b.tiles.length > 0);
        }
    }
  }

  /** The events that turn a new arena into this one, for someone who comes into the middle of a match. */
  saved(): ArenaEvent[] {
    return [...this.broken];
  }

  private rebuild(): void {
    const { walls, rocks } = this.map;
    this.solids.splice(0, Infinity, ...mergeTiles([...walls, ...rocks]));
    this.paths.update();
  }
}

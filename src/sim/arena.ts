// What stands on the map right now. It only changes through events, and the same events change
// it everywhere: in the World, on the server, and in the copy of it on each player's page.
import type { DropKind, LuckyKind } from '../data/arena';
import type { Box, Vec2 } from './collision';
import { mergeTiles, TILE, type ArenaMap } from './map';
import { PathFinder } from './path';
import type { Team } from './unit';

/** What players call a box. It blocks units and shots. */
export interface Crate extends Box {
  id: number;
  /** Taken so far. How many break it is in the data. */
  hits: number;
  explosive: boolean;
  /** The pink one, see `LUCKY`. */
  lucky?: boolean;
  /** About to explode. */
  lit: boolean;
}

/** What a crate left behind, for whoever comes first. */
export interface Drop extends Vec2 {
  id: number;
  kind: DropKind;
}

/** What a circle on the floor does while it lasts, in HP per second: its team gets `heal`, all others lose `damage`. */
export interface Field {
  team: Team;
  heal: number;
  damage: number;
}

/**
 * A circle on the floor where something is about to happen, or happens while it is there. One system
 * for all of them: what happens is in the data of the area, see `World.land` and `World.pulse`.
 */
export interface Area extends Vec2 {
  id: number;
  /** Only for the looks. */
  kind: 'blast' | 'meteor' | 'heal';
  radius: number;
  /** With this nothing happens at the end: it works while it lasts. */
  field?: Field;
  /** Seconds until it happens, or until it is gone. */
  left: number;
  damage: number;
  breaksCover: boolean;
  /** Unit id of who set it off, if it was a unit. */
  by?: number;
  /** The crate that explodes. */
  crate?: number;
}

/** A change of the map. Everyone may know all of them. */
export type ArenaEvent =
  /** A whole tile is gone. `at` is its centre. */
  | { type: 'broke'; what: 'rock' | 'bush'; at: Vec2 }
  | { type: 'crate'; crate: Crate }
  | { type: 'crateHit'; crate: number; hits: number; at: Vec2 }
  | { type: 'crateGone'; crate: number; at: Vec2 }
  | { type: 'drop'; drop: Drop }
  /** What a lucky box did, and who broke it: everyone reads that, but not where. @property left seconds that big heads still last */
  | { type: 'lucky'; kind: LuckyKind; by: number; left: number }
  /** Who took it is not said: nobody has to know who is in a bush. */
  | { type: 'taken'; drop: number; kind: DropKind; at: Vec2 }
  | { type: 'mark'; area: Area }
  /** The time of an area is over. */
  | { type: 'landed'; area: number; kind: Area['kind']; at: Vec2; radius: number };

const sameTile = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < TILE / 2 && Math.abs(a.z - b.z) < TILE / 2;

export class Arena {
  /** The map without what is broken. The original stays whole for the next match. */
  readonly map: ArenaMap;
  /** Everything that blocks units and shots: walls and rocks, merged into few boxes, and the crates themselves. Always the same array. */
  readonly solids: Box[] = [];
  readonly paths: PathFinder;
  crates: Crate[] = [];
  drops: Drop[] = [];
  areas: Area[] = [];
  /** Seconds that everybody still has a big head. */
  bigHeads = 0;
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
        return;
      case 'crate':
        this.crates.push({ ...e.crate });
        return this.rebuild();
      case 'crateHit': {
        const crate = this.crates.find((c) => c.id === e.crate);
        if (crate) crate.hits = e.hits;
        return;
      }
      case 'crateGone':
        this.crates = this.crates.filter((c) => c.id !== e.crate);
        return this.rebuild();
      case 'drop':
        this.drops.push({ ...e.drop });
        return;
      case 'taken':
        this.drops = this.drops.filter((d) => d.id !== e.drop);
        return;
      case 'lucky':
        if (e.kind === 'bigHeads') this.bigHeads = e.left;
        return;
      case 'mark': {
        this.areas.push({ ...e.area });
        const crate = this.crates.find((c) => c.id === e.area.crate);
        if (crate) crate.lit = true;
        return;
      }
      case 'landed':
        this.areas = this.areas.filter((a) => a.id !== e.area);
    }
  }

  /** The events that turn a new arena into this one, for someone who comes into the middle of a match. */
  saved(): ArenaEvent[] {
    return [
      ...this.broken,
      ...this.crates.map((c): ArenaEvent => ({ type: 'crate', crate: { ...c } })),
      ...this.drops.map((d): ArenaEvent => ({ type: 'drop', drop: { ...d } })),
      ...this.areas.map((a): ArenaEvent => ({ type: 'mark', area: { ...a } })),
      // Who it was does not matter any more.
      ...(this.bigHeads > 0 ? [{ type: 'lucky', kind: 'bigHeads', by: 0, left: this.bigHeads } as const] : []),
    ];
  }

  /** Time passes for the circles on the floor and the big heads. */
  tick(dt: number): void {
    this.bigHeads = Math.max(0, this.bigHeads - dt);
    for (const a of this.areas) a.left -= dt;
  }

  private rebuild(): void {
    const { walls, rocks } = this.map;
    this.solids.splice(0, Infinity, ...mergeTiles([...walls, ...rocks]), ...this.crates);
    this.paths.update();
  }
}

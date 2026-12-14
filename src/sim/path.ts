// Finds the way around rocks and walls, on the map's tiles.
import { segmentHitsBox, type Box, type Vec2 } from './collision';
import { TILE, type ArenaMap } from './map';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class PathFinder {
  private readonly cols: number;
  private readonly rows: number;
  private readonly blocked: boolean[];

  constructor(private readonly map: ArenaMap, private readonly solids: readonly Box[]) {
    this.cols = Math.round((map.halfWidth * 2) / TILE);
    this.rows = Math.round((map.halfDepth * 2) / TILE);
    this.blocked = Array.from({ length: this.cols * this.rows }, (_, i) => {
      const p = this.centre(i);
      return solids.some((s) => Math.abs(p.x - s.x) < s.hx && Math.abs(p.z - s.z) < s.hz);
    });
  }

  /** Whether a circle of this radius can go from a to b in a straight line. */
  clear(a: Vec2, b: Vec2, radius: number): boolean {
    return this.solids.every((s) => segmentHitsBox(a, b, s, radius) === null);
  }

  /** The point to walk to next on the shortest way from one place to another. */
  next(from: Vec2, to: Vec2, radius: number): Vec2 {
    // A unit touching a rock is already within its radius, so ask for a bit less.
    const body = radius * 0.9;
    if (this.clear(from, to, body)) return to;
    const start = this.index(from);
    // Searching backwards from the goal leaves, in each tile, the step towards it.
    const goal = this.index(to);
    const towards = new Map([[goal, goal]]);
    const queue = [goal];
    for (const i of queue) {
      if (i === start) break;
      for (const [dc, dr] of SIDES) {
        const next = i + dc + dr * this.cols;
        if (this.blocked[next] || towards.has(next)) continue;
        towards.set(next, i);
        queue.push(next);
      }
    }
    if (!towards.has(start)) return to;
    // Cut corners: walk to the furthest tile on the way that is in the clear. At the
    // corner of a rock none is; the middle of the unit's own tile always gets it loose.
    let tile = start;
    let best = this.centre(start);
    while (tile !== goal) {
      tile = towards.get(tile)!;
      const p = this.centre(tile);
      if (!this.clear(from, p, body)) break;
      best = p;
    }
    return best;
  }

  private index(p: Vec2): number {
    const c = Math.floor((p.x + this.map.halfWidth) / TILE);
    const r = Math.floor((p.z + this.map.halfDepth) / TILE);
    return c + r * this.cols;
  }

  private centre(i: number): Vec2 {
    return {
      x: ((i % this.cols) + 0.5) * TILE - this.map.halfWidth,
      z: (Math.floor(i / this.cols) + 0.5) * TILE - this.map.halfDepth,
    };
  }
}

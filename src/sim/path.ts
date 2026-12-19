// Finds the way around rocks and walls, on the map's tiles.
import { sweepMissesBox, type Box, type Vec2 } from './collision';
import { TILE, type ArenaMap } from './map';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class PathFinder {
  private readonly cols: number;
  private readonly rows: number;
  private blocked: boolean[] = [];
  /** For the search, reused: the next tile on the way to the goal, or -1 if not reached yet. */
  private readonly towards: Int32Array;
  private readonly queue: Int32Array;

  /** @param solids may change later; call `update` then */
  constructor(private readonly map: ArenaMap, private readonly solids: readonly Box[]) {
    this.cols = Math.round((map.halfWidth * 2) / TILE);
    this.rows = Math.round((map.halfDepth * 2) / TILE);
    this.towards = new Int32Array(this.cols * this.rows);
    this.queue = new Int32Array(this.cols * this.rows);
    this.update();
  }

  /** Looks again at what is in the way. */
  update(): void {
    this.blocked = Array.from({ length: this.cols * this.rows }, (_, i) => {
      const p = this.centre(i);
      return this.solids.some((s) => Math.abs(p.x - s.x) < s.hx && Math.abs(p.z - s.z) < s.hz);
    });
  }

  /** Whether a circle of this radius can go from a to b in a straight line. */
  clear(a: Vec2, b: Vec2, radius: number): boolean {
    for (const s of this.solids) if (!sweepMissesBox(a, b, s, radius)) return false;
    return true;
  }

  /** The point to walk to next on the shortest way from one place to another; `to` itself if it is in the clear. */
  next(from: Vec2, to: Vec2, radius: number): Vec2 {
    if (this.clear(from, to, radius)) return to;
    const start = this.index(from);
    // Searching backwards from the goal leaves, in each tile, the step towards it.
    const goal = this.index(to);
    const { towards, queue } = this;
    towards.fill(-1);
    towards[goal] = goal;
    queue[0] = goal;
    for (let at = 0, end = 1; at < end; at++) {
      const i = queue[at];
      if (i === start) break;
      for (const [dc, dr] of SIDES) {
        const next = i + dc + dr * this.cols;
        if (this.blocked[next] || towards[next] >= 0) continue;
        towards[next] = i;
        queue[end++] = next;
      }
    }
    if (towards[start] < 0) return to;
    // Cut corners: walk to the furthest tile on the way that is in the clear. If
    // none is, the middle of the unit's own tile always gets it loose.
    let tile = start;
    let best = this.centre(start);
    while (tile !== goal) {
      tile = towards[tile];
      const p = this.centre(tile);
      if (!this.clear(from, p, radius)) break;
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

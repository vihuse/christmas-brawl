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

  /** The middles of the free tiles within this distance. */
  tilesAround(p: Vec2, distance: number): Vec2[] {
    const tiles: Vec2[] = [];
    for (let i = 0; i < this.blocked.length; i++) {
      if (this.blocked[i]) continue;
      const at = this.centre(i);
      if (Math.hypot(at.x - p.x, at.z - p.z) <= distance) tiles.push(at);
    }
    return tiles;
  }

  /**
   * A way on which the other one sees it less, as tile centres. Null if there is none, or only a much longer one.
   * @param hidden whether a place is out of sight
   * @param longer how much longer than the shortest way it may be, such as 1.3
   * @param less how much less of it must be in sight, as a share of the shortest way
   */
  covered(from: Vec2, to: Vec2, hidden: (p: Vec2) => boolean, longer: number, less: number): Vec2[] | null {
    const seen = this.blocked.map((b, i) => !b && !hidden(this.centre(i)));
    const short = this.cheapest(from, to, () => 1);
    const way = this.cheapest(from, to, (i) => (seen[i] ? 3 : 1));
    if (!short || !way || way.length > short.length * longer) return null;
    const exposed = (tiles: readonly number[]) => tiles.filter((i) => seen[i]).length;
    if (exposed(way) > exposed(short) * (1 - less)) return null;
    return way.map((i) => this.centre(i));
  }

  /** The tiles of the cheapest way, without the first. */
  private cheapest(from: Vec2, to: Vec2, cost: (tile: number) => number): number[] | null {
    const start = this.index(from);
    const goal = this.index(to);
    const total = new Float64Array(this.cols * this.rows).fill(Infinity);
    const before = new Int32Array(total.length).fill(-1);
    total[start] = 0;
    const open = [start];
    while (open.length) {
      let best = 0;
      for (let k = 1; k < open.length; k++) if (total[open[k]] < total[open[best]]) best = k;
      const i = open[best];
      open[best] = open[open.length - 1];
      open.pop();
      if (i === goal) break;
      for (const [dc, dr] of SIDES) {
        const next = i + dc + dr * this.cols;
        if (this.blocked[next]) continue;
        const sum = total[i] + cost(next);
        if (sum >= total[next]) continue;
        if (total[next] === Infinity) open.push(next);
        total[next] = sum;
        before[next] = i;
      }
    }
    if (total[goal] === Infinity) return null;
    const way: number[] = [];
    for (let i = goal; i !== start; i = before[i]) way.unshift(i);
    return way;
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

// Turns an ASCII map (see src/data/maps) into world positions.
import type { Box, Vec2 } from './collision';

/** Width and depth of one map cell, in world units. */
export const TILE = 2;

/** A group of touching bush tiles. A unit in any of them is in the patch. */
export interface BushPatch {
  tiles: Vec2[];
}

export interface ArenaMap {
  halfWidth: number;
  halfDepth: number;
  /** Centres of the indestructible wall tiles. */
  walls: Vec2[];
  /** Centres of the rock tiles. Their HP lives in the World. */
  rocks: Vec2[];
  bushes: BushPatch[];
  /** Where boxes may stand. */
  boxes: Vec2[];
  /** Spawn tiles per team number. The first member of a team gets the one furthest from the centre. */
  spawns: ReadonlyMap<number, Vec2[]>;
}

export function parseMap(text: string): ArenaMap {
  const rows = text.trim().split(/\r?\n/).map((r) => r.trim());
  const cols = rows[0].length;
  rows.forEach((row, i) => {
    if (row.length !== cols) throw new Error(`Map row ${i + 1} has ${row.length} tiles, expected ${cols}`);
    const bad = row.match(/[^X#Bo.1-9]/);
    if (bad) throw new Error(`Map row ${i + 1} has an unknown tile "${bad[0]}"`);
    const outer = i === 0 || i === rows.length - 1 ? row : row[0] + row[cols - 1];
    if (/[^X]/.test(outer)) throw new Error(`Map row ${i + 1} has a gap in the border, use X all around`);
  });

  const halfWidth = (cols * TILE) / 2;
  const halfDepth = (rows.length * TILE) / 2;
  const centre = (c: number, r: number): Vec2 => ({ x: (c + 0.5) * TILE - halfWidth, z: (r + 0.5) * TILE - halfDepth });
  const find = (tile: string): Vec2[] =>
    rows.flatMap((row, r) => [...row].flatMap((t, c) => (t === tile ? [centre(c, r)] : [])));

  const spawns = new Map<number, Vec2[]>();
  for (let team = 1; team <= 9; team++) {
    const tiles = find(String(team)).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z));
    if (tiles.length) spawns.set(team, tiles);
  }
  for (const team of [1, 2]) if (!spawns.has(team)) throw new Error(`Map needs a spawn tile for team ${team}`);

  return {
    halfWidth,
    halfDepth,
    walls: find('X'),
    rocks: find('#'),
    bushes: groupTouching(find('B')),
    boxes: find('o'),
    spawns,
  };
}

/** The bush patch a point is in, if any. */
export function bushAt(map: ArenaMap, p: Vec2): BushPatch | undefined {
  return map.bushes.find((b) =>
    b.tiles.some((t) => Math.abs(p.x - t.x) <= TILE / 2 && Math.abs(p.z - t.z) <= TILE / 2),
  );
}

const key = (x: number, z: number) => `${x},${z}`;

/**
 * Covers solid tiles with as few boxes as possible: grow each one right, then
 * down. Fewer boxes are cheaper and leave no seams for units to catch on.
 */
export function mergeTiles(tiles: readonly Vec2[]): Box[] {
  const free = new Set(tiles.map((t) => key(t.x, t.z)));
  const sorted = [...tiles].sort((a, b) => a.z - b.z || a.x - b.x);
  const boxes: Box[] = [];
  for (const { x, z } of sorted) {
    if (!free.has(key(x, z))) continue;
    let w = 1;
    while (free.has(key(x + w * TILE, z))) w++;
    const rowFree = (d: number) =>
      Array.from({ length: w }, (_, i) => key(x + i * TILE, z + d * TILE)).every((k) => free.has(k));
    let d = 1;
    while (rowFree(d)) d++;
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) free.delete(key(x + i * TILE, z + j * TILE));
    boxes.push({
      x: x + ((w - 1) * TILE) / 2,
      z: z + ((d - 1) * TILE) / 2,
      hx: (w * TILE) / 2,
      hz: (d * TILE) / 2,
    });
  }
  return boxes;
}

/** Splits bush tiles into patches that touch by a side. */
function groupTouching(tiles: readonly Vec2[]): BushPatch[] {
  const left = new Map(tiles.map((t) => [key(t.x, t.z), t]));
  const patches: BushPatch[] = [];
  for (const start of tiles) {
    if (!left.delete(key(start.x, start.z))) continue;
    const patch = [start];
    // The loop also visits tiles added while it runs.
    for (const t of patch) {
      for (const [dx, dz] of [[TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE]]) {
        const k = key(t.x + dx, t.z + dz);
        const next = left.get(k);
        if (!next) continue;
        left.delete(k);
        patch.push(next);
      }
    }
    patches.push({ tiles: patch });
  }
  return patches;
}

// Turns an ASCII map (see src/data/maps) into world positions. Pure, no three.js.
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
  /** Centre of every rock tile, for drawing. */
  rockTiles: Vec2[];
  /** Rock tiles merged into as few boxes as possible, for collisions. */
  rocks: Box[];
  bushes: BushPatch[];
  playerSpawn: Vec2;
  enemySpawns: Vec2[];
}

export function parseMap(text: string): ArenaMap {
  const rows = text.trim().split(/\r?\n/).map((r) => r.trim());
  const cols = rows[0].length;
  rows.forEach((row, i) => {
    if (row.length !== cols) throw new Error(`Map row ${i + 1} has ${row.length} tiles, expected ${cols}`);
    const bad = row.match(/[^#B.PE]/);
    if (bad) throw new Error(`Map row ${i + 1} has an unknown tile "${bad[0]}"`);
  });

  const halfWidth = (cols * TILE) / 2;
  const halfDepth = (rows.length * TILE) / 2;
  const centre = (c: number, r: number): Vec2 => ({ x: (c + 0.5) * TILE - halfWidth, z: (r + 0.5) * TILE - halfDepth });
  const find = (tile: string): Vec2[] =>
    rows.flatMap((row, r) => [...row].flatMap((t, c) => (t === tile ? [centre(c, r)] : [])));

  const players = find('P');
  const enemySpawns = find('E');
  if (players.length !== 1) throw new Error(`Map needs exactly one P, found ${players.length}`);
  if (!enemySpawns.length) throw new Error('Map needs at least one E');

  const rocks = mergeTiles(rows, '#').map(({ c, r, w, d }) => ({
    x: (c + w / 2) * TILE - halfWidth,
    z: (r + d / 2) * TILE - halfDepth,
    hx: (w * TILE) / 2,
    hz: (d * TILE) / 2,
  }));
  const bushes = floodFill(rows, 'B').map((cells) => ({ tiles: cells.map(([c, r]) => centre(c, r)) }));
  return { halfWidth, halfDepth, rockTiles: find('#'), rocks, bushes, playerSpawn: players[0], enemySpawns };
}

/** The bush patch a point is in, if any. */
export function bushAt(map: ArenaMap, p: Vec2): BushPatch | undefined {
  return map.bushes.find((b) =>
    b.tiles.some((t) => Math.abs(p.x - t.x) <= TILE / 2 && Math.abs(p.z - t.z) <= TILE / 2),
  );
}

/** Cover all matching tiles with rectangles: grow each one right, then down. */
function mergeTiles(rows: string[], tile: string): { c: number; r: number; w: number; d: number }[] {
  const free = rows.map((row) => [...row].map((t) => t === tile));
  const out: { c: number; r: number; w: number; d: number }[] = [];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[0].length; c++) {
      if (!free[r][c]) continue;
      let w = 1;
      while (free[r][c + w]) w++;
      let d = 1;
      while (free[r + d]?.slice(c, c + w).every(Boolean)) d++;
      for (let y = r; y < r + d; y++) free[y].fill(false, c, c + w);
      out.push({ c, r, w, d });
    }
  }
  return out;
}

/** Groups of matching tiles that touch by a side. */
function floodFill(rows: string[], tile: string): [number, number][][] {
  const seen = new Set<string>();
  const groups: [number, number][][] = [];
  const visit = (c: number, r: number, group: [number, number][]) => {
    if (rows[r]?.[c] !== tile || seen.has(`${c},${r}`)) return;
    seen.add(`${c},${r}`);
    group.push([c, r]);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) visit(c + dc, r + dr, group);
  };
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const group: [number, number][] = [];
      visit(c, r, group);
      if (group.length) groups.push(group);
    }
  });
  return groups;
}

import { describe, expect, it } from 'vitest';
import { arena01 } from '../data/maps/arena01';
import { resolveCollisions } from './collision';
import { bushAt, mergeTiles, parseMap, TILE } from './map';

/** Adds the X border every map needs. */
const bordered = (rows: string[]) => {
  const edge = 'X'.repeat(rows[0].length + 2);
  return [edge, ...rows.map((r) => `X${r}X`), edge].join('\n');
};

describe('parseMap', () => {
  it('centres the map and separates walls from rocks', () => {
    const m = parseMap(bordered(['##.', '.P.', '.E.']));
    expect(m.halfWidth).toBe(2.5 * TILE);
    expect(m.playerSpawn).toEqual({ x: 0, z: 0 });
    expect(m.walls).toHaveLength(16);
    expect(m.rocks).toHaveLength(2);
  });
  it('groups touching bush tiles into one patch', () => {
    const m = parseMap(bordered(['BB.B', 'B.PE']));
    expect(m.bushes.map((b) => b.tiles.length)).toEqual([3, 1]);
    expect(bushAt(m, m.bushes[1].tiles[0])).toBe(m.bushes[1]);
    expect(bushAt(m, m.playerSpawn)).toBeUndefined();
  });
  it('explains mistakes in hand-edited maps', () => {
    expect(() => parseMap('XXX\nXX')).toThrow('Map row 2 has 2 tiles, expected 3');
    expect(() => parseMap(bordered(['PE?']))).toThrow('Map row 2 has an unknown tile "?"');
    expect(() => parseMap('XXXX\n.PEX\nXXXX')).toThrow('Map row 2 has a gap in the border');
    expect(() => parseMap(bordered(['E.']))).toThrow('exactly one P');
    expect(() => parseMap(bordered(['P.']))).toThrow('at least one E');
  });
});

describe('mergeTiles', () => {
  it('covers the same area with fewer boxes', () => {
    const tiles = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 0, z: 2 }, { x: 2, z: 2 }, { x: 0, z: 4 }];
    const boxes = mergeTiles(tiles);
    expect(boxes).toEqual([
      { x: 1, z: 1, hx: 2, hz: 2 },
      { x: 0, z: 4, hx: 1, hz: 1 },
    ]);
  });
});

describe('arena01', () => {
  const rows = arena01.trim().split('\n').map((r) => r.replace(/[PE]/g, '.'));
  it('is the same from all four sides', () => {
    expect(rows.map((r) => [...r].reverse().join(''))).toEqual(rows);
    expect([...rows].reverse()).toEqual(rows);
  });
  it('has 6 bush patches and free spawns', () => {
    const m = parseMap(arena01);
    const solids = mergeTiles([...m.walls, ...m.rocks]);
    expect(m.bushes).toHaveLength(6);
    for (const s of [m.playerSpawn, ...m.enemySpawns]) {
      expect(resolveCollisions({ ...s, r: 0.7 }, solids)).toEqual(s);
    }
  });
});

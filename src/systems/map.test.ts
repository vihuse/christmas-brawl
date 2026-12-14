import { describe, expect, it } from 'vitest';
import { arena01 } from '../data/maps/arena01';
import { resolveCollisions } from './collision';
import { bushAt, parseMap, TILE } from './map';

describe('parseMap', () => {
  it('centres the map and merges rocks into boxes', () => {
    const m = parseMap('###\n#P#\n.E.');
    expect(m.halfWidth).toBe(1.5 * TILE);
    expect(m.playerSpawn).toEqual({ x: 0, z: 0 });
    expect(m.rockTiles).toHaveLength(5);
    expect(m.rocks).toHaveLength(3);
  });
  it('groups touching bush tiles into one patch', () => {
    const m = parseMap('BB.B\nB.PE');
    expect(m.bushes.map((b) => b.tiles.length)).toEqual([3, 1]);
    expect(bushAt(m, m.bushes[1].tiles[0])).toBe(m.bushes[1]);
    expect(bushAt(m, m.playerSpawn)).toBeUndefined();
  });
  it('explains mistakes in hand-edited maps', () => {
    expect(() => parseMap('PE.\n..')).toThrow('Map row 2 has 2 tiles, expected 3');
    expect(() => parseMap('PE\n.x')).toThrow('Map row 2 has an unknown tile "x"');
    expect(() => parseMap('E.')).toThrow('exactly one P');
    expect(() => parseMap('P.')).toThrow('at least one E');
  });
});

describe('arena01', () => {
  const rows = arena01.trim().split('\n').map((r) => r.replace(/[PE]/g, '.'));
  it('is the same from all four sides', () => {
    expect(rows.map((r) => [...r].reverse().join(''))).toEqual(rows);
    expect([...rows].reverse()).toEqual(rows);
  });
  it('has 4 bush patches and free spawns', () => {
    const m = parseMap(arena01);
    expect(m.bushes).toHaveLength(4);
    for (const s of [m.playerSpawn, ...m.enemySpawns]) {
      expect(resolveCollisions({ ...s, r: 0.7 }, m.rocks)).toEqual(s);
    }
  });
});

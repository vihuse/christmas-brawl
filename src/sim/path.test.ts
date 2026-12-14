import { describe, expect, it } from 'vitest';
import { mergeTiles, parseMap } from './map';
import { PathFinder } from './path';

/** 5 x 3 tiles inside the walls, with one rock in the middle at 0, 0. */
const map = parseMap(['XXXXXXX', 'X.....X', 'X1.#.2X', 'X.....X', 'XXXXXXX'].join('\n'));
const paths = new PathFinder(map, mergeTiles([...map.walls, ...map.rocks]));

describe('PathFinder', () => {
  it('goes straight when nothing is in the way', () => {
    const to = { x: 4, z: 2 };
    expect(paths.next({ x: -4, z: 2 }, to, 0.5)).toBe(to);
  });
  it('gets around a rock, also from its corner', () => {
    const to = { x: 4, z: 0 };
    for (const start of [{ x: -4, z: 0 }, { x: -1.37, z: -1.34 }, { x: -1.5, z: 0.9 }]) {
      const at = { ...start };
      let steps = 0;
      while (Math.hypot(to.x - at.x, to.z - at.z) > 0.2 && steps++ < 200) {
        const next = paths.next(at, to, 0.5);
        const d = Math.hypot(next.x - at.x, next.z - at.z);
        const step = Math.min(0.15, d);
        at.x += ((next.x - at.x) / d) * step;
        at.z += ((next.z - at.z) / d) * step;
        expect(Math.abs(at.x) < 1 && Math.abs(at.z) < 1).toBe(false);
      }
      expect(steps).toBeLessThan(200);
    }
  });
});

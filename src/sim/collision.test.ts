import { describe, expect, it } from 'vitest';
import { pushOutOfBox, pushOutOfCircle, resolveCollisions } from './collision';

const box = { x: 0, z: 0, hx: 2, hz: 1 };

describe('circle vs circle', () => {
  it('pushes out along the line between centres', () => {
    const p = pushOutOfCircle({ x: -1, z: 0.5, r: 0.5 }, { x: 0, z: 0, r: 1 });
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.5);
  });
  it('handles sitting exactly on the other centre', () => {
    const p = pushOutOfCircle({ x: 0, z: 0, r: 0.5 }, { x: 0, z: 0, r: 1 });
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.5);
  });
});

describe('circle vs box', () => {
  it('leaves a circle that is not touching alone', () => {
    expect(pushOutOfBox({ x: 2.6, z: 0, r: 0.5 }, box)).toMatchObject({ x: 2.6, z: 0 });
  });
  it('pushes straight out of a side, so units slide along walls', () => {
    const p = pushOutOfBox({ x: 1.3, z: 1.2, r: 0.5 }, box);
    expect(p.x).toBeCloseTo(1.3);
    expect(p.z).toBeCloseTo(1.5);
  });
  it('goes round corners instead of snagging', () => {
    const p = pushOutOfBox({ x: 2.2, z: 1.2, r: 0.5 }, box);
    expect(Math.hypot(p.x - 2, p.z - 1)).toBeCloseTo(0.5);
  });
  it('gets out through the closest side from inside', () => {
    expect(pushOutOfBox({ x: 1.8, z: 0, r: 0.5 }, box)).toEqual({ x: 2.5, z: 0 });
  });
});

describe('resolveCollisions', () => {
  it('never lets another unit push a unit into a wall', () => {
    const p = resolveCollisions({ x: 0, z: 1.5, r: 0.5 }, [box], [{ x: 0, z: 2.2, r: 0.5 }]);
    expect(p.z).toBeGreaterThanOrEqual(1.5 - 1e-6);
  });
});

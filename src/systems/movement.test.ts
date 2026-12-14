import { describe, expect, it } from 'vitest';
import { clampLength, dampAngle } from './movement';

describe('clampLength', () => {
  it('makes diagonals as fast as straight lines', () => {
    const v = clampLength({ x: 1, z: 1 });
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(1);
  });
  it('leaves zero alone', () => {
    expect(clampLength({ x: 0, z: 0 })).toEqual({ x: 0, z: 0 });
  });
});

describe('dampAngle', () => {
  it('turns the short way across the half-turn seam', () => {
    expect(dampAngle(3, -3, 10, 0.05)).toBeGreaterThan(3);
  });
});

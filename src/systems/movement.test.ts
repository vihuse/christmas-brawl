import { describe, expect, it } from 'vitest';
import { ARENA, COVER, PLAYER_SPAWN } from '../data/arena';
import { clampLength, dampAngle, resolveCollisions } from './movement';

describe('clampLength', () => {
  it('makes diagonals as fast as straight lines', () => {
    const v = clampLength({ x: 1, z: 1 });
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(1);
  });
  it('leaves zero alone', () => {
    expect(clampLength({ x: 0, z: 0 })).toEqual({ x: 0, z: 0 });
  });
});

describe('resolveCollisions', () => {
  it('pushes out of an obstacle and keeps the sideways part, so units slide', () => {
    const p = resolveCollisions({ x: -1, z: 0.5, r: 0.5 }, [{ x: 0, z: 0, r: 1 }], 20, 20);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.5);
    expect(p.z).toBeGreaterThan(0);
  });
  it('handles sitting exactly on the obstacle centre', () => {
    const p = resolveCollisions({ x: 0, z: 0, r: 0.5 }, [{ x: 0, z: 0, r: 1 }], 20, 20);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.5);
  });
  it('keeps the body inside the arena', () => {
    expect(resolveCollisions({ x: 99, z: -99, r: 0.5 }, [], 10, 8)).toEqual({ x: 9.5, z: -7.5 });
  });
});

describe('dampAngle', () => {
  it('turns the short way across the ±π seam', () => {
    expect(dampAngle(3, -3, 10, 0.05)).toBeGreaterThan(3);
  });
});

describe('arena layout', () => {
  it('spawns the player clear of cover and inside the arena', () => {
    const body = { ...PLAYER_SPAWN, r: 0.5 };
    expect(resolveCollisions(body, COVER, ARENA.halfWidth, ARENA.halfDepth)).toEqual({ ...PLAYER_SPAWN });
  });
});

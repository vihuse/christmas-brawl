// Small pure helpers for movement and smoothing.
import type { Vec2 } from './collision';

/** Scale a direction down to length 1, so diagonals are not faster. */
export function clampLength(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.z);
  return len > 1 ? { x: v.x / len, z: v.z / len } : v;
}

/** Fraction to blend this frame so that smoothing does not depend on frame rate. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Turn from one angle towards another the short way round. */
export function dampAngle(from: number, to: number, rate: number, dt: number): number {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + diff * damp(rate, dt);
}

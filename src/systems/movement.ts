// Pure 2D movement maths on the ground plane. No three.js, so it is unit-testable.

export interface Vec2 {
  x: number;
  z: number;
}
export interface Circle extends Vec2 {
  r: number;
}

/** Scale a direction down to length 1, so diagonals are not faster. */
export function clampLength(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.z);
  return len > 1 ? { x: v.x / len, z: v.z / len } : v;
}

/** Push a circle out of every obstacle, then keep it inside the arena. */
export function resolveCollisions(body: Circle, obstacles: readonly Circle[], halfWidth: number, halfDepth: number): Vec2 {
  let { x, z } = body;
  // A few passes settle the case of touching two obstacles at once.
  for (let pass = 0; pass < 4; pass++) {
    for (const o of obstacles) {
      const dx = x - o.x;
      const dz = z - o.z;
      const min = body.r + o.r;
      const dist = Math.hypot(dx, dz);
      if (dist >= min) continue;
      const nx = dist > 1e-6 ? dx / dist : 1;
      const nz = dist > 1e-6 ? dz / dist : 0;
      x = o.x + nx * min;
      z = o.z + nz * min;
    }
    x = Math.max(-halfWidth + body.r, Math.min(halfWidth - body.r, x));
    z = Math.max(-halfDepth + body.r, Math.min(halfDepth - body.r, z));
  }
  return { x, z };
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

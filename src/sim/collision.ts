// Pure 2D collision maths on the ground plane. No three.js, so it is unit-testable.
// Runs thousands of times per second: nothing here may create objects without need.

export interface Vec2 {
  x: number;
  z: number;
}
export interface Circle extends Vec2 {
  r: number;
}
/** Axis-aligned box: centre plus half sizes. */
export interface Box extends Vec2 {
  hx: number;
  hz: number;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Where a circle has to move to stop overlapping another circle. */
export function pushOutOfCircle(body: Circle, o: Circle): Vec2 {
  const dx = body.x - o.x;
  const dz = body.z - o.z;
  const min = body.r + o.r;
  if (Math.abs(dx) >= min || Math.abs(dz) >= min) return body;
  const dist = Math.hypot(dx, dz);
  if (dist >= min) return body;
  if (dist < 1e-6) return { x: o.x + min, z: o.z };
  return { x: o.x + (dx / dist) * min, z: o.z + (dz / dist) * min };
}

/** Where a circle has to move to stop overlapping a box. */
export function pushOutOfBox(body: Circle, b: Box): Vec2 {
  const dx = body.x - b.x;
  const dz = body.z - b.z;
  const nearX = clamp(dx, -b.hx, b.hx);
  const nearZ = clamp(dz, -b.hz, b.hz);
  const ox = dx - nearX;
  const oz = dz - nearZ;
  if (Math.abs(ox) >= body.r || Math.abs(oz) >= body.r) return body;
  const dist = Math.hypot(ox, oz);
  if (dist >= body.r) return body;
  if (dist > 1e-6) {
    return { x: b.x + nearX + (ox / dist) * body.r, z: b.z + nearZ + (oz / dist) * body.r };
  }
  // The centre is inside the box: leave through the closest side.
  const outX = b.hx - Math.abs(dx);
  const outZ = b.hz - Math.abs(dz);
  if (outX < outZ) return { x: b.x + (dx < 0 ? -1 : 1) * (b.hx + body.r), z: body.z };
  return { x: body.x, z: b.z + (dz < 0 ? -1 : 1) * (b.hz + body.r) };
}

/** Push a circle out of every obstacle. Keeps the sideways part, so units slide. */
export function resolveCollisions(body: Circle, boxes: readonly Box[], circles: readonly Circle[] = []): Vec2 {
  const p = { ...body };
  // A few passes settle the case of touching several obstacles at once.
  // Boxes go last: a crowd must never push a unit into a wall.
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (const c of circles) touched = moveTo(p, pushOutOfCircle(p, c)) || touched;
    for (const b of boxes) touched = moveTo(p, pushOutOfBox(p, b)) || touched;
    if (!touched) break;
  }
  return { x: p.x, z: p.z };
}

/** @returns whether that is another place */
function moveTo(p: Vec2, to: Vec2): boolean {
  if (to === p) return false;
  p.x = to.x;
  p.z = to.z;
  return true;
}

/**
 * First contact of the segment a-b with a box, as a 0 to 1 fraction, or null.
 * `pad` grows the box, to sweep a circle of that radius. Sweeping means fast
 * projectiles cannot skip through thin walls.
 */
export function segmentHitsBox(a: Vec2, b: Vec2, box: Box, pad = 0): number | null {
  let enter = 0;
  let exit = 1;
  for (let axis = 0; axis < 2; axis++) {
    const start = axis ? a.z - box.z : a.x - box.x;
    const delta = axis ? b.z - a.z : b.x - a.x;
    const half = (axis ? box.hz : box.hx) + pad;
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(start) > half) return null;
      continue;
    }
    const t1 = (-half - start) / delta;
    const t2 = (half - start) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    exit = Math.min(exit, Math.max(t1, t2));
    if (enter > exit) return null;
  }
  return enter;
}

/** Whether a circle of this radius can move from a to b without touching the box. */
export function sweepMissesBox(a: Vec2, b: Vec2, box: Box, r: number): boolean {
  // Most boxes are far away, so this answers nearly every call.
  if (segmentHitsBox(a, b, box, r) === null) return true;
  if (segmentHitsBox(a, b, box) !== null) return false;
  const toBox = (p: Vec2) => Math.hypot(Math.max(0, Math.abs(p.x - box.x) - box.hx), Math.max(0, Math.abs(p.z - box.z) - box.hz));
  if (toBox(a) < r || toBox(b) < r) return false;
  // Otherwise the closest point of the box is one of its corners.
  return [-1, 1].every((sx) =>
    [-1, 1].every((sz) => segmentHitsCircle(a, b, { x: box.x + sx * box.hx, z: box.z + sz * box.hz, r }) === null),
  );
}

/** First contact of the segment a-b with a circle, as a 0 to 1 fraction, or null. */
export function segmentHitsCircle(a: Vec2, b: Vec2, c: Circle, pad = 0): number | null {
  const r = c.r + pad;
  const fx = a.x - c.x;
  const fz = a.z - c.z;
  const inside = fx * fx + fz * fz - r * r;
  if (inside <= 0) return 0;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const half = fx * dx + fz * dz;
  const disc = half * half - len2 * inside;
  if (len2 < 1e-12 || disc < 0) return null;
  const t = (-half - Math.sqrt(disc)) / len2;
  return t >= 0 && t <= 1 ? t : null;
}

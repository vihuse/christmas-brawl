// Pure 2D collision maths on the ground plane. No three.js, so it is unit-testable.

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
    for (const c of circles) Object.assign(p, pick(pushOutOfCircle(p, c)));
    for (const b of boxes) Object.assign(p, pick(pushOutOfBox(p, b)));
  }
  return pick(p);
}

const pick = ({ x, z }: Vec2): Vec2 => ({ x, z });

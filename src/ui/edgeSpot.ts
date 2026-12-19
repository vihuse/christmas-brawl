// Where a small marker at the edge of the screen goes. All in pixels of the screen.

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Space between a marker and what it keeps clear of. */
const GAP = 6;

/** How far a marker of this radius reaches into a block. */
const touches = ({ x, y }: Point, r: number, b: Rect) =>
  x > b.left - r - GAP && x < b.right + r + GAP && y > b.top - r - GAP && y < b.bottom + r + GAP;

/**
 * The spot for a marker that shows the way to `at`: where the line from the centre of the screen
 * leaves it, or `at` itself if that is on the screen. Moves aside for sticks and buttons, along
 * the edge if possible.
 * @param blocks what must stay clear
 */
export function edgeSpot(at: Point, r: number, screen: Rect, blocks: readonly Rect[]): Point {
  const left = screen.left + r + GAP;
  const right = screen.right - r - GAP;
  const top = screen.top + r + GAP;
  const bottom = screen.bottom - r - GAP;
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const dx = at.x - middle.x;
  const dy = at.y - middle.y;
  const share = Math.min(1, (right - middle.x) / Math.max(1, Math.abs(dx)), (bottom - middle.y) / Math.max(1, Math.abs(dy)));
  const spot = { x: middle.x + dx * share, y: middle.y + dy * share };
  if (!blocks.some((b) => touches(spot, r, b))) return spot;

  let best = spot;
  let least = Infinity;
  const onEdge = (p: Point) => p.x <= left + 1 || p.x >= right - 1 || p.y <= top + 1 || p.y >= bottom - 1;
  const far = screen.right - screen.left + screen.bottom - screen.top;
  const tryAt = (p: Point) => {
    if (p.x < left - 0.5 || p.x > right + 0.5 || p.y < top - 0.5 || p.y > bottom + 0.5) return;
    if (blocks.some((b) => touches(p, r, b))) return;
    const cost = Math.hypot(p.x - spot.x, p.y - spot.y) + (onEdge(p) || !onEdge(spot) ? 0 : far);
    if (cost < least) [best, least] = [p, cost];
  };
  for (const b of blocks) {
    for (const x of [b.left - r - GAP, b.right + r + GAP]) for (const y of [spot.y, top, bottom]) tryAt({ x, y });
    for (const y of [b.top - r - GAP, b.bottom + r + GAP]) for (const x of [spot.x, left, right]) tryAt({ x, y });
  }
  return best;
}

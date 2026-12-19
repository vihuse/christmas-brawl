import { describe, expect, it } from 'vitest';
import { edgeSpot, type Rect } from './edgeSpot';

/** A phone of 800 x 360 with its sticks and buttons, as in touch.css. */
const SCREEN: Rect = { left: 0, top: 0, right: 800, bottom: 360 };
const STICKS: Rect[] = [
  { left: 30, top: 229, right: 141, bottom: 340 },
  { left: 659, top: 245, right: 760, bottom: 346 },
  { left: 551, top: 206, right: 619, bottom: 275 },
  { left: 576, top: 8, right: 792, bottom: 72 },
];
const R = 22;

describe('edgeSpot', () => {
  it('points the way from the centre, at the edge', () => {
    expect(edgeSpot({ x: 2000, y: 180 }, R, SCREEN, [])).toEqual({ x: 772, y: 180 });
    const { x, y } = edgeSpot({ x: 400, y: -900 }, R, SCREEN, []);
    expect([x, y]).toEqual([400, 28]);
  });
  it('leaves a place on the screen as it is', () => {
    expect(edgeSpot({ x: 300, y: 150 }, R, SCREEN, STICKS)).toEqual({ x: 300, y: 150 });
  });
  it('stays on the screen, at its edge and clear of every stick and button, whatever the direction', () => {
    for (let a = 0; a < 2 * Math.PI; a += 0.02) {
      const { x, y } = edgeSpot({ x: 400 + Math.cos(a) * 5000, y: 180 + Math.sin(a) * 5000 }, R, SCREEN, STICKS);
      expect(x >= R && x <= 800 - R && y >= R && y <= 360 - R, `${a}`).toBe(true);
      for (const b of STICKS) expect(x + R > b.left && x - R < b.right && y + R > b.top && y - R < b.bottom, `${a}: ${x}, ${y}`).toBe(false);
      expect(Math.min(x, 800 - x, y, 360 - y), `${a}`).toBeLessThan(R + 10);
    }
  });
});

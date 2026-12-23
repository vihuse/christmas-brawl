import { describe, expect, it } from 'vitest';
import { CANCEL_ZONE, ON_SELF, pickStick, ROLL, SPOT_REACH, Stick, TAP_TIME } from './stick';

/** The drawn circles on a phone 360 px high. */
const ATTACK = { x: 100, y: 100, r: 50 };
const SPECIAL = { x: 100, y: 100, r: 34 };

describe('pickStick', () => {
  const skill = { x: 700, y: 250, r: 36 };
  const pick = (x: number, y: number, ready: boolean) => pickStick(x, y, 900, skill, ready);
  it('gives the special only when it is charged, otherwise a normal attack', () => {
    expect(pick(700, 250, true)).toBe('skill');
    expect(pick(740, 250, true)).toBe('skill');
    expect(pick(700, 250, false)).toBe('attack');
  });
  it('splits the rest of the screen between move and attack', () => {
    for (const ready of [true, false]) {
      expect(pick(200, 250, ready)).toBe('move');
      expect(pick(820, 340, ready)).toBe('attack');
    }
  });
});

describe('Stick', () => {
  /** The thumb lands this far right of the middle at second 0. */
  const press = (circle = ATTACK, off = 0, middleAims = false) => {
    const s = new Stick();
    s.middleAims = middleAims;
    s.down(1, circle.x + off, circle.y, circle, 0);
    return s;
  };
  const QUICK = 0.1;
  const LATE = TAP_TIME + 0.1;

  for (const [name, circle] of Object.entries({ attack: ATTACK, special: SPECIAL })) {
    describe(name, () => {
      it('reads a quick touch as a tap wherever it lands, even if the thumb rolls', () => {
        for (const off of [0, 15, 25, 40, -120]) {
          const s = press(circle, off);
          s.move(circle.x + off + ROLL - 1, circle.y);
          expect([s.aiming, s.cancels(QUICK)], String(off)).toEqual([false, false]);
          expect(s.up(QUICK), String(off)).toEqual({ kind: 'tap' });
          expect(s.active).toBe(false);
        }
      });
      it('cancels when held too long without a drag, wherever it landed', () => {
        for (const off of [0, 40]) {
          const s = press(circle, off);
          expect(s.cancels(TAP_TIME)).toBe(false);
          expect([s.aiming, s.cancels(LATE)]).toEqual([false, true]);
          expect(s.up(LATE)).toEqual({ kind: 'cancel' });
        }
      });
      it('fires in the dragged direction, however long it was held', () => {
        for (const now of [QUICK, 5]) {
          const s = press(circle);
          s.move(300, 100);
          expect(s.cancels(now)).toBe(false);
          expect(s.up(now)).toEqual({ kind: 'aimed', value: { x: 1, y: 0 } });
        }
      });
      it('aims from the middle of the circle, not from where the thumb landed', () => {
        const s = press(circle, 30);
        s.move(100, 100 - 60);
        const { x, y } = s.aim;
        expect(x).toBeCloseTo(0);
        expect(y).toBeCloseTo(-1);
      });
      it('cancels 20 px around that middle after a drag, also quickly, and aims again outside', () => {
        const s = press(circle, 25);
        s.move(180, 100);
        expect([s.aiming, s.cancels(QUICK)]).toEqual([true, false]);
        s.move(100, 100 + CANCEL_ZONE - 1);
        expect([s.aiming, s.cancels(QUICK)]).toEqual([false, true]);
        s.move(100, 100 + CANCEL_ZONE + 1);
        expect([s.aiming, s.cancels(QUICK)]).toEqual([true, false]);
        s.move(100 - CANCEL_ZONE + 1, 100);
        expect(s.up(QUICK)).toEqual({ kind: 'cancel' });
        expect(s.cancels(LATE)).toBe(false);
      });
    });
  }

  describe('that aims at the unit itself near the middle', () => {
    /** Dragged out first, then to this many pixels from the middle. */
    const at = (px: number) => {
      const s = press(SPECIAL, 0, true);
      s.move(100, 200);
      s.move(100 + px, 100);
      return s;
    };
    it('still reads a tap and a long hold', () => {
      expect(press(SPECIAL, 25, true).up(QUICK)).toEqual({ kind: 'tap' });
      expect(press(SPECIAL, 25, true).up(LATE)).toEqual({ kind: 'cancel' });
    });
    it('cancels in the middle', () => {
      for (const px of [0, 10, CANCEL_ZONE - 1]) expect(at(px).up(QUICK), String(px)).toEqual({ kind: 'cancel' });
    });
    it('aims exactly at the unit itself right outside that', () => {
      for (const px of [CANCEL_ZONE + 1, ON_SELF - 1]) {
        const s = at(px);
        expect([s.aiming, s.cancels(LATE)], String(px)).toEqual([true, false]);
        expect(s.up(LATE), String(px)).toEqual({ kind: 'aimed', value: { x: 0, y: 0 } });
      }
    });
    it('grows without a jump from there to 1, further out than the drawn circle', () => {
      let last = 0;
      for (let px = CANCEL_ZONE + 1; px <= SPOT_REACH + 20; px++) {
        const { x } = at(px).aim;
        expect(x).toBeGreaterThanOrEqual(last);
        expect(x - last).toBeLessThan(0.03);
        last = x;
      }
      expect(at((ON_SELF + SPOT_REACH) / 2).aim.x).toBeCloseTo(0.5);
      expect(last).toBeCloseTo(1);
    });
  });
  it('forgets the last drag', () => {
    const s = press();
    s.move(180, 100);
    s.up(QUICK);
    s.down(2, 100, 100, ATTACK, 7);
    expect(s.up(7 + QUICK)).toEqual({ kind: 'tap' });
  });
  it('lets a floating stick start under the thumb and follow it, so turning back reacts at once', () => {
    const s = new Stick(true);
    s.down(1, 100, 100, { x: 60, y: 300, r: 50 }, 0);
    expect(s.value).toEqual({ x: 0, y: 0 });
    s.move(300, 100);
    expect(s.origin).toEqual({ x: 250, y: 100 });
    s.move(225, 100);
    expect(s.value.x).toBeLessThan(0);
  });
});

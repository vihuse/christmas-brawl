import { describe, expect, it } from 'vitest';
import { pickStick, Stick } from './stick';

const R = 50;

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
  it('reads a quick touch as a tap, even if the thumb rolls a little', () => {
    const s = new Stick();
    s.down(1, 100, 100);
    s.move(106, 104, R);
    expect(s.aiming).toBe(false);
    expect(s.up()).toEqual({ kind: 'tap' });
    expect(s.active).toBe(false);
  });
  it('fires in the dragged direction', () => {
    const s = new Stick();
    s.down(1, 100, 100);
    s.move(300, 100, R);
    expect(s.up()).toEqual({ kind: 'aimed', value: { x: 1, y: 0 } });
  });
  it('cancels when dragged back to the centre', () => {
    const s = new Stick();
    s.down(1, 100, 100);
    s.move(150, 100, R);
    s.move(102, 100, R);
    expect(s.up()).toEqual({ kind: 'cancel' });
  });
  describe('whose middle aims too', () => {
    const CANCEL = { x: 200, y: 20, r: 20 };
    const start = () => {
      const s = new Stick();
      s.middleAims = true;
      s.down(1, 100, 100);
      return s;
    };
    it('still reads a tap, and shows no X for it', () => {
      const s = start();
      s.move(106, 104, R, CANCEL);
      expect([s.aiming, s.canCancel]).toEqual([false, false]);
      expect(s.up()).toEqual({ kind: 'tap' });
    });
    it('aims at the unit itself when dragged back to the middle', () => {
      const s = start();
      s.move(150, 100, R, CANCEL);
      s.move(102, 100, R, CANCEL);
      expect([s.aiming, s.canCancel]).toEqual([true, true]);
      expect(s.up()).toEqual({ kind: 'aimed', value: { x: 0, y: 0 } });
    });
    it('grows without a jump from 0 in the middle to 1 at the edge', () => {
      const s = start();
      s.move(150, 100, R);
      let last = 0;
      for (let x = 100; x <= 150; x++) {
        s.move(x, 100, R);
        expect(s.aim.x).toBeGreaterThanOrEqual(last);
        expect(s.aim.x - last).toBeLessThan(0.04);
        last = s.aim.x;
      }
      expect(last).toBeCloseTo(1);
    });
    it('cancels only on the X, and aims again after leaving it', () => {
      const s = start();
      s.move(200, 20, R, CANCEL);
      expect([s.aiming, s.onCancel]).toEqual([false, true]);
      s.move(150, 100, R, CANCEL);
      expect(s.aiming).toBe(true);
      s.move(195, 25, R, CANCEL);
      expect(s.up()).toEqual({ kind: 'cancel' });
      expect([s.canCancel, s.onCancel]).toEqual([false, false]);
    });
  });
  it('forgets the last drag', () => {
    const s = new Stick();
    s.down(1, 100, 100);
    s.move(150, 100, R);
    s.up();
    s.down(2, 0, 0);
    expect(s.up()).toEqual({ kind: 'tap' });
  });
  it('lets a floating stick follow the thumb, so turning back reacts at once', () => {
    const s = new Stick(true);
    s.down(1, 100, 100);
    s.move(300, 100, R);
    expect(s.origin).toEqual({ x: 250, y: 100 });
    s.move(225, 100, R);
    expect(s.value.x).toBeLessThan(0);
  });
});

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
  it('says that letting go cancels only after a drag, and aims again when dragged out', () => {
    const s = new Stick();
    s.down(1, 100, 100);
    s.move(106, 104, R);
    expect(s.cancels).toBe(false);
    s.move(150, 100, R);
    expect([s.aiming, s.cancels]).toEqual([true, false]);
    s.move(102, 100, R);
    expect([s.aiming, s.cancels]).toEqual([false, true]);
    s.move(150, 100, R);
    expect([s.aiming, s.cancels]).toEqual([true, false]);
    s.up();
    expect(s.cancels).toBe(false);
  });
  describe('that aims at the unit itself near the middle', () => {
    const RADIUS = 1000;
    /** Dragged to the edge first, then to this share of the radius. */
    const at = (share: number) => {
      const s = new Stick();
      s.middleAims = true;
      s.down(1, 0, 0);
      s.move(0, RADIUS, RADIUS);
      s.move(share * RADIUS, 0, RADIUS);
      return s;
    };
    it('still reads a tap', () => {
      const s = new Stick();
      s.middleAims = true;
      s.down(1, 100, 100);
      s.move(106, 104, R);
      expect([s.aiming, s.cancels]).toEqual([false, false]);
      expect(s.up()).toEqual({ kind: 'tap' });
    });
    it('cancels in the middle', () => {
      for (const share of [0, 0.1, 0.25]) {
        const s = at(share);
        expect([s.aiming, s.cancels], String(share)).toEqual([false, true]);
        expect(s.up(), String(share)).toEqual({ kind: 'cancel' });
      }
    });
    it('aims exactly at the unit itself around that', () => {
      for (const share of [0.26, 0.33, 0.4]) {
        const s = at(share);
        expect([s.aiming, s.cancels], String(share)).toEqual([true, false]);
        expect(s.up(), String(share)).toEqual({ kind: 'aimed', value: { x: 0, y: 0 } });
      }
    });
    it('grows without a jump from there to 1 at the edge', () => {
      let last = 0;
      for (let share = 0.26; share < 1.005; share += 0.01) {
        const { x } = at(share).aim;
        expect(x).toBeGreaterThanOrEqual(last);
        expect(x - last).toBeLessThan(0.02);
        last = x;
      }
      expect(at(0.7).aim.x).toBeCloseTo(0.5);
      expect(last).toBeCloseTo(1);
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

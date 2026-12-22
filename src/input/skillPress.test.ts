import { describe, expect, it } from 'vitest';
import { SkillPress } from './skillPress';

describe('SkillPress', () => {
  it('does nothing without a charge', () => {
    const s = new SkillPress();
    s.press(0);
    expect(s.held).toBe(false);
    s.release(1);
    expect(s.take()).toBeNull();
  });
  it('ignores a press from before the charge was full', () => {
    const s = new SkillPress();
    s.press(0);
    s.ready = true;
    expect(s.held).toBe(false);
    s.release(1);
    expect(s.take()).toBeNull();
  });
  it('aims while held and is used once on release', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press(0);
    expect(s.held).toBe(true);
    s.release(1);
    expect(s.held).toBe(false);
    // The charge is as good as spent, so a second press must not aim again.
    s.press(0);
    expect(s.held).toBe(false);
    expect(s.take()).toBe('aimed');
    expect(s.take()).toBeNull();
  });
  it('knows a tap, and is not used after a cancel', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press(5);
    s.release(5.1);
    expect(s.take()).toBe('tap');
    s.press(6);
    s.cancel();
    s.release(7);
    expect(s.take()).toBeNull();
  });
});

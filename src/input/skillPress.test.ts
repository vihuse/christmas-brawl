import { describe, expect, it } from 'vitest';
import { SkillPress } from './skillPress';

describe('SkillPress', () => {
  it('does nothing without a charge', () => {
    const s = new SkillPress();
    s.press('key', 0);
    expect(s.held).toBe(false);
    s.release('key', 1);
    expect(s.take()).toBeNull();
  });
  it('ignores a press from before the charge was full', () => {
    const s = new SkillPress();
    s.press('key', 0);
    s.ready = true;
    expect(s.held).toBe(false);
    s.release('key', 1);
    expect(s.take()).toBeNull();
  });
  it('aims while held and is used once on release', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press('key', 0);
    expect(s.held).toBe(true);
    s.release('key', 1);
    expect(s.held).toBe(false);
    // The charge is as good as spent, so a second press must not aim again.
    s.press('key', 0);
    expect(s.held).toBe(false);
    expect(s.take()).toBe('aimed');
    expect(s.take()).toBeNull();
  });
  it('knows a tap, and is not used after a cancel', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press('key', 5);
    s.release('key', 5.1);
    expect(s.take()).toBe('tap');
    s.press('key', 6);
    s.cancel();
    s.release('key', 7);
    expect(s.take()).toBeNull();
  });
  it('is let go only by what holds it', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press('key', 0);
    s.press('mouse', 1);
    s.release('mouse', 2);
    expect(s.heldBy).toBe('key');
    expect(s.take()).toBeNull();
    s.release('key', 3);
    expect(s.take()).toBe('aimed');
  });
});

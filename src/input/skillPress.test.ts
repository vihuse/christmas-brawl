import { describe, expect, it } from 'vitest';
import { SkillPress } from './skillPress';

describe('SkillPress', () => {
  it('does nothing without a charge', () => {
    const s = new SkillPress();
    s.press();
    expect(s.held).toBe(false);
    s.release();
    expect(s.take()).toBe(false);
  });
  it('ignores a press from before the charge was full', () => {
    const s = new SkillPress();
    s.press();
    s.ready = true;
    expect(s.held).toBe(false);
    s.release();
    expect(s.take()).toBe(false);
  });
  it('aims while held and is used once on release', () => {
    const s = new SkillPress();
    s.ready = true;
    s.press();
    expect(s.held).toBe(true);
    s.release();
    expect(s.held).toBe(false);
    // The charge is as good as spent, so a second press must not aim again.
    s.press();
    expect(s.held).toBe(false);
    expect(s.take()).toBe(true);
    expect(s.take()).toBe(false);
  });
});

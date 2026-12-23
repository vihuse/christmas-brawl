import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyboardMouse } from './keyboardMouse';

const LEFT = 0;
const RIGHT = 2;

describe('the special on a computer', () => {
  let keys: KeyboardMouse;
  let surface: EventTarget;
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    surface = new EventTarget();
    keys = new KeyboardMouse(surface as HTMLElement);
    keys.skill.ready = true;
  });
  afterEach(() => void vi.unstubAllGlobals());

  const key = (type: 'keydown' | 'keyup', code: string) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code });
    Object.defineProperty(event, 'target', { value: { tagName: 'BODY' } });
    window.dispatchEvent(event);
  };
  const down = (button: number) => void surface.dispatchEvent(Object.assign(new Event('mousedown'), { button }));
  const up = (button: number) => void window.dispatchEvent(Object.assign(new Event('mouseup'), { button }));

  it('is cancelled by a right click while E is held', () => {
    key('keydown', 'KeyE');
    expect(keys.skill.heldBy).toBe('key');
    down(RIGHT);
    expect(keys.skill.held).toBe(false);
    up(RIGHT);
    key('keyup', 'KeyE');
    expect(keys.skill.take()).toBeNull();
    // The next one works again.
    key('keydown', 'KeyE');
    key('keyup', 'KeyE');
    expect(keys.skill.take()).not.toBeNull();
  });
  it('is cancelled by a left click while the right button is held, without an attack', () => {
    down(RIGHT);
    expect(keys.skill.heldBy).toBe('mouse');
    down(LEFT);
    expect(keys.skill.held).toBe(false);
    expect(keys.takeAttack()).toBe(false);
    up(RIGHT);
    // Still down, still no attack.
    expect(keys.takeAttack()).toBe(false);
    up(LEFT);
    expect(keys.skill.take()).toBeNull();
    down(LEFT);
    expect(keys.takeAttack()).toBe(true);
  });
  it('is cancelled by X, whatever holds it', () => {
    key('keydown', 'KeyE');
    key('keydown', 'KeyX');
    key('keyup', 'KeyE');
    down(RIGHT);
    key('keydown', 'KeyX');
    up(RIGHT);
    expect(keys.skill.take()).toBeNull();
  });
  it('leaves the left click an attack while E is held, or without a charge', () => {
    key('keydown', 'KeyE');
    down(LEFT);
    expect(keys.takeAttack()).toBe(true);
    expect(keys.skill.held).toBe(true);
    keys.reset();
    down(RIGHT);
    down(LEFT);
    expect(keys.takeAttack()).toBe(true);
  });
});

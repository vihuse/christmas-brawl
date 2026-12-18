import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onGameKey } from './gameKeys';
import { KeyboardMouse } from './keyboardMouse';

const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyR', 'Escape', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];

describe('game keys', () => {
  beforeEach(() => void vi.stubGlobal('window', new EventTarget()));
  afterEach(() => void vi.unstubAllGlobals());

  /** A key as the window gets it, after it bubbled up from `target`. */
  const press = (type: 'keydown' | 'keyup', code: string, target: object) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code });
    Object.defineProperty(event, 'target', { value: target });
    window.dispatchEvent(event);
    return event;
  };

  it('leaves every key to a text field', () => {
    const keys = new KeyboardMouse(new EventTarget() as HTMLElement);
    keys.skill.ready = true;
    const heard = vi.fn();
    onGameKey(heard);
    for (const field of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
      for (const code of GAME_KEYS) {
        // Prevented means that the letter is not typed.
        expect(press('keydown', code, field).defaultPrevented, code).toBe(false);
        expect(keys.move(), code).toEqual({ x: 0, z: 0 });
      }
    }
    expect(keys.skill.held).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });

  it('works everywhere else, and lets go of a key that was held when the typing began', () => {
    const keys = new KeyboardMouse(new EventTarget() as HTMLElement);
    const heard = vi.fn();
    onGameKey(heard);
    expect(press('keydown', 'KeyD', { tagName: 'BODY' }).defaultPrevented).toBe(true);
    expect(keys.move()).toEqual({ x: 1, z: 0 });
    expect(heard).toHaveBeenCalledTimes(1);
    press('keyup', 'KeyD', { tagName: 'INPUT' });
    expect(keys.move()).toEqual({ x: 0, z: 0 });
  });

  it('are heard nowhere else in the game', () => {
    const sources = import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const own = Object.entries(sources).filter(([file, text]) => !/test|debug/.test(file) && /(window|document)\.addEventListener\('key(down|press)'/.test(text));
    expect(own.map(([file]) => file)).toEqual(['./gameKeys.ts']);
  });
});

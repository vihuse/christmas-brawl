import type { Vec2 } from './collision';
import { clampLength } from './movement';

/** Physical key positions, so WASD also works on non-QWERTY layouts. */
const MOVE_KEYS: Record<string, Vec2> = {
  KeyW: { x: 0, z: -1 },
  ArrowUp: { x: 0, z: -1 },
  KeyS: { x: 0, z: 1 },
  ArrowDown: { x: 0, z: 1 },
  KeyA: { x: -1, z: 0 },
  ArrowLeft: { x: -1, z: 0 },
  KeyD: { x: 1, z: 0 },
  ArrowRight: { x: 1, z: 0 },
};

export class Input {
  private readonly held = new Set<string>();

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (!(e.code in MOVE_KEYS) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    // keyup never arrives if the window loses focus mid-press.
    window.addEventListener('blur', () => this.held.clear());
  }

  /** Movement direction on the ground plane, length 0 to 1. */
  move(): Vec2 {
    let x = 0;
    let z = 0;
    for (const code of this.held) {
      x += MOVE_KEYS[code].x;
      z += MOVE_KEYS[code].z;
    }
    return clampLength({ x, z });
  }
}

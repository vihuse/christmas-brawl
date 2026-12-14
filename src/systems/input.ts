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

/** Cursor from -1 to 1 on both axes, y up, as three.js raycasting expects. */
export interface Cursor {
  x: number;
  y: number;
}

export class Input {
  readonly cursor: Cursor = { x: 0, y: 0 };
  private readonly held = new Set<string>();
  private attackHeld = false;
  /** Remembers a click shorter than one frame. */
  private attackClicked = false;
  private restartPressed = false;

  constructor(surface: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyR' && !e.repeat) this.restartPressed = true;
      if (!(e.code in MOVE_KEYS)) return;
      e.preventDefault();
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('pointermove', (e) => this.moveCursor(e));
    surface.addEventListener('pointerdown', (e) => {
      this.moveCursor(e);
      if (e.button === 0) this.attackHeld = this.attackClicked = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.attackHeld = false;
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    // Release events never arrive if the window loses focus mid-press.
    window.addEventListener('blur', () => {
      this.held.clear();
      this.attackHeld = false;
    });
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

  /** True while the button is held, or once for a quick click. */
  takeAttack(): boolean {
    const wanted = this.attackHeld || this.attackClicked;
    this.attackClicked = false;
    return wanted;
  }

  takeRestart(): boolean {
    const wanted = this.restartPressed;
    this.restartPressed = false;
    return wanted;
  }

  private moveCursor(e: PointerEvent): void {
    this.cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.cursor.y = 1 - (e.clientY / window.innerHeight) * 2;
  }
}

import type { ScreenPoint } from '../render/camera';
import type { Vec2 } from '../sim/collision';
import { clampLength } from '../sim/movement';
import { onGameKey } from './gameKeys';
import { SkillPress } from './skillPress';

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

const now = () => performance.now() / 1000;

/** Raw keyboard and mouse state. Controls turns it into an Intent. */
export class KeyboardMouse {
  readonly cursor: ScreenPoint = { x: 0, y: 0 };
  /** E or the right button. X lets go without using it, and so does the other hand: a right click for E, a left click for the right button. */
  readonly skill = new SkillPress();
  private readonly held = new Set<string>();
  private attackHeld = false;
  /** Remembers a click shorter than one frame. */
  private attackClicked = false;

  constructor(surface: HTMLElement) {
    onGameKey((e) => {
      if (e.altKey) return;
      if (e.code === 'KeyE' && !e.repeat) this.skill.press('key', now());
      if (e.code === 'KeyX') this.skill.cancel();
      if (!(e.code in MOVE_KEYS)) return;
      e.preventDefault();
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (e.code === 'KeyE') this.skill.release('key', now());
    });
    window.addEventListener('pointermove', (e) => this.moveCursor(e));
    // Mouse events, because pointerdown fires only for the first button that goes down.
    surface.addEventListener('mousedown', (e) => {
      const { heldBy } = this.skill;
      if (e.button === 0) {
        // It only cancels, also while it stays down.
        if (heldBy === 'mouse') this.skill.cancel();
        else this.attackHeld = this.attackClicked = true;
      }
      if (e.button === 2) {
        if (heldBy === 'key') this.skill.cancel();
        else this.skill.press('mouse', now());
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.attackHeld = false;
      if (e.button === 2) this.skill.release('mouse', now());
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    // Release events never arrive if the window loses focus mid-press.
    window.addEventListener('blur', () => {
      this.held.clear();
      this.attackHeld = false;
      this.skill.cancel();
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

  /** Forgets clicks and releases from before a match started. */
  reset(): void {
    this.attackHeld = this.attackClicked = false;
    this.skill.reset();
  }

  private moveCursor(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    this.cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.cursor.y = 1 - (e.clientY / window.innerHeight) * 2;
  }
}

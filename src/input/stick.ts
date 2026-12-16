// Touch stick rules without any DOM, so they are unit-testable.

/** Drags shorter than this share of the radius do not count. */
export const DEAD_ZONE = 0.25;

export interface StickVector {
  /** Screen direction, y down, length 0 to 1. */
  x: number;
  y: number;
}

/** What letting go means: tap = auto-aim, aimed = fire where it points. */
export type Release = { kind: 'tap' } | { kind: 'aimed'; value: StickVector } | { kind: 'cancel' };

/** Thumbs miss: the skill stick also reacts this much outside its circle. */
const SKILL_REACH = 1.2;

/**
 * Which stick a touch takes hold of. Move has the left half, attack everything on the
 * right except the skill stick. Without a charge the skill stick is part of attack.
 * @param skill circle of the skill stick on the screen
 */
export function pickStick(
  x: number,
  y: number,
  screenWidth: number,
  skill: { x: number; y: number; r: number },
  skillReady: boolean,
): 'move' | 'attack' | 'skill' {
  if (x < screenWidth / 2) return 'move';
  return skillReady && Math.hypot(x - skill.x, y - skill.y) <= skill.r * SKILL_REACH ? 'skill' : 'attack';
}

export class Stick {
  /** The finger that holds it, or null. */
  pointer: number | null = null;
  value: StickVector = { x: 0, y: 0 };
  origin = { x: 0, y: 0 };
  private dragged = false;

  /** @param floating the origin follows a thumb that slides past the edge */
  constructor(private readonly floating = false) {}

  get active(): boolean {
    return this.pointer !== null;
  }
  /** Pointing somewhere, as opposed to resting in the centre. */
  get aiming(): boolean {
    return Math.hypot(this.value.x, this.value.y) >= DEAD_ZONE;
  }

  down(pointer: number, x: number, y: number): void {
    this.pointer = pointer;
    this.origin = { x, y };
    this.value = { x: 0, y: 0 };
    this.dragged = false;
  }

  move(x: number, y: number, radius: number): void {
    const dx = (x - this.origin.x) / radius;
    const dy = (y - this.origin.y) / radius;
    const len = Math.hypot(dx, dy);
    const k = len > 1 ? 1 / len : 1;
    this.value = { x: dx * k, y: dy * k };
    if (this.floating && len > 1) {
      this.origin = { x: x - this.value.x * radius, y: y - this.value.y * radius };
    }
    if (this.aiming) this.dragged = true;
  }

  up(): Release {
    const release: Release = !this.dragged
      ? { kind: 'tap' }
      : this.aiming
        ? { kind: 'aimed', value: this.value }
        : { kind: 'cancel' };
    this.reset();
    return release;
  }

  reset(): void {
    this.pointer = null;
    this.value = { x: 0, y: 0 };
    this.dragged = false;
  }
}

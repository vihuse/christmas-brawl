// Touch stick rules without any DOM, so they are unit-testable.

/** In shares of the radius. Letting go up to here cancels after a drag; without one it is a tap. */
export const DEAD_ZONE = 0.25;
/** With `middleAims`: from the dead zone up to here it aims exactly at the unit itself. The distance grows from here to the edge. */
export const ON_SELF = 0.4;

export interface StickVector {
  /** Screen direction, y down, length 0 to 1. */
  x: number;
  y: number;
}

/** A circle on the screen, in pixels. */
export interface Spot {
  x: number;
  y: number;
  r: number;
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
  skill: Spot,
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
  /** Around the dead zone it aims at the unit itself: the length of `aim` is 0 up to `ON_SELF`, then grows to 1 at the edge. */
  middleAims = false;
  private dragged = false;

  /** @param floating the origin follows a thumb that slides past the edge */
  constructor(private readonly floating = false) {}

  get active(): boolean {
    return this.pointer !== null;
  }
  /** Letting go now would fire where it points. */
  get aiming(): boolean {
    return this.length > DEAD_ZONE;
  }
  /** Letting go now would do nothing: back in the middle after a drag. */
  get cancels(): boolean {
    return this.dragged && !this.aiming;
  }
  /** Where it aims. The same as `value`, but for `middleAims`. */
  get aim(): StickVector {
    if (!this.middleAims) return this.value;
    const { length } = this;
    const k = length > ON_SELF ? (length - ON_SELF) / (1 - ON_SELF) / length : 0;
    return { x: this.value.x * k, y: this.value.y * k };
  }
  private get length(): number {
    return Math.hypot(this.value.x, this.value.y);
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
        ? { kind: 'aimed', value: this.aim }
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

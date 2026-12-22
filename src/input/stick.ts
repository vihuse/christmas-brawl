// Touch stick rules without any DOM, so they are unit-testable.

/** Drags shorter than this share of the radius do not count. */
export const DEAD_ZONE = 0.25;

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

/** Thumbs miss: the skill stick and the X also react this much outside their circles. */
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
  return skillReady && touches(x, y, skill) ? 'skill' : 'attack';
}

const touches = (x: number, y: number, { x: cx, y: cy, r }: Spot) => Math.hypot(x - cx, y - cy) <= r * SKILL_REACH;

export class Stick {
  /** The finger that holds it, or null. */
  pointer: number | null = null;
  value: StickVector = { x: 0, y: 0 };
  origin = { x: 0, y: 0 };
  /**
   * What letting go in the middle after a drag does: false cancels. True aims there, with a length that grows from 0 at the
   * edge of the dead zone to 1; then only the X cancels.
   */
  middleAims = false;
  /** The thumb is on the X. */
  onCancel = false;
  private dragged = false;

  /** @param floating the origin follows a thumb that slides past the edge */
  constructor(private readonly floating = false) {}

  get active(): boolean {
    return this.pointer !== null;
  }
  /** Letting go now would fire where it points. */
  get aiming(): boolean {
    return this.middleAims ? this.dragged && !this.onCancel : this.length >= DEAD_ZONE;
  }
  /** The X is there: the middle does not cancel, and this is no tap any more. */
  get canCancel(): boolean {
    return this.middleAims && this.dragged;
  }
  /** Where it aims. The same as `value`, but for `middleAims`. */
  get aim(): StickVector {
    if (!this.middleAims) return this.value;
    const { length } = this;
    const k = length > DEAD_ZONE ? (length - DEAD_ZONE) / (1 - DEAD_ZONE) / length : 0;
    return { x: this.value.x * k, y: this.value.y * k };
  }
  private get length(): number {
    return Math.hypot(this.value.x, this.value.y);
  }

  down(pointer: number, x: number, y: number): void {
    this.pointer = pointer;
    this.origin = { x, y };
    this.value = { x: 0, y: 0 };
    this.dragged = this.onCancel = false;
  }

  /** @param cancel where the X is, for `middleAims` */
  move(x: number, y: number, radius: number, cancel?: Spot): void {
    const dx = (x - this.origin.x) / radius;
    const dy = (y - this.origin.y) / radius;
    const len = Math.hypot(dx, dy);
    const k = len > 1 ? 1 / len : 1;
    this.value = { x: dx * k, y: dy * k };
    if (this.floating && len > 1) {
      this.origin = { x: x - this.value.x * radius, y: y - this.value.y * radius };
    }
    if (this.length >= DEAD_ZONE) this.dragged = true;
    this.onCancel = this.canCancel && cancel !== undefined && touches(x, y, cancel);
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
    this.dragged = this.onCancel = false;
  }
}

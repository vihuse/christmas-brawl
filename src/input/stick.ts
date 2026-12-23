// Touch stick rules without any DOM, so they are unit-testable.

/** All in pixels from the middle of the drawn circle. After a drag, letting go up to here cancels. */
export const CANCEL_ZONE = 20;
/** With `middleAims`: from the cancel zone up to here it aims exactly at the unit itself, and the distance grows from here to `SPOT_REACH`. */
export const ON_SELF = 30;
/** That is further out than the circle, because it is too small to aim precisely in it. */
export const SPOT_REACH = 66;
/** A thumb that lands anywhere aims only once it has moved this far: a tap may roll. */
export const ROLL = 14;
/** Seconds. A press without a drag is a tap up to here, and nothing if it takes longer. */
export const TAP_TIME = 0.4;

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
  /** Where the thumb is, from the middle: length 1 is `reach` pixels away. */
  value: StickVector = { x: 0, y: 0 };
  /** The middle, on the screen. */
  origin = { x: 0, y: 0 };
  /** How far the knob goes, in pixels. */
  reach = 1;
  /** Around the cancel zone it aims at the unit itself: the length of `aim` is 0 up to `ON_SELF`, then grows to 1 at `SPOT_REACH`. */
  middleAims = false;
  private landed = { x: 0, y: 0 };
  private since = 0;
  /** The thumb is not where it landed any more, and not only rolled. */
  private moved = false;
  /** It has aimed since the thumb landed. */
  private dragged = false;

  /** @param floating the middle is where the thumb lands, and follows one that slides past the edge */
  constructor(private readonly floating = false) {}

  get active(): boolean {
    return this.pointer !== null;
  }
  /** Letting go now would fire where it points. */
  get aiming(): boolean {
    return this.moved && this.distance > CANCEL_ZONE;
  }
  /** Letting go now would do nothing: back in the middle after a drag, or held too long for a tap. @param now seconds */
  cancels(now: number): boolean {
    return this.active && !this.aiming && (this.dragged || now - this.since > TAP_TIME);
  }
  /** Where it aims. The same as `value`, but for `middleAims`. */
  get aim(): StickVector {
    if (!this.middleAims) return this.value;
    const { distance } = this;
    const k = distance > ON_SELF ? ((distance - ON_SELF) / (SPOT_REACH - ON_SELF)) * (this.reach / distance) : 0;
    return { x: this.value.x * k, y: this.value.y * k };
  }
  /** Of the thumb from the middle in pixels, `reach` at most. */
  private get distance(): number {
    return Math.hypot(this.value.x, this.value.y) * this.reach;
  }

  /** @param circle the drawn one. @param now seconds */
  down(pointer: number, x: number, y: number, circle: Spot, now: number): void {
    this.reset();
    this.pointer = pointer;
    this.since = now;
    this.landed = { x, y };
    this.origin = this.floating ? { x, y } : { x: circle.x, y: circle.y };
    this.reach = this.middleAims ? SPOT_REACH : circle.r;
    this.point(x, y);
  }

  move(x: number, y: number): void {
    this.point(x, y);
    if (Math.hypot(x - this.landed.x, y - this.landed.y) > ROLL) this.moved = true;
    if (this.aiming) this.dragged = true;
  }

  /** @param now seconds */
  up(now: number): Release {
    const release: Release = this.aiming ? { kind: 'aimed', value: this.aim } : { kind: this.cancels(now) ? 'cancel' : 'tap' };
    this.reset();
    return release;
  }

  reset(): void {
    this.pointer = null;
    this.value = { x: 0, y: 0 };
    this.moved = this.dragged = false;
  }

  private point(x: number, y: number): void {
    const { origin, reach } = this;
    const dx = (x - origin.x) / reach;
    const dy = (y - origin.y) / reach;
    const len = Math.hypot(dx, dy);
    const k = len > 1 ? 1 / len : 1;
    this.value = { x: dx * k, y: dy * k };
    if (this.floating && len > 1) this.origin = { x: x - this.value.x * reach, y: y - this.value.y * reach };
  }
}

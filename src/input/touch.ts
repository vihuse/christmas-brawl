import { Stick, type Release, type StickVector } from './stick';
import './touch.css';

export type Slot = 'attack' | 'skill';

/** Full running speed is reached at this share of the stick's radius. */
const FULL_SPEED_AT = 0.6;
const MOVE_DEAD_ZONE = 0.12;
/** Thumbs miss: the skill stick also reacts this much outside its circle. */
const SKILL_REACH = 1.2;

interface View {
  stick: Stick;
  base: HTMLElement;
  knob: HTMLElement;
}

/**
 * The three on-screen sticks. Move floats to wherever the left thumb lands.
 * Attack takes any touch on the right half that is not on the skill stick.
 */
export class TouchControls {
  private readonly root = document.createElement('div');
  private readonly move: View;
  private readonly slots: Record<Slot, View>;
  private readonly cooldownText: HTMLElement;
  private readonly releases: Partial<Record<Slot, Release>> = {};

  /** @param acceptMouse lets a mouse drag the sticks, to try them on a computer */
  constructor(overlay: HTMLElement, private readonly acceptMouse: boolean) {
    this.root.className = 'touch-controls';
    overlay.append(this.root);
    this.move = this.createView('move', new Stick(true));
    this.slots = { attack: this.createView('attack', new Stick()), skill: this.createView('skill', new Stick()) };
    this.cooldownText = document.createElement('span');
    this.slots.skill.base.append(this.cooldownText);

    window.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e, false));
    window.addEventListener('pointercancel', (e) => this.onUp(e, true));
    window.addEventListener('blur', () => this.views.forEach((v) => this.letGo(v)));
  }

  /** Hidden and dead outside a match. */
  set enabled(on: boolean) {
    this.root.hidden = !on;
    this.views.forEach((v) => this.letGo(v));
    delete this.releases.attack;
    delete this.releases.skill;
  }

  /** Screen direction to run in, y down, length 0 to 1. */
  get moveVector(): StickVector {
    const { x, y } = this.move.stick.value;
    const len = Math.hypot(x, y);
    if (len < MOVE_DEAD_ZONE) return { x: 0, y: 0 };
    const speed = Math.min(1, len / FULL_SPEED_AT);
    return { x: (x / len) * speed, y: (y / len) * speed };
  }

  /** The stick being dragged to aim, if any. */
  get aiming(): { slot: Slot; value: StickVector } | null {
    for (const slot of ['skill', 'attack'] as const) {
      const { stick } = this.slots[slot];
      if (stick.active && stick.aiming) return { slot, value: stick.value };
    }
    return null;
  }

  /** The oldest unhandled tap or aimed release of a stick. */
  take(slot: Slot): Release | undefined {
    const release = this.releases[slot];
    delete this.releases[slot];
    return release;
  }

  showCooldown(left: number, total: number): void {
    const { base } = this.slots.skill;
    base.style.setProperty('--cooldown', `${((left / total) * 360).toFixed(0)}deg`);
    base.classList.toggle('cooling', left > 0);
    const text = left > 0 ? String(Math.ceil(left)) : '';
    if (this.cooldownText.textContent !== text) this.cooldownText.textContent = text;
  }

  private get views(): View[] {
    return [this.move, this.slots.attack, this.slots.skill];
  }

  private createView(name: string, stick: Stick): View {
    const base = document.createElement('div');
    base.className = `stick ${name}`;
    const knob = document.createElement('div');
    knob.className = 'knob';
    base.append(knob);
    this.root.append(base);
    return { stick, base, knob };
  }

  private onDown(e: PointerEvent): void {
    if (this.root.hidden || (e.pointerType === 'mouse' && !this.acceptMouse)) return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    const view = this.pick(e.clientX, e.clientY);
    if (view.stick.active) return;
    view.stick.down(e.pointerId, e.clientX, e.clientY);
    this.draw(view);
  }

  private pick(x: number, y: number): View {
    if (x < window.innerWidth / 2) return this.move;
    const r = this.slots.skill.base.getBoundingClientRect();
    const distance = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    return distance <= (r.width / 2) * SKILL_REACH ? this.slots.skill : this.slots.attack;
  }

  private onMove(e: PointerEvent): void {
    const view = this.views.find((v) => v.stick.pointer === e.pointerId);
    if (!view) return;
    view.stick.move(e.clientX, e.clientY, view.base.offsetWidth / 2);
    this.draw(view);
  }

  private onUp(e: PointerEvent, cancelled: boolean): void {
    const view = this.views.find((v) => v.stick.pointer === e.pointerId);
    if (!view) return;
    const release = view.stick.up();
    this.draw(view);
    if (cancelled || release.kind === 'cancel') return;
    if (view === this.slots.attack) this.releases.attack = release;
    if (view === this.slots.skill) this.releases.skill = release;
  }

  private letGo(view: View): void {
    view.stick.reset();
    this.draw(view);
  }

  private draw({ stick, base, knob }: View): void {
    const radius = base.offsetWidth / 2;
    base.classList.toggle('active', stick.active);
    knob.style.transform = `translate(${stick.value.x * radius}px, ${stick.value.y * radius}px)`;
    if (base !== this.move.base) return;
    // Without inline values the stylesheet puts the idle stick in its corner.
    base.style.left = stick.active ? `${stick.origin.x - radius}px` : '';
    base.style.top = stick.active ? `${stick.origin.y - radius}px` : '';
    base.style.bottom = stick.active ? 'auto' : '';
  }
}

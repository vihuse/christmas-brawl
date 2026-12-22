import type { Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import './trapNote.css';

/** Seconds that it stays. */
const STAYS = 2.2;

/** Whom a trap caught, in words. A skeleton has no name of its own, and several are one word. */
export function victims(caught: readonly number[], names: readonly string[]): string {
  return [...new Set(caught.map((id) => names[id] ?? 'Skeleton'))].join(', ');
}

/** "Trap hit!" with the names, near the top, when a trap of this player goes off. Also when it is off the screen. */
export class TrapNote {
  private readonly el = document.createElement('div');
  private readonly names = document.createElement('b');
  private left = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'trap-note';
    this.el.hidden = true;
    this.el.append('Trap hit! ', this.names);
    parent.append(this.el);
  }

  /** @param events of this frame, null outside a match. @param names by unit id, of players only */
  update(events: readonly SimEvent[] | null, me: Unit, names: readonly string[], dt: number): void {
    if (!events) this.left = 0;
    else {
      this.left -= dt;
      for (const e of events) {
        if (e.type !== 'trapBlast' || e.unit !== me.id || !e.caught.length) continue;
        this.names.textContent = victims(e.caught, names);
        this.left = STAYS;
        // Plays the animation again.
        this.el.hidden = true;
        void this.el.offsetWidth;
      }
    }
    const hidden = this.left <= 0;
    if (hidden !== this.el.hidden) this.el.hidden = hidden;
  }
}

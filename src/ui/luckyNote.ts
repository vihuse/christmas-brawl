import { LUCKY, type LuckyKind } from '../data/arena';
import type { SimEvent } from '../sim/world';
import './luckyNote.css';

/** What everybody reads, without the name. */
export const luckyText = (kind: LuckyKind, inTeams: boolean): string => LUCKY.texts[kind][inTeams ? 1 : 0];

/** "Pickle: everybody else is slow!", near the top, when someone breaks the lucky box. */
export class LuckyNote {
  private readonly el = document.createElement('div');
  private readonly name = document.createElement('b');
  private readonly text = document.createElement('span');
  private left = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'lucky-note';
    this.el.hidden = true;
    this.el.append(this.name, ' ', this.text);
    parent.append(this.el);
  }

  /** @param events of this frame, null where no match is shown. @param names by unit id */
  update(events: readonly SimEvent[] | null, names: readonly string[], inTeams: boolean, dt: number): void {
    if (!events) this.left = 0;
    else {
      this.left -= dt;
      for (const e of events) {
        if (e.type !== 'lucky') continue;
        this.name.textContent = `${names[e.by]}:`;
        this.text.textContent = luckyText(e.kind, inTeams);
        this.left = LUCKY.textTime;
        // Plays the animation again.
        this.el.hidden = true;
        void this.el.offsetWidth;
      }
    }
    const hidden = this.left <= 0;
    if (hidden !== this.el.hidden) this.el.hidden = hidden;
  }
}

import type { Holder } from '../input/skillPress';
import './cancelNote.css';

const HOW: Record<Holder, string> = {
  key: '<b>Right click</b> or <b>X</b> cancels',
  mouse: '<b>Left click</b> or <b>X</b> cancels',
};

/** The line that says how to cancel a special while it is aimed. Only on a computer. */
export class CancelNote {
  private readonly el = document.createElement('div');
  private shown: Holder | null = null;

  constructor(parent: HTMLElement) {
    this.el.className = 'cancel-note';
    this.el.hidden = true;
    parent.append(this.el);
  }

  /** @param heldBy what holds the special, null while it is not aimed */
  update(heldBy: Holder | null): void {
    if (heldBy === this.shown) return;
    this.shown = heldBy;
    this.el.hidden = !heldBy;
    if (heldBy) this.el.innerHTML = HOW[heldBy];
  }
}

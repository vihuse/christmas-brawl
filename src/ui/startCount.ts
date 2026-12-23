import { START } from '../data/rules';
import './startCount.css';

/** What stands in the middle: the seconds until the fight, then for a moment the words. Empty after that. @param since seconds since it began */
export function startText(startsIn: number, since: number): string {
  if (startsIn > 0) return String(Math.ceil(startsIn - 1e-6));
  return since < START.textTime ? START.text : '';
}

/** The big count at the start of a match. Who comes back later does not see it. */
export class StartCount {
  private readonly el = document.createElement('div');
  private readonly text = document.createElement('span');
  private shown = '';
  private since = Infinity;

  constructor(parent: HTMLElement) {
    this.el.className = 'start-count';
    this.el.hidden = true;
    this.el.append(this.text);
    parent.append(this.el);
  }

  /** @param startsIn seconds until the fight, null where no match is shown */
  update(startsIn: number | null, dt: number): void {
    if (startsIn === null) this.since = Infinity;
    else this.since = startsIn > 0 ? 0 : this.since + dt;
    const text = startsIn === null ? '' : startText(startsIn, this.since);
    if (text === this.shown) return;
    this.shown = text;
    this.el.hidden = !text;
    this.text.textContent = text;
    this.el.classList.toggle('words', !startsIn);
    // Plays the animation again.
    this.el.style.animation = 'none';
    void this.el.offsetWidth;
    this.el.style.animation = '';
  }
}

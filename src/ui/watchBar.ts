import './watchBar.css';

export interface WatchActions {
  /** A tap anywhere. */
  next(): void;
  /** Back to the table. */
  table(): void;
}

/** The screen of a player who is out and watches: their place at the top, whom they watch, and the way back to the table. */
export class WatchBar {
  private readonly el = document.createElement('div');
  private readonly place: HTMLElement;
  private readonly who: HTMLElement;
  private shown = '';

  constructor(parent: HTMLElement, { next, table }: WatchActions) {
    this.el.className = 'watch';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="bar"><b></b><span></span><button>Table</button></div><p>Tap for the next player</p>';
    this.place = this.el.querySelector('b')!;
    this.who = this.el.querySelector('span')!;
    this.el.addEventListener('click', next);
    this.el.querySelector('button')!.addEventListener('click', (e) => {
      e.stopPropagation();
      table();
    });
    parent.append(this.el);
  }

  /** @param place such as "5th place", null to hide it. @param name whom the camera follows, if someone */
  update(place: string | null, name = '', isHidden = false): void {
    const who = !name ? '' : isHidden ? `${name} is hidden` : `Watching ${name}`;
    const next = place === null ? '' : `${place} ${who}`;
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = place === null;
    this.place.textContent = place;
    this.who.textContent = who;
  }
}

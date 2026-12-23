import './watchBar.css';

export interface WatchActions {
  /** A tap anywhere. */
  next(): void;
  /** To the table. */
  table(): void;
  /** Out of the match. */
  leave(): void;
}

/** The screen of a player who is out and watches: first their place, big, then small at the top with the ways to the table and out. */
export class WatchBar {
  private readonly el = document.createElement('div');
  private readonly bar = document.createElement('div');
  private readonly place: HTMLElement;
  private readonly big = document.createElement('h1');
  private shown = '';

  constructor(parent: HTMLElement, topMiddle: HTMLElement, { next, table, leave }: WatchActions) {
    this.el.className = 'watch';
    this.bar.className = 'watch-bar';
    this.el.hidden = this.bar.hidden = true;
    this.bar.innerHTML = '<b></b><button>Results</button><button>Leave</button>';
    this.el.innerHTML = '<p>Tap for the next player</p>';
    this.big.className = 'big-place';
    this.big.hidden = true;
    this.place = this.bar.querySelector('b')!;
    this.el.addEventListener('click', next);
    const [results, out] = this.bar.querySelectorAll('button');
    results.addEventListener('click', table);
    out.addEventListener('click', leave);
    parent.append(this.el);
    topMiddle.append(this.big, this.bar);
  }

  /** @param place such as "5th place", null to hide it. @param isNew shows only the place, big */
  update(place: string | null, isNew = false): void {
    const next = place === null ? '' : `${place} ${isNew}`;
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = place === null;
    this.bar.hidden = place === null || isNew;
    this.big.hidden = place === null || !isNew;
    this.el.classList.toggle('new', isNew);
    this.place.textContent = this.big.textContent = place;
  }
}

import './watchBar.css';

export interface WatchActions {
  /** A tap anywhere. */
  next(): void;
  /** To the table. */
  table(): void;
}

/** The screen of a player who is out and watches: first their place, big, then small at the top with whom they watch and the way to the table. */
export class WatchBar {
  private readonly el = document.createElement('div');
  private readonly place: HTMLElement;
  private readonly who: HTMLElement;
  private readonly big: HTMLElement;
  private shown = '';

  constructor(parent: HTMLElement, { next, table }: WatchActions) {
    this.el.className = 'watch';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="bar"><b></b><span></span><button>Results</button></div><p>Tap for the next player</p><h1></h1>';
    this.place = this.el.querySelector('b')!;
    this.who = this.el.querySelector('span')!;
    this.big = this.el.querySelector('h1')!;
    this.el.addEventListener('click', next);
    this.el.querySelector('button')!.addEventListener('click', (e) => {
      e.stopPropagation();
      table();
    });
    parent.append(this.el);
  }

  /** @param place such as "5th place", null to hide it. @param name whom the camera follows, if someone. @param isNew shows only the place, big */
  update(place: string | null, name = '', isHidden = false, isNew = false): void {
    const who = !name ? '' : isHidden ? `${name} is hidden` : `Watching ${name}`;
    const next = place === null ? '' : `${place} ${who} ${isNew}`;
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = place === null;
    this.el.classList.toggle('new', isNew);
    this.place.textContent = this.big.textContent = place;
    this.who.textContent = who;
  }
}

import './respawnCount.css';

/** The line at the top while the player is dead: seconds until they are back, or until the last skeletons of their team fall. */
export class RespawnCount {
  private readonly el = document.createElement('div');
  private readonly number = document.createElement('b');
  private readonly text = document.createTextNode('');
  private shown = '';

  constructor(parent: HTMLElement) {
    this.el.className = 'respawn-count';
    this.el.hidden = true;
    this.el.append(this.text, this.number);
    parent.append(this.el);
  }

  /**
   * @param left seconds, or null while there is nothing to wait for
   * @param last nobody comes back after it, so it has another colour
   */
  update(text: string, left: number | null, last = false): void {
    const number = left === null ? '' : String(Math.max(1, Math.ceil(left)));
    const next = number && text + number;
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = !next;
    this.el.classList.toggle('last', last);
    this.text.data = `${text} `;
    this.number.textContent = number;
  }
}

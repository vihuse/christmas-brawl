import './respawnCount.css';

/** The line at the top while the player is dead: seconds until they are back. */
export class RespawnCount {
  private readonly el = document.createElement('div');
  private readonly number = document.createElement('b');
  private shown: number | null = null;

  constructor(parent: HTMLElement) {
    this.el.className = 'respawn-count';
    this.el.hidden = true;
    this.el.append('Respawn in ', this.number);
    parent.append(this.el);
  }

  /** @param left seconds, or null while there is nothing to wait for */
  update(left: number | null): void {
    const next = left === null ? null : Math.max(1, Math.ceil(left));
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = next === null;
    this.number.textContent = String(next ?? '');
  }
}

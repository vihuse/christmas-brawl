import './respawnCount.css';

/** The big number while the player is dead: seconds until they are back. */
export class RespawnCount {
  private readonly el = document.createElement('div');
  private readonly number = document.createElement('b');
  private shown: number | null = null;

  constructor(parent: HTMLElement) {
    this.el.className = 'respawn-count';
    this.el.hidden = true;
    const hint = document.createElement('small');
    hint.textContent = 'if a team mate stays alive';
    this.el.append('Back in', this.number, hint);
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

import { storage } from './storage';
import './settings.css';

/** Only shown on a computer. */
const KEYS = [['Move', 'WASD or arrows'], ['Aim', 'Mouse'], ['Attack', 'Left click'], ['Special', 'E or right click'], ['Cancel', 'X'], ['Restart', 'R'], ['Leave', 'Esc']];

export interface SettingsActions {
  quit: () => void;
  restart: () => void;
  fullscreen: () => void;
  debug: (on: boolean) => void;
}

/**
 * The button in the corner and its small menu. It is there on every screen, but only a match has Quit and Restart, and
 * Restart only against bots.
 */
export class Settings {
  private readonly menu: HTMLElement;
  private debug = storage.get('debug') === 'on';

  constructor(overlay: HTMLElement, private readonly actions: SettingsActions) {
    const el = document.createElement('div');
    el.className = 'settings';
    el.innerHTML = `
      <button class="gear" aria-label="Settings">
        <svg viewBox="0 0 24 24"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.4 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.9h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>
      </button>
      <div class="menu" hidden>
        <div class="box">
          <button class="continue">Continue</button>
          <button class="restart">Restart</button>
          <button class="fullscreen"></button>
          <button class="debug"></button>
          <button class="quit">Quit match</button>
          <section class="keys"><h2>Controls</h2><dl>${KEYS.map(([what, key]) => `<dt>${what}</dt><dd>${key}</dd>`).join('')}</dl></section>
        </div>
      </div>`;
    overlay.append(el);
    this.menu = el.querySelector('.menu')!;
    const on = (name: string, act: () => void) => {
      const button = el.querySelector<HTMLElement>(`.${name}`)!;
      button.addEventListener('click', () => {
        act();
        // Or the next Space or Enter would press it again during play.
        button.blur();
      });
      return button;
    };
    const leaveWith = (act: () => void) => () => {
      this.close();
      act();
    };
    on('gear', () => (this.open ? this.close() : this.show()));
    on('continue', () => this.close());
    on('restart', leaveWith(actions.restart));
    on('quit', leaveWith(actions.quit));
    const full = on('fullscreen', leaveWith(actions.fullscreen));
    // iPhones have none for web pages.
    if (!document.fullscreenEnabled) full.remove();
    on('debug', () => {
      this.debug = !this.debug;
      storage.set('debug', this.debug ? 'on' : 'off');
      this.write();
    });
    // A tap beside the menu closes it.
    this.menu.addEventListener('click', (e) => {
      if (e.target === this.menu) this.close();
    });
    this.write();
  }

  get open(): boolean {
    return !this.menu.hidden;
  }

  close(): void {
    this.menu.hidden = true;
  }

  private show(): void {
    this.write();
    this.menu.hidden = false;
  }

  private write(): void {
    const set = (name: string, text: string) => {
      const button = this.menu.querySelector(`.${name}`);
      if (button) button.textContent = text;
    };
    set('debug', `Debug numbers: ${this.debug ? 'on' : 'off'}`);
    set('fullscreen', document.fullscreenElement ? 'Leave fullscreen' : 'Fullscreen');
    // The numbers of the result screen look at it.
    document.body.classList.toggle('debug', this.debug);
    this.actions.debug(this.debug);
  }
}

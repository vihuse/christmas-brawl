import { storage } from './storage';
import './settings.css';

/** Only shown on a computer. */
const KEYS = [['Move', 'WASD or arrows'], ['Aim', 'Mouse'], ['Attack', 'Left click'], ['Special', 'E or right click'], ['Cancel', 'X'], ['Restart', 'R'], ['Menu', 'Esc']];

export interface SettingsActions {
  /** From a match to the room. */
  leave: () => void;
  /** Out of the room too. */
  mainMenu: () => void;
  /** The table, for who is out and watches. */
  results: () => void;
  /** What to ask before leaving, or null if there is nothing to lose. */
  question: () => string | null;
  restart: () => void;
  fullscreen: () => void;
  debug: (on: boolean) => void;
}

/**
 * The button in the corner and its small menu. It is there on every screen, but only a match has the ways out of it, and
 * Restart only against bots. Leaving asks once while the own team still fights.
 */
export class Settings {
  private readonly menu: HTMLElement;
  private readonly box: HTMLElement;
  private readonly ask: HTMLElement;
  /** What a yes to the question does. */
  private onYes = () => {};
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
          <button class="results">Results</button>
          <button class="leave">Leave to room</button>
          <button class="main">Main menu</button>
          <button class="fullscreen"></button>
          <button class="debug"></button>
          <section class="keys"><h2>Controls</h2><dl>${KEYS.map(([what, key]) => `<dt>${what}</dt><dd>${key}</dd>`).join('')}</dl></section>
        </div>
        <div class="box ask" hidden>
          <p></p>
          <button class="stay">Stay</button>
          <button class="yes">Leave</button>
        </div>
      </div>`;
    overlay.append(el);
    this.menu = el.querySelector('.menu')!;
    this.box = el.querySelector('.box')!;
    this.ask = el.querySelector('.ask')!;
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
    const askFirst = (act: () => void) => () => {
      const question = actions.question();
      if (question === null) return leaveWith(act)();
      this.onYes = act;
      this.ask.querySelector('p')!.textContent = question;
      this.box.hidden = true;
      this.ask.hidden = false;
    };
    on('gear', () => this.toggle());
    on('continue', () => this.close());
    on('restart', leaveWith(actions.restart));
    on('results', leaveWith(actions.results));
    on('leave', askFirst(actions.leave));
    on('main', askFirst(actions.mainMenu));
    on('stay', () => this.close());
    on('yes', leaveWith(() => this.onYes()));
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

  toggle(): void {
    if (this.open) return this.close();
    this.write();
    this.box.hidden = false;
    this.ask.hidden = true;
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

import './mobileShell.css';

/**
 * Phone extras around the game: buttons in the corner, a prompt to turn the phone
 * and one to go fullscreen, because browser bars take a third of the screen. All of it is hidden unless the body has the 'touch' class. Leave and
 * restart also need 'playing'.
 */
export class MobileShell {
  private readonly portrait = matchMedia('(orientation: portrait)');
  /** Opened from the home screen, so there are no browser bars. */
  private readonly installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
  private readonly prompt: HTMLElement;
  /** The player answered the prompt. Asked again after a swipe ends fullscreen by accident. */
  private answered = false;
  private leaving = false;

  constructor(overlay: HTMLElement, onLeave: () => void, onRestart: () => void) {
    const el = document.createElement('div');
    el.className = 'mobile-shell';
    el.innerHTML = `
      <div class="corner">
        <button class="leave" aria-label="Back to the menu">✕</button>
        <button class="restart" aria-label="Restart">↻</button>
        <button class="fullscreen" aria-label="Fullscreen">⛶</button>
      </div>
      <div class="rotate">
        <div class="phone"></div>
        <p>Turn your phone sideways to play</p>
        <button class="fullscreen">Play fullscreen</button>
      </div>
      <div class="go-full" hidden>
        <button class="yes"><i>⛶</i><b>Tap to play fullscreen</b></button>
        <p></p>
        <button class="no">Not now</button>
      </div>`;
    overlay.append(el);
    this.prompt = el.querySelector('.go-full')!;
    el.querySelector('.leave')!.addEventListener('click', onLeave);
    el.querySelector('.restart')!.addEventListener('click', onRestart);

    // iPhones may not allow fullscreen for web pages; there, "Add to Home Screen" does the same.
    const supported = document.fullscreenEnabled;
    for (const button of el.querySelectorAll<HTMLElement>('.fullscreen')) {
      button.addEventListener('click', () => {
        // Leaving it with the button is a choice, so do not ask again.
        this.leaving = document.fullscreenElement !== null;
        void toggleFullscreen();
      });
      if (!supported) button.remove();
    }
    const yes = this.prompt.querySelector<HTMLElement>('.yes')!;
    const no = this.prompt.querySelector<HTMLElement>('.no')!;
    yes.addEventListener('click', () => {
      // Closes at once: some browsers never answer the request.
      this.answer();
      void toggleFullscreen();
    });
    no.addEventListener('click', () => this.answer());
    if (!supported) {
      yes.remove();
      no.textContent = 'Play here';
      this.prompt.querySelector('p')!.innerHTML = 'For fullscreen, tap <b>Share</b>, then <b>Add to Home Screen</b>.';
    }
    for (const media of [this.portrait, this.installed]) media.addEventListener('change', () => this.update());
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) this.answered = this.leaving;
      this.leaving = false;
      this.update();
    });
    // The first touch of a device that looked like a computer.
    window.addEventListener('pointerdown', () => this.update());
    this.update();
    preventGestures();
  }

  /** A prompt covers the game, so the match should wait. */
  get blocking(): boolean {
    return !this.prompt.hidden || (this.portrait.matches && document.body.classList.contains('touch'));
  }

  private answer(): void {
    this.answered = true;
    this.update();
  }

  /** Opened from the home screen. Safari on iOS also says so in its own way. */
  private get isInstalled(): boolean {
    return this.installed.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  }

  /** Asks for fullscreen on a phone held sideways, until it is on or the player says no. */
  private update(): void {
    const phone = document.body.classList.contains('touch') && !this.portrait.matches;
    this.prompt.hidden = !phone || this.answered || this.isInstalled || document.fullscreenElement !== null;
  }
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Turns the screen by itself on Android. Not in the TypeScript types, and not everywhere.
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await orientation.lock?.('landscape');
  } catch {
    // Refused or unsupported: the game still works in the normal page.
  }
}

/** CSS touch-action covers most browsers; iOS Safari also needs these to stop zoom and scroll. */
function preventGestures(): void {
  const stop = (e: Event) => {
    // Long lists, such as the last matches, do scroll.
    if (e.type === 'touchmove' && (e.target as Element | null)?.closest?.('.scroll')) return;
    e.preventDefault();
  };
  for (const type of ['gesturestart', 'touchmove', 'dblclick']) {
    document.addEventListener(type, stop, { passive: false });
  }
  document.addEventListener('contextmenu', stop);
}

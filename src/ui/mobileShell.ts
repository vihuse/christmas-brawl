import './mobileShell.css';

/**
 * Phone extras around the game: buttons in the corner and a prompt to turn the
 * phone. All of it is hidden unless the body has the 'touch' class. Leave and
 * restart also need 'playing'.
 */
export class MobileShell {
  private readonly portrait = matchMedia('(orientation: portrait)');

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
      </div>`;
    overlay.append(el);
    el.querySelector('.leave')!.addEventListener('click', onLeave);
    el.querySelector('.restart')!.addEventListener('click', onRestart);

    // iPhones may not allow fullscreen for web pages; there, "Add to Home Screen" does the same.
    const supported = document.fullscreenEnabled;
    for (const button of el.querySelectorAll<HTMLElement>('.fullscreen')) {
      button.addEventListener('click', () => void toggleFullscreen());
      if (!supported) button.remove();
    }
    preventGestures();
  }

  /** The turn-your-phone prompt covers the game, so the match should wait. */
  get blocking(): boolean {
    return this.portrait.matches && document.body.classList.contains('touch');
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
  const stop = (e: Event) => e.preventDefault();
  for (const type of ['gesturestart', 'touchmove', 'dblclick']) {
    document.addEventListener(type, stop, { passive: false });
  }
  document.addEventListener('contextmenu', stop);
}

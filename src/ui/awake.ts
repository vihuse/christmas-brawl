// Keeps the screen on while someone waits in a room: a phone that locks itself would leave it.

/** After this long without a touch the phone may lock again, in ms, or it would run empty on a table. */
const FORGOTTEN = 5 * 60_000;

let wanted = false;
let asking = false;
let lock: WakeLockSentinel | null = null;
let timer = 0;

export function keepAwake(on: boolean): void {
  if (on === wanted) return;
  wanted = on;
  if (on) touched();
  else letGo();
}

function letGo(): void {
  clearTimeout(timer);
  void lock?.release();
  lock = null;
}

function touched(): void {
  if (!wanted) return;
  clearTimeout(timer);
  timer = window.setTimeout(letGo, FORGOTTEN);
  void ask();
}

async function ask(): Promise<void> {
  if (lock || asking || document.hidden || !('wakeLock' in navigator)) return;
  asking = true;
  try {
    const got = await navigator.wakeLock.request('screen');
    // The browser takes it back when the page is hidden.
    got.addEventListener('release', () => lock === got && (lock = null));
    if (wanted) lock = got;
    else void got.release();
  } catch {
    // Not allowed, such as on low battery. The phone locks as usual.
  } finally {
    asking = false;
  }
}

for (const type of ['pointerdown', 'visibilitychange']) document.addEventListener(type, touched, { capture: true, passive: true });

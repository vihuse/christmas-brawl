// Phones keep a page, or an app on the home screen, open for days. This one reloads itself
// when a new build is out, but only in the menus, never in a match.

/** Seconds between two checks. Netlify serves version.json without caching. */
const EVERY = 60;

export function keepUpdated(): void {
  if (import.meta.env.DEV) return;
  let newer = false;
  const reloadIfIdle = () => {
    if (newer && document.body.classList.contains('in-menu')) location.reload();
  };
  const check = async () => {
    try {
      const response = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      const { build } = (await response.json()) as { build: string };
      newer = build !== __BUILD__;
    } catch {
      // Offline, or no file: keep this build.
    }
    reloadIfIdle();
  };
  void check();
  setInterval(() => void check(), EVERY * 1000);
  // Back to the page, such as from another app: a good moment to look.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  // Waits for the menu once a new build was found.
  setInterval(reloadIfIdle, 2000);
}

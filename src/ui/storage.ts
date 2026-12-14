/** Remembers small settings. Does nothing where the browser forbids it, such as private tabs. */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`christmas-brawl.${key}`);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(`christmas-brawl.${key}`, value);
    } catch {
      // The setting lasts until the page closes.
    }
  },
};

/** Waits before the second and the third try, in ms. */
export const RETRY_AFTER = [500, 2000];

/**
 * Tries again when it fails: on mobile data one of many requests is easily lost.
 * @param failed called before each new try
 */
export async function withRetries<T>(load: () => Promise<T>, waits: readonly number[] = RETRY_AFTER, failed: () => void = () => {}): Promise<T> {
  for (const wait of waits) {
    try {
      return await load();
    } catch {
      failed();
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return load();
}

/**
 * An address that no cache knows. Browsers keep everything in /assets/ for a year, a "not found" too, and
 * would only read that again. Files inside a model (blob:, data:) keep theirs.
 */
export const freshUrl = (url: string, now: number): string => (/^(blob|data):/.test(url) ? url : `${url}?again=${now}`);

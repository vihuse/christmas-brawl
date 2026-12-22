/** Waits before the second and the third try, in ms. */
export const RETRY_AFTER = [500, 2000];

/** Tries again when it fails: on mobile data one of many requests is easily lost. */
export async function withRetries<T>(load: () => Promise<T>, waits: readonly number[] = RETRY_AFTER): Promise<T> {
  for (const wait of waits) {
    try {
      return await load();
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return load();
}

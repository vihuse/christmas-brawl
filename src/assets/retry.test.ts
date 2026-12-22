import { describe, expect, it } from 'vitest';
import { freshUrl, withRetries } from './retry';

/** Fails this often, then works. */
function flaky(failures: number) {
  const load = async () => {
    load.calls++;
    if (load.calls <= failures) throw new Error(`failed ${load.calls}`);
    return 'here';
  };
  load.calls = 0;
  return load;
}

describe('loading a file', () => {
  it('tries again when it fails, and only then', async () => {
    for (const failures of [0, 1, 2]) {
      const load = flaky(failures);
      expect(await withRetries(load, [0, 0])).toBe('here');
      expect(load.calls).toBe(failures + 1);
    }
  });

  it('asks past the caches the next time, but not for what is inside a model', () => {
    expect(freshUrl('./assets/weapons-1/axe.bin', 5)).toBe('./assets/weapons-1/axe.bin?again=5');
    expect(freshUrl('blob:http://x/1', 5)).toBe('blob:http://x/1');
  });

  it('gives up after the last try, with its error', async () => {
    await expect(withRetries(flaky(9), [0, 0])).rejects.toThrow('failed 3');
  });
});

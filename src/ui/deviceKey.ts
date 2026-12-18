// The secret of this device, which gives a player their place in a room back. Two tabs of one
// browser are two players, so each tab takes the first key that no other tab uses.
import { storage } from './storage';

const MOST_TABS = 8;

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Holds the lock for as long as the page lives. @returns whether it was free */
function take(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    void navigator.locks
      .request(name, { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        return lock ? new Promise<void>(() => {}) : undefined;
      })
      .catch(() => resolve(true));
  });
}

async function find(): Promise<string> {
  let slot = 0;
  // Only on https and localhost. Without locks all tabs are the same player.
  if (navigator.locks) while (slot < MOST_TABS - 1 && !(await take(`christmas-brawl.player${slot}`))) slot++;
  const name = `key${slot}`;
  const key = storage.get(name) ?? newKey();
  storage.set(name, key);
  return key;
}

let found: Promise<string> | null = null;
/** The same for as long as the page lives. */
export const deviceKey = (): Promise<string> => (found ??= find());

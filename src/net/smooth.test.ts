import { describe, expect, it } from 'vitest';
import type { Intent } from '../sim/unit';
import type { LagOptions } from './connection';
import type { LocalServer } from './localServer';
import { STEP } from '../sim/world';
import { playOnline } from './testRig';

/** A step this many times as long as the unit runs looks like a jump. */
const JUMP = 1.45;
/** The others are drawn at most this many frames late, a second with the pauses of a bad line. */
const LATE = 90;

const busy = (step: number): Partial<Intent> => {
  const a = Math.floor(step / 20) * 1.7;
  return { move: { x: Math.cos(a), z: Math.sin(a) } };
};

/** A server whose timer comes every 33 ms: now and then it skips a step, and all snapshots are late from then on. */
function skipBeats(server: LocalServer): void {
  let time = 0;
  let timer = 0;
  let owed = 0;
  const advance = (passed: number, step: () => void) => {
    for (time += passed; timer + 0.033 <= time; ) {
      timer += 0.033;
      owed += 0.033;
      if (owed < STEP) continue;
      owed -= STEP;
      step();
    }
    return 0;
  };
  Object.assign(server, { clock: { advance } });
}

/** How often the others jump on this player's screen in 2 minutes. */
function jumps({ uneven, ...lag }: Partial<LagOptions> & { uneven?: boolean }): { jumps: number; biggest: number; steps: number } {
  const found = { jumps: 0, biggest: 0, steps: 0 };
  for (let seed = 1; seed <= 6; seed++) {
    const rig = playOnline({ seed, lag }, busy);
    if (uneven) skipBeats(rig.server);
    rig.run(3);
    // Nobody dies, so there is always someone to watch.
    for (const u of rig.real.world.units) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
    const enemy = rig.match.world.units.find((u) => u !== rig.match.me)!;
    let last: { x: number; z: number } | null = null;
    // The picture is late, so what made it fast may already be over on the server.
    const rates: number[] = [];
    rig.run(20, () => {
      const { status, def } = rig.real.world.all[enemy.id];
      rates.push(def.speed * STEP * Math.max(1, status.moveRate));
      if (rates.length > LATE) rates.shift();
      if (enemy.unseen) return void (last = null);
      const { x, z } = enemy;
      if (last && x === last.x && z === last.z) return;
      const moved = last ? Math.hypot(x - last.x, z - last.z) : 0;
      last = { x, z };
      found.steps++;
      const fast = Math.max(...rates);
      if (moved > JUMP * fast) found.jumps++;
      found.biggest = Math.max(found.biggest, moved);
    });
  }
  return found;
}

describe('the others on the screen', () => {
  it.each([{ lag: 80 }, { lag: 60, jitter: 60, uneven: true }, { lag: 60, jitter: 100, uneven: true }, { lag: 80, jitter: 60 }, { lag: 80, jitter: 120 }, { lag: 80, jitter: 60, stall: 2 }])('run without jumps with %o', (lag) => {
    const { jumps: count, biggest, steps } = jumps(lag);
    expect(steps).toBeGreaterThan(500);
    expect(count, `${count} jumps, up to ${biggest.toFixed(2)}, in ${steps} steps`).toBe(0);
  });
});

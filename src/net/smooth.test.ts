import { describe, expect, it } from 'vitest';
import { BOXES } from '../data/arena';
import type { Intent } from '../sim/unit';
import type { LagOptions } from './connection';
import type { LocalServer } from './localServer';
import { STEP } from '../sim/world';
import { playOnline } from './testRig';

/** A unit runs 0.17 to 0.18 per step, and more with the speed of a box. A step this much longer looks like a jump. */
const JUMP = 0.25;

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
    rig.run(20, () => {
      if (enemy.unseen) return void (last = null);
      const { x, z } = enemy;
      if (last && x === last.x && z === last.z) return;
      const moved = last ? Math.hypot(x - last.x, z - last.z) : 0;
      last = { x, z };
      found.steps++;
      const fast = rig.real.world.all[enemy.id].status.has('haste') ? 1 + BOXES.speed.share : 1;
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

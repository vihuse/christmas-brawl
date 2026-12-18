import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { MUZZLE } from '../sim/projectiles';
import { Unit } from '../sim/unit';
import { STEP } from '../sim/world';
import type { Snapshot } from './messages';
import { OnlineShots } from './onlineShots';

/** An Archer 8 units away shoots along x. My unit is `aside` of its line, and lives 6 steps ahead of the news. */
function watch(aside: number) {
  const me = new Unit(0, CHAMPIONS.archer, 1, { x: 8, z: aside }, { x: -1, z: 0 });
  const shooter = new Unit(1, CHAMPIONS.archer, 2, { x: 0, z: 0 }, { x: 1, z: 0 });
  const { basic } = CHAMPIONS.archer;
  if (basic.kind !== 'projectile') throw new Error('The Archer shoots');
  const shots = new OnlineShots(me, [me, shooter], []);
  shots.receive({ tick: 10, events: [], shots: [[1, 1, 0, MUZZLE, 0, 1, 0, basic.range - MUZZLE]] } as unknown as Snapshot);
  const seen: { now: number; x: number }[] = [];
  for (let now = 17; now < 60; now++) {
    shots.step(now, now - 9, now - 6);
    if (shots.live.length) seen.push({ now, x: shots.live[0].x });
  }
  const perStep = basic.speed * STEP;
  /** Where the server has the bolt in a step. It left in step 11. */
  const onServer = (step: number) => MUZZLE + (step - 11 + 1) * perStep;
  return { seen, onServer, perStep };
}

describe('enemy shots on the screen', () => {
  // Without this they would be 6 steps late.
  it('reach my unit when they do on the server, and stop there', () => {
    const { seen, onServer, perStep } = watch(0);
    const last = seen.at(-1)!;
    expect(Math.abs(last.x - onServer(last.now))).toBeLessThan(3 * perStep);
    expect(last.x).toBeLessThan(8);
    expect(last.x).toBeGreaterThan(6);
  });

  it('stay with the others when they go elsewhere', () => {
    const { seen, onServer, perStep } = watch(4);
    const middle = seen[Math.floor(seen.length / 2)];
    expect(middle.x).toBeLessThan(onServer(middle.now) - 4 * perStep);
  });
});

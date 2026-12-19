import { describe, expect, it } from 'vitest';
import { METEORS } from '../data/arena';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from './map';
import { Match } from './match';
import { meteorsAt } from './meteors';
import { STEP, type SimEvent } from './world';

const map = parseMap(arena01);

/** A match in which nobody does anything, so that it does not end by itself. */
function watch(seed: number, seconds: number, meteors = true) {
  const { world } = new Match(map, { teams: [1, 1], boxes: false, meteors }, [], seed);
  const events: [time: number, e: SimEvent][] = [];
  for (let t = STEP; t < seconds; t += STEP) for (const e of world.step(new Map())) events.push([t, e]);
  const all = <T extends SimEvent['type']>(type: T) => events.filter(([, e]) => e.type === type) as [number, Extract<SimEvent, { type: T }>][];
  return { world, all };
}

describe('meteors', () => {
  it('get worse with time, from the start values to the end values', () => {
    const { grow, between, damage } = METEORS;
    const [start, middle, end, later] = [grow.from, (grow.from + grow.to) / 2, grow.to, grow.to + 999].map(meteorsAt);
    expect(start).toEqual({ least: between.start[0], most: between.start[1], damage: damage.start });
    expect(middle.damage).toBeCloseTo((damage.start + damage.end) / 2);
    expect(end).toEqual({ least: between.end[0], most: between.end[1], damage: damage.end });
    expect(later).toEqual(end);
    expect(between.end[0]).toBeGreaterThan(METEORS.warning);
  });
  it('come one at a time, as far apart as the data says, after the warning', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { all } = watch(seed, 300);
      const marks = all('mark');
      const landed = all('landed');
      expect(marks[0][0]).toBeCloseTo(METEORS.first, 0);
      marks.forEach(([time], i) => {
        if (landed[i]) expect(landed[i][0] - time).toBeCloseTo(METEORS.warning, 0);
        if (!i) return;
        const gap = time - marks[i - 1][0];
        const { least, most, damage } = meteorsAt(marks[i - 1][0]);
        expect(marks[i - 1][1].area.damage).toBeCloseTo(damage, -1);
        expect(time).toBeGreaterThan(landed[i - 1][0]);
        expect(gap).toBeGreaterThanOrEqual(least - 0.1);
        expect(gap).toBeLessThanOrEqual(most + 0.1);
      });
    }
  });
  it('leave most of the map after two minutes, and never touch a wall', () => {
    const pieces = (m: typeof map) => m.rocks.length + m.bushes.flatMap((b) => b.tiles).length;
    for (let seed = 1; seed <= 20; seed++) {
      const { world } = watch(seed, 120);
      expect(pieces(world.map) / pieces(map)).toBeGreaterThan(0.75);
      expect(world.map.walls).toEqual(map.walls);
    }
  });
  it('hurt whoever stands in the circle and break boxes there', () => {
    const { world } = new Match(map, { teams: [1, 1] }, [], 1);
    const [crate] = world.arena.crates;
    const [unit] = world.units;
    unit.status.clear();
    Object.assign(unit, { x: crate.x + 1.5, z: crate.z });
    world.mark({ kind: 'meteor', x: crate.x, z: crate.z, left: 0.1, radius: 2, damage: 60, breaksCover: true });
    for (let i = 0; i < 5; i++) world.step(new Map());
    expect(unit.hp).toBe(unit.def.hp - 60);
    expect(world.arena.crates.every((c) => c.id !== crate.id || c.lit)).toBe(true);
  });
  it('do not fall when they are switched off, and do not change where boxes stand', () => {
    expect(watch(1, 90, false).all('mark')).toEqual([]);
    const crates = (meteors: boolean) => new Match(map, { teams: [1, 1], meteors }, [], 4).world.arena.crates;
    expect(crates(true)).toEqual(crates(false));
  });
});

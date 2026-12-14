import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import type { UnitDef } from '../data/types';
import { AIM_CAMERA } from './config';
import { frameAim, rangeFits, rangeProblems, SEEN } from './framing';

const ASPECT = AIM_CAMERA.checkAspect;
const ORIGIN = { x: 0, z: 0 };

describe('camera framing', () => {
  it('does not move when the range is already on screen', () => {
    expect(frameAim(ORIGIN, ORIGIN, { x: 3, z: -3 }, ASPECT)).toEqual(ORIGIN);
  });
  it('moves just enough towards a far target', () => {
    const focus = frameAim(ORIGIN, ORIGIN, { x: 0, z: -17 }, ASPECT);
    expect(focus.z).toBeCloseTo(SEEN.far - 17);
  });
  it('keeps the player on screen when the target is too far', () => {
    const focus = frameAim(ORIGIN, ORIGIN, { x: 0, z: -100 }, ASPECT);
    expect(-focus.z).toBeLessThan(SEEN.near);
  });
  it('fits every champion range on a 20:9 phone', () => {
    expect(rangeProblems(Object.values(CHAMPIONS))).toEqual([]);
  });
  it('fits them on a 16:9 phone too', () => {
    expect(rangeFits(CHAMPIONS.archer.skill.aim.length, 16 / 9)).toBe(true);
  });
  it('reports a range that is too long', () => {
    const { archer } = CHAMPIONS;
    const sniper: UnitDef = { ...archer, name: 'Sniper', basic: { ...archer.basic, range: 25 } };
    expect(rangeProblems([sniper])).toHaveLength(1);
    expect(rangeProblems([sniper])[0]).toContain('Sniper: the range of "basic attack" (25)');
  });
});

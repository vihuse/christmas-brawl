import { describe, expect, it } from 'vitest';
import { teamColor } from './teamColors';
import { AimHold, type CameraAim, type SkillShot } from './aimHold';
import { SmoothPose } from './pose';

const DT = 1 / 60;
const PLAYER = { x: 0, z: 0 };
const AIM: CameraAim = { slot: 'skill', from: PLAYER, dir: { x: 1, z: 0 }, range: 15 };

/** Seconds until the hold lets go, up to 3. */
function held(hold: AimHold, shot: (t: number) => SkillShot): number {
  let t = 0;
  while (t < 3 && hold.update(null, shot(t), PLAYER, DT)) t += DT;
  return t;
}

describe('AimHold', () => {
  it('lets go at once after a cancel', () => {
    const hold = new AimHold();
    hold.update(AIM, 'none', PLAYER, DT);
    expect(held(hold, () => 'none')).toBeLessThan(0.15);
  });
  it('holds until the shot is gone', () => {
    const hold = new AimHold();
    hold.update(AIM, 'none', PLAYER, DT);
    const t = held(hold, (t) => (t < 0.05 ? 'none' : t < 0.4 ? 'casting' : t < 0.8 ? 'flying' : 'none'));
    expect(t).toBeCloseTo(0.8, 1);
  });
  it('holds for at most a second of flight', () => {
    const hold = new AimHold();
    hold.update(AIM, 'none', PLAYER, DT);
    expect(held(hold, () => 'flying')).toBeCloseTo(1, 1);
  });
  it('does not move the camera for a shot that was never aimed', () => {
    expect(new AimHold().update(null, 'flying', PLAYER, DT)).toBeNull();
  });
});

describe('SmoothPose', () => {
  it('moves evenly between steps and turns the short way round', () => {
    const pose = new SmoothPose({ x: 0, z: 0, facing: 3 });
    pose.step({ x: 1, z: -1, facing: -3 });
    const half = pose.at(0.5);
    expect(half).toMatchObject({ x: 0.5, z: -0.5 });
    expect(Math.abs(half.facing)).toBeCloseTo(Math.PI);
  });
  it('jumps instead of dashing across the map', () => {
    const pose = new SmoothPose({ x: 0, z: 0, facing: 0 });
    pose.step({ x: 9, z: 0, facing: 0 });
    expect(pose.at(0.5).x).toBe(9);
  });
});

describe('teamColor', () => {
  it('gives every team its own colour, the same blue for each viewer', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const mine of all) {
      expect(new Set(all.map((t) => teamColor(t, mine))).size).toBe(8);
      expect(teamColor(mine, mine)).toBe(teamColor(1, 1));
    }
  });
});

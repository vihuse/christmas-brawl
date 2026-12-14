import { describe, expect, it } from 'vitest';
import { AUTO_QUALITY } from './config';
import { QualitySetting, type QualityChoice, type QualityLevel } from './quality';

const { minFps, seconds } = AUTO_QUALITY;

function setup(phone: boolean, choice: QualityChoice = 'auto') {
  const changes: QualityLevel[] = [];
  const quality = new QualitySetting(phone, choice, (level) => changes.push(level));
  const play = (fps: number, time: number) => {
    for (let t = 0; t < time; t += 0.5) quality.measured(fps, 0.5);
  };
  return { quality, changes, play };
}

describe('QualitySetting', () => {
  it('goes to low once on a phone that stays slow', () => {
    const { quality, changes, play } = setup(true);
    expect(quality.level).toBe('high');
    play(minFps - 5, seconds + 2);
    play(60, 10);
    expect(changes).toEqual(['low']);
    expect(quality.level).toBe('low');
  });
  it('ignores a short dip', () => {
    const { changes, play } = setup(true);
    for (let i = 0; i < 5; i++) {
      play(minFps - 20, seconds - 0.5);
      play(60, 0.5);
    }
    expect(changes).toEqual([]);
  });
  it('never changes by itself on a computer or after a choice', () => {
    for (const { changes, play } of [setup(false), setup(true, 'high')]) {
      play(10, seconds * 3);
      expect(changes).toEqual([]);
    }
  });
  it('does what the player picks, and starts over on auto', () => {
    const { quality, changes, play } = setup(true);
    play(10, seconds);
    quality.choose('high');
    quality.choose('low');
    quality.choose('auto');
    expect(changes).toEqual(['low', 'high', 'low', 'high']);
  });
});

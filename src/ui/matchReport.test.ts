import { describe, expect, it } from 'vitest';
import { MatchReport } from './matchReport';

describe('MatchReport', () => {
  it('sums up the whole match: average and lowest fps, ping and corrections', () => {
    const report = new MatchReport();
    report.begin('Duel, Archer, online');
    const frames = { slowest: 14, script: 30, draws: 20, tris: 90000 };
    report.frameWindow({ ...frames, frames: 45, time: 500 }, { ping: 110, others: 230, fixes: 0, biggest: 0 });
    report.frameWindow({ ...frames, frames: 40, time: 500 }, { ping: 140, others: 250, fixes: 2, biggest: 0.4 });
    report.frameWindow({ ...frames, frames: 45, time: 500 }, { ping: 115, others: 230, fixes: 3, biggest: 0.9 });
    const [title, fps, net] = report.lines;
    expect(title).toMatch(/^Duel, Archer, online · 0:01/);
    expect(fps).toBe('fps 87 average, 80 lowest · slowest frame 14 ms');
    expect(net).toBe('ping 110-140 ms, mostly 115 · 3 fixes, biggest 0.90 · others 230-250 ms, mostly 230 behind');
  });
  it('has no network line offline, and nothing before the first frames', () => {
    const report = new MatchReport();
    report.begin('Duel, Tank');
    expect(report.lines).toEqual([]);
    report.frameWindow({ frames: 30, time: 500, slowest: 20, script: 10, draws: 10, tris: 1 }, null);
    expect(report.lines).toHaveLength(2);
  });
});

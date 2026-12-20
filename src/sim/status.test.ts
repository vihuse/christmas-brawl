import { describe, expect, it } from 'vitest';
import { StatusSet } from './status';

const DT = 1 / 60;
const run = (s: StatusSet, seconds: number) => {
  const total = { damage: 0, healing: 0 };
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const r = s.step(DT);
    total.damage += r.damage;
    total.healing += r.healing;
  }
  return total;
};

describe('StatusSet', () => {
  it('changes nothing when empty', () => {
    const s = new StatusSet();
    expect([s.canAct, s.canMove, s.moveRate, s.attackRate, s.damageRate]).toEqual([true, true, 1, 1, 1]);
  });
  it('stun stops everything, then runs out', () => {
    const s = new StatusSet();
    s.add({ kind: 'stun', time: 1.2 });
    expect([s.canAct, s.moveRate]).toEqual([false, 0]);
    run(s, 1.1);
    expect(s.has('stun')).toBe(true);
    run(s, 0.15);
    expect([s.canAct, s.moveRate]).toEqual([true, 1]);
  });
  it('root stops moving but not attacking', () => {
    const s = new StatusSet();
    s.add({ kind: 'root', time: 1 });
    expect([s.canAct, s.canMove]).toEqual([true, false]);
  });
  it('sleep ends on damage, stun does not', () => {
    const s = new StatusSet();
    s.add({ kind: 'sleep', time: 5 });
    s.add({ kind: 'stun', time: 5 });
    s.onDamaged();
    expect(s.kinds).toEqual(['stun']);
  });
  it('poison and heal give exact totals in ticks', () => {
    const s = new StatusSet();
    s.add({ kind: 'poison', time: 3, amount: 10 });
    s.add({ kind: 'heal', time: 2, amount: 6 });
    const total = run(s, 5);
    expect(total.damage).toBeCloseTo(30);
    expect(total.healing).toBeCloseTo(12);
  });
  it('shield, slow and frenzy change the rates', () => {
    const s = new StatusSet();
    s.add({ kind: 'shield', time: 3, amount: 0.6 });
    s.add({ kind: 'slow', time: 3, amount: 0.5 });
    s.add({ kind: 'frenzy', time: 3, amount: 0.4 });
    expect(s.damageRate).toBeCloseTo(0.4);
    expect(s.attackRate).toBeCloseTo(1.4);
    expect(s.moveRate).toBeCloseTo(0.7);
  });
  it('a frenzy with two levels follows the HP, back and forth', () => {
    let hp = 1;
    const s = new StatusSet(() => hp);
    s.add({ kind: 'frenzy', time: 4, amount: 0.2, low: { below: 0.5, amount: 0.4 } });
    const rates = () => [s.isLow('frenzy'), s.attackRate, s.moveRate];
    expect(rates()).toEqual([false, 1.2, 1.2]);
    hp = 0.5;
    expect(rates()).toEqual([false, 1.2, 1.2]);
    hp = 0.49;
    expect(rates()).toEqual([true, 1.4, 1.4]);
    const copy = new StatusSet(() => hp);
    copy.load(JSON.parse(JSON.stringify(s.save())));
    expect(copy.attackRate).toBe(1.4);
    hp = 0.6;
    expect(rates()).toEqual([false, 1.2, 1.2]);
    run(s, 4.1);
    expect(rates()).toEqual([false, 1, 1]);
  });
  it('haste speeds up running but not attacking', () => {
    const s = new StatusSet();
    s.add({ kind: 'haste', time: 3, amount: 0.35 });
    expect([s.moveRate, s.attackRate]).toEqual([1.35, 1]);
  });
  it('a weaker second effect does not shorten or weaken the first', () => {
    const s = new StatusSet();
    s.add({ kind: 'slow', time: 3, amount: 0.5 });
    s.add({ kind: 'slow', time: 1, amount: 0.2 });
    expect(s.left('slow')).toBe(3);
    expect(s.moveRate).toBeCloseTo(0.5);
  });
});

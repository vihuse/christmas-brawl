import { describe, expect, it } from 'vitest';
import type { MeleeAttack, ProjectileAttack } from '../data/types';
import { segmentHitsBox, segmentHitsCircle } from './collision';
import { AttackState, meleeHits } from './combat';

const common = { damage: 1, animFrom: 0, animSpeed: 1 };
const bow: ProjectileAttack = {
  ...common,
  kind: 'projectile',
  range: 10,
  speed: 20,
  radius: 0.2,
  windup: 0.1,
  cooldown: 0.3,
  ammo: { max: 3, rechargeTime: 1 },
};
const sword: MeleeAttack = { ...common, kind: 'melee', range: 2, arc: 90, windup: 0.1, cooldown: 0.5 };

describe('AttackState', () => {
  it('fires once, after the windup', () => {
    const s = new AttackState(bow);
    expect(s.tryStart()).toBe(true);
    expect(s.update(0.05)).toBe(false);
    expect(s.update(0.06)).toBe(true);
    expect(s.update(0.06)).toBe(false);
  });
  it('waits for the cooldown', () => {
    const s = new AttackState(sword);
    s.tryStart();
    s.update(0.4);
    expect(s.tryStart()).toBe(false);
    s.update(0.11);
    expect(s.tryStart()).toBe(true);
  });
  it('runs out of ammo and recharges one shot at a time', () => {
    const s = new AttackState({ ...bow, cooldown: 0 });
    for (let i = 0; i < 3; i++) expect(s.tryStart()).toBe(true);
    expect(s.tryStart()).toBe(false);
    s.update(1.01);
    expect(s.ammo).toBe(1);
    s.update(1);
    expect(s.ammo).toBe(2);
    s.update(5);
    s.update(5);
    expect(s.ammo).toBe(3);
  });
});

describe('meleeHits', () => {
  const from = { x: 0, z: 0 };
  const right = { x: 1, z: 0 };
  it('hits in front and in range only', () => {
    expect(meleeHits(from, right, { x: 2, z: 0, r: 0.5 }, sword, [])).toBe(true);
    expect(meleeHits(from, right, { x: 3, z: 0, r: 0.5 }, sword, [])).toBe(false);
    expect(meleeHits(from, right, { x: -1.5, z: 0, r: 0.5 }, sword, [])).toBe(false);
    expect(meleeHits(from, right, { x: 0, z: 1.9, r: 0.2 }, sword, [])).toBe(false);
  });
  it('is blocked by rocks', () => {
    expect(meleeHits(from, right, { x: 2, z: 0, r: 0.5 }, sword, [{ x: 1, z: 0, hx: 0.2, hz: 2 }])).toBe(false);
  });
});

describe('projectile sweeps', () => {
  const a = { x: -10, z: 0 };
  const b = { x: 10, z: 0 };
  it('finds a thin wall even in one huge step', () => {
    expect(segmentHitsBox(a, b, { x: 0, z: 0, hx: 0.1, hz: 1 })).toBeCloseTo(0.495);
    expect(segmentHitsBox(a, b, { x: 0, z: 2, hx: 0.1, hz: 1 })).toBeNull();
    expect(segmentHitsBox(a, b, { x: 0, z: 1.1, hx: 0.1, hz: 1 }, 0.2)).not.toBeNull();
    expect(segmentHitsBox(a, b, { x: 12, z: 0, hx: 1, hz: 1 })).toBeNull();
  });
  it('finds units on the way, not behind', () => {
    expect(segmentHitsCircle(a, b, { x: 0, z: 0, r: 1 })).toBeCloseTo(0.45);
    expect(segmentHitsCircle(a, b, { x: -12, z: 0, r: 1 })).toBeNull();
    expect(segmentHitsCircle(a, b, { x: 0, z: 1.1, r: 1 }, 0.2)).not.toBeNull();
  });
});

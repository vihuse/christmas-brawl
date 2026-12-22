import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import type { UnitDef } from '../data/types';
import { championCard } from './championCard';

// Made-up numbers, so that tuning the champions does not break these tests.
const { archer, tank } = CHAMPIONS;
const shooter: UnitDef = {
  ...archer,
  hp: 100,
  speed: 5,
  basic: { ...archer.basic, damage: 22, range: 11, ammo: { max: 3, rechargeTime: 1 } },
  skill: {
    ...archer.skill,
    chargeHits: 4,
    effect: { kind: 'shot', shot: { ...archer.skill.effect.shot, damage: 45, pierce: true, onHit: { kind: 'stun', time: 1.2 } } },
  },
};
const fighter = (statuses: Extract<NonNullable<UnitDef['skill']>['effect'], { kind: 'self' }>['statuses']): UnitDef => ({
  ...tank,
  basic: { ...tank.basic, cooldown: 0.8, ammo: undefined },
  skill: { ...tank.skill, chargeHits: 3, effect: { kind: 'self', statuses } },
});

describe('championCard', () => {
  it('shows the numbers of a shooter', () => {
    const { stats, special } = championCard(shooter);
    expect(stats).toEqual([
      ['HP', '100'],
      ['Speed', '5.0'],
      ['Damage', '22 per hit'],
      ['Attack rate', '3 shots, 1.0 s reload'],
      ['Range', '11.0'],
    ]);
    expect(special).toBe('piercing arrow, 45 dmg, stuns 1.2 s, 4 hits to charge');
  });
  it('counts the swings of a fighter with ammo', () => {
    const { stats } = championCard({ ...tank, basic: { ...tank.basic, ammo: { max: 3, rechargeTime: 0.8 } } });
    expect(stats).toContainEqual(['Attack rate', '3 swings, 0.8 s reload']);
  });
  it('gives statuses of the same length one time', () => {
    const shield = { kind: 'shield', time: 3, amount: 0.6 } as const;
    const { stats, special } = championCard(fighter([shield, { kind: 'haste', time: 3, amount: 0.35 }]));
    expect(stats).toContainEqual(['Attack rate', '1 hit / 0.8 s']);
    expect(special).toBe('blocks 60% damage, +35% speed, 3 s, 3 hits to charge');
    expect(championCard(fighter([shield, { kind: 'haste', time: 2, amount: 0.35 }])).special).toBe(
      'blocks 60% damage for 3 s, +35% speed for 2 s, 3 hits to charge',
    );
  });
  it('says both levels of a frenzy', () => {
    const { special } = championCard(fighter([{ kind: 'frenzy', time: 4, amount: 0.2, low: { below: 0.5, amount: 0.4 } }]));
    expect(special).toBe('+20% speed and attack speed (+40% below 50% HP) for 4 s, 3 hits to charge');
  });
  it('describes a circle on the floor', () => {
    const { healer } = CHAMPIONS;
    const { special } = championCard({ ...healer, skill: { ...healer.skill, chargeHits: 4, effect: { kind: 'area', time: 5, heal: 18, damage: 14, boxHits: 1 } } });
    expect(special).toBe('circle for 5 s, heals 18 HP/s, enemies take 14 dmg/s, 4 hits to charge');
  });
  it('calls a full shield immune', () => {
    const { special } = championCard(fighter([{ kind: 'shield', time: 1.5, amount: 1 }]));
    expect(special).toBe('immune to damage for 1.5 s, 3 hits to charge');
  });
});

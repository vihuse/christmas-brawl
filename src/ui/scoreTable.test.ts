import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { newScore } from '../sim/scores';
import { Unit } from '../sim/unit';
import { scoreRows } from './scoreTable';

const team = (id: number, t: number) => new Unit(id, CHAMPIONS.tank, t, { x: 0, z: 0 }, { x: 0, z: 1 });

describe('scoreRows', () => {
  it('goes by place, with those who still fight first and the best of a team first', () => {
    const all = [team(0, 1), team(1, 1), team(2, 2), team(3, 2), team(4, 3), team(5, 3)];
    const scores = all.map(newScore);
    scores[1].damage = 50;
    scores[2].kills = 1;
    scores[4].healing = 20;
    const rows = scoreRows({ all, scores, places: new Map([[1, 3], [2, 2]]) }, [...'abcdef'], all[1]);
    expect(rows.map((r) => [r.name, r.place])).toEqual([['e', null], ['f', null], ['c', 2], ['d', 2], ['b', 3], ['a', 3]]);
    expect(rows.filter((r) => r.best).map((r) => r.name)).toEqual(['c']);
    expect(rows.filter((r) => r.me).map((r) => r.name)).toEqual(['b']);
  });
  it('has no star before anyone did anything', () => {
    const all = [team(0, 1), team(1, 2)];
    expect(scoreRows({ all, scores: all.map(newScore), places: new Map() }, ['a', 'b'], all[0]).some((r) => r.best)).toBe(false);
  });
});

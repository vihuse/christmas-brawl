import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { newScore, points, type Score } from '../sim/scores';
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
  describe('the points', () => {
    /** Names in the order of the table, and who has the star. */
    const table = (teams: number[], did: Partial<Score>[]) => {
      const all = teams.map((t, id) => team(id, t));
      const scores = did.map((d) => ({ ...newScore(), ...d }));
      const rows = scoreRows({ all, scores, places: new Map() }, [...'abcdef'], all[0]);
      return [rows.map((r) => r.name).join(''), rows.filter((r) => r.best).map((r) => r.name).join('')];
    };
    it('are 200 for a kill, 100 for an assist, and 0.5 for each HP of damage and healing', () => {
      expect(points({ kills: 2, deaths: 1, assists: 3, damage: 90, healing: 31 }, false)).toBe(400 - 150 + 300 + 45 + 15.5);
      expect(points({ kills: 2, deaths: 1, assists: 3, damage: 90, healing: 31 }, true)).toBe(400 + 300 + 45 + 15.5);
    });
    it('lose 150 for a death in teams, for the star and the order', () => {
      expect(table([1, 1, 2, 2], [{ kills: 1, deaths: 1 }, { assists: 1 }, {}, { damage: 20 }])).toEqual(['badc', 'b']);
    });
    it('do not count deaths in a free-for-all', () => {
      expect(table([1, 2, 3], [{ kills: 1, deaths: 1 }, { assists: 1 }, {}])[1]).toBe('a');
    });
    it('give the star also below zero', () => {
      expect(table([1, 1, 2, 2], [{ deaths: 2 }, { deaths: 3 }, { deaths: 2 }, { deaths: 1, damage: 40 }])).toEqual(['abdc', 'd']);
    });
  });
  it('has no star before anyone did anything', () => {
    const all = [team(0, 1), team(1, 2)];
    expect(scoreRows({ all, scores: all.map(newScore), places: new Map() }, ['a', 'b'], all[0]).some((r) => r.best)).toBe(false);
  });
});

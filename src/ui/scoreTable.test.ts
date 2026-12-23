import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { kda, newScore, type Score } from '../sim/scores';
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
  describe('the KDA', () => {
    /** Names in the order of the table, and who has the star. */
    const table = (teams: number[], did: Partial<Score>[]) => {
      const all = teams.map((t, id) => team(id, t));
      const scores = did.map((d) => ({ ...newScore(), ...d }));
      const rows = scoreRows({ all, scores, places: new Map() }, [...'abcdef'], all[0]);
      return [rows.map((r) => r.name).join(''), rows.filter((r) => r.best).map((r) => r.name).join('')];
    };
    it('is kills and assists per death, and in a free-for-all deaths do not count', () => {
      const score = (kills: number, deaths: number, assists: number) => ({ ...newScore(), kills, deaths, assists });
      expect([kda(score(2, 2, 3), false), kda(score(2, 0, 3), false), kda(score(2, 1, 3), false), kda(score(2, 2, 3), true)]).toEqual([2.5, 5, 5, 5]);
    });
    it('gives the star, and orders a team', () => {
      expect(table([1, 1, 2, 2], [{ kills: 2, deaths: 2, damage: 900 }, { kills: 2 }, { damage: 5 }, { healing: 6 }])).toEqual(['badc', 'b']);
    });
    it('lets damage and healing decide between those within 0.5 of the best, and no others', () => {
      expect(table([1, 1, 2, 2], [{ kills: 4, deaths: 2, damage: 100 }, { kills: 3, deaths: 2, damage: 90, healing: 20 }, { kills: 1, damage: 900 }, {}])[1]).toBe('b');
      // The order in a team goes by the KDA itself.
      expect(table([1, 1], [{ kills: 3, deaths: 2, damage: 500 }, { kills: 2 }])).toEqual(['ba', 'a']);
    });
    it('does not count deaths in a free-for-all', () => {
      expect(table([1, 2, 3], [{ kills: 2, deaths: 1 }, { assists: 1, damage: 99 }, {}])[1]).toBe('a');
    });
    it('gives the star for damage alone, but not for deaths alone', () => {
      expect(table([1, 1, 2, 2], [{ deaths: 2 }, { deaths: 3 }, { deaths: 2 }, { deaths: 1, damage: 40 }])[1]).toBe('d');
      expect(table([1, 2], [{ deaths: 1 }, {}])[1]).toBe('');
    });
  });
  it('has no star before anyone did anything', () => {
    const all = [team(0, 1), team(1, 2)];
    expect(scoreRows({ all, scores: all.map(newScore), places: new Map() }, ['a', 'b'], all[0]).some((r) => r.best)).toBe(false);
  });
});

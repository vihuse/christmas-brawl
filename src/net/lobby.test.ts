import { describe, expect, it } from 'vitest';
import { TEAM_SIZES, teamsOf } from '../data/modes';
import { seededRandom } from '../sim/random';
import { botsPlan, FIRST_PLAN, Lobby, type LobbyPlan } from './lobby';

const lobby = (plan: LobbyPlan, people = 1) => {
  const l = new Lobby<{ team: number }>(plan);
  for (let i = 0; i < people; i++) l.join({ team: 0 });
  return l;
};
const teamsWith = (l: Lobby<{ team: number }>) => l.people.map((p) => p.team);

describe('Lobby', () => {
  it('starts full of bots, with the player in the first place', () => {
    const l = lobby(FIRST_PLAN);
    expect(l.teams).toEqual(Array(8).fill(1));
    expect(teamsWith(l)).toEqual([1]);
    expect(lobby(botsPlan(2)).teams).toEqual([2, 2, 2, 2]);
    expect(lobby(botsPlan(3)).teams).toEqual([3, 3]);
  });

  it('turns places off and on without moving the others', () => {
    const l = lobby(FIRST_PLAN);
    l.pickBot(5, 0, 'tank');
    l.turn(3, false);
    l.turn(4, false);
    expect(l.teams).toEqual([1, 1, 0, 0, 1, 1, 1, 1]);
    expect(l.picksIn(5)).toEqual(['tank']);
    l.turn(3, true);
    expect(l.teams).toEqual([1, 1, 1, 0, 1, 1, 1, 1]);
    expect(l.plan.off).toEqual([4]);
  });

  it('turns whole teams off and on', () => {
    const l = lobby(botsPlan(2));
    l.turn(3, false);
    expect(l.teams).toEqual([2, 2, 0, 2]);
    l.turn(3, true);
    expect(l.picksIn(3)).toEqual(['random', 'random']);
  });

  it('never turns off a person, nor the second last team', () => {
    const l = lobby(FIRST_PLAN);
    for (let team = 1; team <= 8; team++) l.turn(team, false);
    expect(l.teams).toEqual([1, 0, 0, 0, 0, 0, 0, 1]);
    expect(l.mayTurnOff(8)).toBe(false);
    const three = lobby(botsPlan(3));
    expect([1, 2].map((team) => three.mayTurnOff(team))).toEqual([false, false]);
  });

  it('gives a friend a place that is off first, which is off again when they go', () => {
    const l = lobby(botsPlan(1, 7));
    l.join({ team: 0 });
    expect(teamsWith(l)).toEqual([1, 8]);
    expect(l.teams).toEqual(Array(8).fill(1));
    l.leave(l.people[1]);
    expect(l.teams[7]).toBe(0);
  });

  it('gives a friend the place of a bot if none is off, and a bot takes it back', () => {
    const l = lobby(botsPlan(2));
    l.join({ team: 0 });
    // The first bot is the mate of the host: friends play together.
    expect(teamsWith(l)).toEqual([1, 1]);
    l.leave(l.people[1]);
    expect(l.teams).toEqual([2, 2, 2, 2]);
    expect(l.picksIn(1)).toEqual(['random']);
  });

  it('puts friends beside the host first, also when another team is off, and then in that one', () => {
    for (const host of [1, 2]) {
      const l = lobby(botsPlan(2, 2));
      l.move(l.people[0], host);
      l.join({ team: 0 }, 0, host);
      l.join({ team: 0 }, 0, host);
      expect(teamsWith(l)).toEqual([host, host, 3]);
    }
    const three = lobby(botsPlan(3), 1);
    three.move(three.people[0], 2);
    for (let i = 0; i < 3; i++) three.join({ team: 0 }, 0, 2);
    expect(teamsWith(three)).toEqual([2, 2, 2, 1]);
  });

  it('fills the team of a friend who took one that was off', () => {
    const l = lobby(botsPlan(2, 2), 2);
    expect(teamsWith(l)).toEqual([1, 3]);
    expect(l.teams).toEqual([2, 2, 2, 0]);
    expect(l.picksIn(3)).toEqual(['random']);
  });

  it('puts a bot in the place of who leaves, if the match needs it', () => {
    const l = lobby(botsPlan(1, 2), 2);
    l.turn(2, false);
    expect(l.teams.filter(Boolean)).toHaveLength(2);
    l.leave(l.people[1]);
    expect(l.teams).toEqual([1, 0, 1, 0, 0, 0, 0, 0]);
  });

  it('gives someone who comes back their old place, unless a person has it', () => {
    const l = lobby(FIRST_PLAN, 3);
    const [, bo] = l.people;
    l.leave(bo);
    l.turn(8, false);
    l.join(bo, bo.team);
    expect(bo.team).toBe(2);
    l.leave(bo);
    l.join({ team: 0 }, 2);
    l.join(bo, bo.team);
    expect(bo.team).toBe(8);
  });

  it('lets people change places with a bot, which keeps its champion, or go to a team that is off', () => {
    const l = lobby(botsPlan(2, 3));
    l.pickBot(1, 0, 'archer');
    l.pickBot(2, 1, 'tank');
    l.move(l.people[0], 2);
    expect(l.plan.bots).toEqual([['archer', 'tank'], ['random'], ['random', 'random'], []]);
    // Whoever is there no more cannot be picked for.
    l.pickBot(2, 1, 'tank');
    l.pickBot(9, 0, 'tank');
    expect(l.picksIn(2)).toEqual(['random']);
    expect(l.move(l.people[0], 4)).toBe(true);
    expect(l.teams).toEqual([2, 2, 2, 2]);
    l.move(l.people[0], 1);
    expect(l.teams).toEqual([2, 2, 2, 0]);
    expect(l.move(l.people[0], 5)).toBe(false);
  });

  it('keeps everyone when the size of the teams changes, friends together, and the switch for meteors', () => {
    const l = lobby(FIRST_PLAN, 3);
    expect(l.change(botsPlan(2, undefined, { meteors: false }))).toBe(true);
    expect(teamsWith(l)).toEqual([1, 1, 2]);
    expect(l.game).toMatchObject({ teams: [2, 2, 2, 2], meteors: false });
    l.change(botsPlan(3));
    expect(teamsWith(l)).toEqual([1, 1, 1]);
    const full = lobby(FIRST_PLAN, 8);
    expect(full.isFull).toBe(true);
    expect(full.join({ team: 0 })).toBe(false);
    expect(full.change(botsPlan(3))).toBe(false);
    expect(full.plan.teamSize).toBe(1);
  });

  it('comes back the same from its plan, as it is remembered', () => {
    const l = lobby(botsPlan(1));
    for (const team of [1, 3, 6]) l.turn(team, false);
    l.pickBot(4, 0, 'healer');
    const again = lobby(JSON.parse(JSON.stringify(l.plan)) as LobbyPlan);
    expect(again.plan).toEqual(l.plan);
    expect(again.teams).toEqual(l.teams);
  });

  it('keeps its rules whatever people and the host do', () => {
    const random = seededRandom(1);
    const pick = (n: number) => Math.floor(random() * n);
    const l = lobby(FIRST_PLAN);
    for (let i = 0; i < 5000; i++) {
      const someone = l.people[pick(l.people.length)];
      const action = pick(20);
      if (action === 0) l.change(botsPlan(TEAM_SIZES[pick(3)], 2 + pick(1)));
      else if (action < 5) l.join({ team: 0 }, pick(10));
      else if (action < 8 && someone) l.leave(someone);
      else if (action < 11 && someone) l.move(someone, pick(10));
      else l.turn(1 + pick(l.teamCount), pick(3) === 0);
      const { teamSize, bots } = l.plan;
      expect(l.teams).toHaveLength(teamsOf(teamSize));
      expect(l.teams.filter((size) => size > 0).length).toBeGreaterThanOrEqual(2);
      l.teams.forEach((size, n) => {
        expect([0, teamSize]).toContain(size);
        expect(bots[n].length + l.peopleIn(n + 1).length).toBe(size);
      });
      for (const p of l.people) expect(p.team >= 1 && p.team <= l.teamCount).toBe(true);
    }
  });
});

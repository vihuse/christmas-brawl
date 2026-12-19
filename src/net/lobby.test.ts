import { describe, expect, it } from 'vitest';
import { Lobby, randomBots, type LobbyPlan } from './lobby';

const lobby = (plan: LobbyPlan, people = 1) => {
  const l = new Lobby<{ team: number }>(plan);
  for (let i = 0; i < people; i++) l.join({ team: 0 });
  return l;
};
const FFA: LobbyPlan = { places: 4, teamSize: 1, bots: randomBots([0, 1, 1, 1]) };

describe('Lobby', () => {
  it('adds and removes bots in a free-for-all, between 2 and 8 players', () => {
    const l = lobby(FFA);
    l.remove(2);
    expect(l.plan).toEqual({ places: 3, teamSize: 1, bots: randomBots([0, 1, 1]) });
    for (let i = 0; i < 9; i++) l.add(l.teamCount + 1);
    expect(l.teams).toEqual(Array(8).fill(1));
    expect(l.mayGrow).toBe(false);
    for (let i = 0; i < 9; i++) l.remove(2);
    // The place stays, for a bot or a friend.
    expect(l.plan).toEqual({ places: 2, teamSize: 1, bots: randomBots([0, 0]) });
    expect(l.canStart).toBe(false);
    l.add(2);
    expect(l.canStart).toBe(true);
  });

  it('keeps the switches for boxes and meteors while the teams change, and gives them to the match', () => {
    const l = lobby({ ...FFA, boxes: true, meteors: false });
    l.change(l.resized(2));
    l.add(3);
    expect(l.plan).toMatchObject({ teamSize: 2, places: 6, boxes: true, meteors: false });
    l.change({ ...l.plan, boxes: false, meteors: true });
    expect(l.game).toMatchObject({ teams: [2, 2, 2], boxes: false, meteors: true });
  });

  it('adds and removes whole teams, never one with people and never the second last', () => {
    const l = lobby({ places: 4, teamSize: 2, bots: randomBots([1, 2]) });
    l.remove(2);
    expect(l.teamCount).toBe(2);
    l.add(3);
    expect(l.plan).toEqual({ places: 6, teamSize: 2, bots: randomBots([1, 2, 2]) });
    l.remove(1);
    expect(l.teamCount).toBe(3);
    l.move(l.people[0], 3);
    l.remove(1);
    expect(l.people[0].team).toBe(2);
    expect(l.plan).toEqual({ places: 4, teamSize: 2, bots: randomBots([2, 1]) });
    expect(lobby({ places: 6, teamSize: 3, bots: randomBots([2, 3]) }).mayGrow).toBe(false);
  });

  it('keeps teams equal whoever comes, moves and goes', () => {
    const l = lobby({ places: 4, teamSize: 2, bots: randomBots([0, 0]) });
    expect(l.teams).toEqual([2, 2]);
    for (let i = 0; i < 4; i++) l.join({ team: 0 });
    // The fifth friend opens a new team, with a bot.
    expect(l.teams).toEqual([2, 2, 2]);
    expect(l.plan.bots).toEqual(randomBots([0, 0, 1]));
    l.move(l.people[0], 3);
    expect(l.plan.bots).toEqual(randomBots([1, 0, 0]));
    l.leave(l.people[2]);
    expect(l.teams).toEqual([2, 2, 2]);
  });

  it('moves the teams after a missing one up, with their people', () => {
    const l = lobby(FFA, 4);
    l.leave(l.people[1]);
    expect(l.people.map((p) => p.team)).toEqual([1, 2, 3]);
    expect(l.plan.places).toBe(3);
  });

  it('gives a friend the place of a bot, and back', () => {
    const l = lobby(FFA, 2);
    expect(l.plan.bots).toEqual(randomBots([0, 0, 1, 1]));
    l.leave(l.people[1]);
    expect(l.plan.bots).toEqual(randomBots([0, 1, 1, 1]));
  });

  it('keeps what the host chose for the bots while others come, move and go', () => {
    const l = lobby({ places: 4, teamSize: 2, bots: randomBots([1, 2]) });
    l.pickBot(1, 0, 'archer');
    l.pickBot(2, 1, 'tank');
    l.add(3);
    expect(l.plan.bots).toEqual([['archer'], ['random', 'tank'], ['random', 'random']]);
    l.move(l.people[0], 2);
    expect(l.plan.bots).toEqual([['archer', 'tank'], ['random'], ['random', 'random']]);
    // Whoever is there no more cannot be picked for.
    l.pickBot(2, 1, 'tank');
    l.pickBot(9, 0, 'tank');
    expect(l.plan.bots[1]).toEqual(['random']);
  });

  it('keeps everyone when the size of the teams changes, and fills up with bots', () => {
    const l = lobby(FFA, 2);
    expect(l.change(l.resized(2))).toBe(true);
    expect(l.people.map((p) => p.team)).toEqual([1, 1]);
    expect(l.plan.bots).toEqual(randomBots([0, 2]));
    l.change(l.resized(3));
    expect(l.plan.bots).toEqual(randomBots([1, 3]));
    l.change(l.resized(1));
    expect(l.teams).toEqual(Array(6).fill(1));
    const full = lobby({ places: 8, teamSize: 1, bots: randomBots(Array(8).fill(0)) }, 8);
    expect(full.change(full.resized(3))).toBe(false);
  });
});

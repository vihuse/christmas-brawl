// Who plays where before a match. The room on the server and the game against bots without a
// server use the same rules.
//  - The places of a kind of match are always the same: 8 for everyone against everyone, 4 teams
//    of 2, or 2 teams of 3. No team ever gets another number.
//  - A team is on or off. In one that is on, bots fill every place without a person. For everyone
//    against everyone each place is a team of 1.
//  - A team with a person in it plays, also one that the host turned off. It is off again once they are gone.
//  - At least two teams play.
import { extrasOf, FIRST_EXTRAS, teamsOf, type Extras, type TeamList, type TeamSize } from '../data/modes';
import type { ChampionPick } from '../data/picks';
import type { Team } from '../sim/unit';

/** What the host decides, as plain data. */
export interface LobbyPlan extends Extras {
  teamSize: TeamSize;
  /** The teams without bots. Nobody plays there until a person comes. */
  off: Team[];
  /** What each bot plays, for each team. Random where nothing is said. */
  bots: ChampionPick[][];
}

/** Bots in the first so many teams, or in all, with random champions. */
export function botsPlan(teamSize: TeamSize, teams = teamsOf(teamSize), extras = FIRST_EXTRAS): LobbyPlan {
  const off = Array.from({ length: teamsOf(teamSize) - teams }, (_, i) => teams + 1 + i);
  return { teamSize, off, bots: [], ...extras };
}

/** The first time: a free-for-all, full of bots. */
export const FIRST_PLAN = botsPlan(1);

export class Lobby<M extends { team: Team }> {
  private teamSize: TeamSize = 1;
  private readonly off = new Set<Team>();
  private bots: ChampionPick[][] = [];
  private extras: Extras = {};

  /** @param people who have their places already, such as from the server */
  constructor(plan: LobbyPlan = FIRST_PLAN, readonly people: M[] = []) {
    this.take(plan);
  }

  get plan(): LobbyPlan {
    return { teamSize: this.teamSize, off: [...this.off].sort(), bots: this.bots.map((picks) => [...picks]), ...this.extras };
  }

  /** The match that would start now. */
  get game(): TeamList & Extras {
    return { ...this.extras, teams: this.teams, bots: this.plan.bots };
  }

  get teamCount(): number {
    return teamsOf(this.teamSize);
  }

  /** Fighters in each team if the match starts now. 0 for one that is off. */
  get teams(): number[] {
    return this.numbers.map((team) => (this.isOn(team) ? this.teamSize : 0));
  }

  /** Whether everyone who may come has come. */
  get isFull(): boolean {
    return this.people.length >= this.teamCount * this.teamSize;
  }

  isOn(team: Team): boolean {
    return !this.off.has(team) || this.peopleIn(team).length > 0;
  }
  peopleIn(team: Team): M[] {
    return this.people.filter((p) => p.team === team);
  }
  /** What the bots of a team play. */
  picksIn(team: Team): readonly ChampionPick[] {
    return this.bots[team - 1] ?? [];
  }

  /**
   * Finds a place: in the team asked for, else beside the host if there are teams, else one that is off,
   * else that of the first bot. The first person takes a place that is on.
   * @param host the team of the host, or 0
   * @returns false if people have taken every place
   */
  join(person: M, wanted: Team = 0, host: Team = 0): boolean {
    const isOff = (team: Team) => !this.isOn(team);
    const first = this.people.length ? undefined : this.numbers.find((team) => this.isOn(team));
    const asked = [wanted, host].find((t) => this.hasRoom(t));
    const team = asked ?? (first ?? this.numbers.find(isOff) ?? this.numbers.find((t) => this.hasRoom(t)));
    if (!team) return false;
    person.team = team;
    this.people.push(person);
    this.tidy();
    return true;
  }

  leave(person: M): void {
    const at = this.people.indexOf(person);
    if (at < 0) return;
    this.people.splice(at, 1);
    // A bot has to take the place if the match needs it.
    if (this.playing < 2) this.off.delete(person.team);
    this.tidy();
  }

  /** To another team, unless people fill it. A bot there changes places. */
  move(person: M, team: Team): boolean {
    if (team === person.team || !this.hasRoom(team)) return false;
    const bot = this.bots[team - 1].pop();
    if (bot) this.bots[person.team - 1].push(bot);
    person.team = team;
    this.tidy();
    return true;
  }

  /** Whether the host may turn it off: not with a person in it, and two teams always play. */
  mayTurnOff(team: Team): boolean {
    return this.isOn(team) && this.peopleIn(team).length === 0 && this.playing > 2;
  }

  /** Fills a team with bots, or takes them all out. */
  turn(team: Team, on: boolean): void {
    if (on) this.off.delete(team);
    else if (this.mayTurnOff(team)) this.off.add(team);
    this.tidy();
  }

  /** Random in place of every champion that bots may not have. */
  dropPicks(may: (pick: ChampionPick) => boolean): void {
    this.bots = this.bots.map((picks) => picks.map((pick) => (may(pick) ? pick : 'random')));
  }

  /** What one bot plays. @param nth of its team, from 0 */
  pickBot(team: Team, nth: number, champion: ChampionPick): void {
    if (nth < this.picksIn(team).length) this.bots[team - 1][nth] = champion;
  }

  /**
   * Takes what the host wants.
   * @returns false if not everyone fits; nothing changes then
   */
  change(plan: LobbyPlan): boolean {
    if (this.people.length > teamsOf(plan.teamSize) * plan.teamSize) return false;
    // Teams of another size: everyone anew, friends together.
    if (plan.teamSize !== this.teamSize) this.people.forEach((p, i) => (p.team = Math.floor(i / plan.teamSize) + 1));
    this.take(plan);
    return true;
  }

  private take({ teamSize, off, bots, ...extras }: LobbyPlan): void {
    this.teamSize = teamSize;
    this.off.clear();
    for (const team of off) this.off.add(team);
    this.bots = bots.map((picks) => [...picks]);
    this.extras = extrasOf(extras);
    this.tidy();
  }

  /** All teams, from 1. */
  private get numbers(): Team[] {
    return Array.from({ length: this.teamCount }, (_, i) => i + 1);
  }
  private get playing(): number {
    return this.numbers.filter((team) => this.isOn(team)).length;
  }
  private hasRoom(team: Team): boolean {
    return team >= 1 && team <= this.teamCount && this.peopleIn(team).length < this.teamSize;
  }

  /** Makes the rules at the top true again after a change. */
  private tidy(): void {
    for (const team of this.numbers) if (this.playing < 2 && !this.isOn(team)) this.off.delete(team);
    this.bots = this.numbers.map((team) => {
      const count = this.isOn(team) ? this.teamSize - this.peopleIn(team).length : 0;
      return [...this.picksIn(team), ...Array<ChampionPick>(count).fill('random')].slice(0, count);
    });
  }
}

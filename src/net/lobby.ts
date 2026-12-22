// Who plays where before a match. The room on the server and the game against bots without a
// server use the same rules.
//  - Everyone against everyone: each place has a person, a bot or nobody. An empty place is left
//    out of the match, and from the third on it disappears.
//  - Teams of 2 or 3: bots fill every place without a person, so teams always have the same size.
//    Whole teams come and go.
import { FIRST_EXTRAS, extrasOf, fitSetup, fullTeams, isSetup, MOST_PLACES, type Extras, type Setup, type TeamList, type TeamSize } from '../data/modes';
import type { ChampionPick } from '../data/picks';
import type { Team } from '../sim/unit';

/** What the host decides, as plain data. `bots` has what each bot plays, for each team. */
export interface LobbyPlan extends Setup, Extras {
  bots: ChampionPick[][];
}

/** This many bots in each team, with random champions. */
export const randomBots = (counts: readonly number[]): ChampionPick[][] => counts.map((n) => Array<ChampionPick>(n).fill('random'));

/** The first time: a free-for-all of 4 with bots. */
export const FIRST_PLAN: LobbyPlan = { places: 4, teamSize: 1, bots: randomBots([0, 1, 1, 1]), ...FIRST_EXTRAS };

export class Lobby<M extends { team: Team }> {
  private setup: Setup;
  private bots: ChampionPick[][];
  private extras: Extras;

  /** Takes a plan and people that fit together already, such as from the server. */
  constructor({ places, teamSize, bots, ...extras }: LobbyPlan = { places: 4, teamSize: 1, bots: [[], [], [], []] }, readonly people: M[] = []) {
    this.setup = { places, teamSize };
    this.extras = extrasOf(extras);
    this.bots = bots.map((picks) => [...picks]);
  }

  get plan(): LobbyPlan {
    return { ...this.setup, ...this.extras, bots: this.bots.map((picks) => [...picks]) };
  }

  /** The match that would start now. */
  get game(): TeamList & Extras {
    return { ...this.extras, teams: this.teams, bots: this.plan.bots };
  }

  get teamCount(): number {
    return this.bots.length;
  }

  peopleIn(team: Team): M[] {
    return this.people.filter((p) => p.team === team);
  }
  botsIn(team: Team): number {
    return this.picksIn(team).length;
  }
  /** What the bots of a team play. */
  picksIn(team: Team): readonly ChampionPick[] {
    return this.bots[team - 1] ?? [];
  }
  /** Empty places, for a person or a bot. */
  emptyIn(team: Team): number {
    return team > this.teamCount ? 0 : this.setup.teamSize - this.peopleIn(team).length - this.botsIn(team);
  }

  /** Fighters in each team if the match starts now. */
  get teams(): number[] {
    return this.bots.map((bots, i) => bots.length + this.peopleIn(i + 1).length);
  }

  /** A match needs two teams with someone in them. */
  get canStart(): boolean {
    return this.teams.filter((size) => size > 0).length >= 2;
  }

  /** Whether there is room for one more team. */
  get mayGrow(): boolean {
    return (this.teamCount + 1) * this.setup.teamSize <= MOST_PLACES;
  }

  /** Every place is taken, and bots are among them. Then bots also take the places of those who go. */
  private get filled(): boolean {
    return this.bots.some((picks) => picks.length > 0) && this.bots.every((_, i) => this.emptyIn(i + 1) === 0);
  }

  /**
   * Finds a place: the one asked for, else the first empty one, else that of a bot,
   * else in a new team. Friends fill
   * a team before the next one, so two of them play together against bots.
   * @returns false if people have taken every place
   */
  join(person: M, wanted: Team = 0): boolean {
    const all = this.bots.map((_, i) => i + 1);
    if (all.includes(wanted)) all.unshift(wanted);
    const team = all.find((t) => this.emptyIn(t) > 0) ?? all.find((t) => this.botsIn(t) > 0);
    if (!team && !this.mayGrow) return false;
    if (!team) this.setBots([...this.bots, []]);
    else if (this.emptyIn(team) === 0) this.bots[team - 1].pop();
    person.team = team ?? this.teamCount;
    this.people.push(person);
    this.tidy();
    return true;
  }

  leave(person: M): void {
    const at = this.people.indexOf(person);
    if (at < 0) return;
    const { filled } = this;
    this.people.splice(at, 1);
    if (filled) this.bots[person.team - 1].push('random');
    this.tidy();
  }

  /** To another team, if it has an empty place or a bot, which then changes places. */
  move(person: M, team: Team): boolean {
    if (team === person.team || team < 1 || team > this.teamCount) return false;
    if (this.emptyIn(team) === 0) {
      const bot = this.bots[team - 1].pop();
      if (!bot) return false;
      this.bots[person.team - 1].push(bot);
    }
    person.team = team;
    this.tidy();
    return true;
  }

  /** A bot in an empty place, or a new team of bots after the last one. */
  add(team: Team): void {
    if (this.emptyIn(team) > 0) this.bots[team - 1].push('random');
    else if (team === this.teamCount + 1 && this.mayGrow) this.setBots([...this.bots, ...randomBots([this.setup.teamSize])]);
  }

  /** What one bot plays. @param nth of its team, from 0 */
  pickBot(team: Team, nth: number, champion: ChampionPick): void {
    if (nth < this.botsIn(team)) this.bots[team - 1][nth] = champion;
  }

  /** Whether `remove` does something: never to people, and two teams always stay. */
  mayRemove(team: Team): boolean {
    if (this.botsIn(team) === 0) return false;
    return this.setup.teamSize === 1 || (this.teamCount > 2 && this.peopleIn(team).length === 0);
  }

  /** Takes out a bot that plays for itself, or a whole team of bots. */
  remove(team: Team): void {
    if (!this.mayRemove(team)) return;
    if (this.setup.teamSize === 1) this.bots[team - 1].pop();
    else this.removeTeam(team);
    this.tidy();
  }

  /**
   * Takes what the host wants, as far as everyone still fits.
   * @returns false if the people do not fit; nothing changes then
   */
  change({ places, teamSize, bots, ...extras }: LobbyPlan): boolean {
    if (!isSetup({ places, teamSize }) || places < this.people.length) return false;
    this.extras = extrasOf(extras);
    const before = this.setup;
    this.setup = { places, teamSize };
    this.bots = fullTeams(this.setup).map(() => []);
    // Teams of another size: everyone anew, friends together. Otherwise only who lost their team.
    const homeless = this.people.filter((p) => teamSize !== before.teamSize || p.team > this.teamCount);
    for (const p of homeless) p.team = 0;
    for (const p of homeless) p.team = this.bots.findIndex((_, i) => this.emptyIn(i + 1) > 0) + 1;
    this.bots = this.bots.map((_, i) => (bots[i] ?? []).slice(0, this.emptyIn(i + 1)));
    this.tidy();
    return true;
  }

  /** As many fighters in teams of another size, or a few more to fill them. */
  resized(teamSize: TeamSize): LobbyPlan {
    const fighters = this.teams.reduce((a, b) => a + b, 0);
    const next = fitSetup(teamSize, fighters);
    return { ...next, ...this.extras, bots: randomBots(fullTeams(next)) };
  }

  /** Makes the rules at the top true again after a change. */
  private tidy(): void {
    // Before the first person is in, their place is the empty one.
    if (!this.people.length) return;
    const { teamSize } = this.setup;
    if (teamSize > 1) {
      this.bots = this.bots.map((picks, i) => {
        const count = teamSize - this.peopleIn(i + 1).length;
        return [...picks, ...Array<ChampionPick>(teamSize).fill('random')].slice(0, count);
      });
    }
    for (let team = this.teamCount; team >= 1 && this.teamCount > 2; team--) {
      if (this.teams[team - 1] === 0) this.removeTeam(team);
    }
  }

  /** The teams after it move up. */
  private removeTeam(team: Team): void {
    this.setBots(this.bots.filter((_, i) => i !== team - 1));
    for (const p of this.people) if (p.team > team) p.team--;
  }

  private setBots(bots: ChampionPick[][]): void {
    this.bots = bots;
    this.setup = { ...this.setup, places: bots.length * this.setup.teamSize };
  }
}

// Who plays where before a match: teams with people, bots and empty places. The room on the
// server and the game against bots without a server use the same rules. An empty place is left
// out of the match.
import { fitSetup, fullTeams, isSetup, type Setup } from '../data/modes';
import type { Team } from '../sim/unit';

/** What the host decides, as plain data. `bots` is how many there are in each team. */
export interface LobbyPlan extends Setup {
  bots: number[];
}

/** The first time: a free-for-all of 4 with bots. */
export const FIRST_PLAN: LobbyPlan = { places: 4, teamSize: 1, bots: [0, 1, 1, 1] };

export class Lobby<M extends { team: Team }> {
  private setup: Setup;
  private bots: number[];

  /** Takes a plan and people that fit together already, such as from the server. */
  constructor({ places, teamSize, bots }: LobbyPlan = { places: 4, teamSize: 1, bots: [0, 0, 0, 0] }, readonly people: M[] = []) {
    this.setup = { places, teamSize };
    this.bots = [...bots];
  }

  get plan(): LobbyPlan {
    return { ...this.setup, bots: [...this.bots] };
  }

  get teamCount(): number {
    return this.bots.length;
  }

  peopleIn(team: Team): M[] {
    return this.people.filter((p) => p.team === team);
  }
  botsIn(team: Team): number {
    return this.bots[team - 1] ?? 0;
  }
  /** Empty places, for a person or a bot. */
  emptyIn(team: Team): number {
    return team > this.teamCount ? 0 : this.setup.teamSize - this.peopleIn(team).length - this.botsIn(team);
  }

  /** Fighters in each team if the match starts now. */
  get teams(): number[] {
    return this.bots.map((bots, i) => bots + this.peopleIn(i + 1).length);
  }

  /** A match needs two teams with someone in them. */
  get ready(): boolean {
    return this.teams.filter((size) => size > 0).length >= 2;
  }

  /** Every place is taken, and bots are among them. Then bots also take the places of those who go. */
  private get filled(): boolean {
    return this.bots.some((n) => n > 0) && this.bots.every((_, i) => this.emptyIn(i + 1) === 0);
  }

  /**
   * Finds a place: the one asked for, else the first empty one, else that of a bot. Friends fill
   * a team before the next one, so two of them play together against bots.
   * @returns false if people have taken every place
   */
  join(person: M, wanted: Team = 0): boolean {
    const all = this.bots.map((_, i) => i + 1);
    if (all.includes(wanted)) all.unshift(wanted);
    const team = all.find((t) => this.emptyIn(t) > 0) ?? all.find((t) => this.botsIn(t) > 0);
    if (!team) return false;
    if (this.emptyIn(team) === 0) this.bots[team - 1]--;
    person.team = team;
    this.people.push(person);
    return true;
  }

  leave(person: M): void {
    const at = this.people.indexOf(person);
    if (at < 0) return;
    const { filled } = this;
    this.people.splice(at, 1);
    if (filled) this.bots[person.team - 1]++;
  }

  /** To another team, if it has an empty place or a bot, which then changes places. */
  move(person: M, team: Team): boolean {
    if (team === person.team || team < 1 || team > this.teamCount) return false;
    if (this.emptyIn(team) === 0) {
      if (this.botsIn(team) === 0) return false;
      this.bots[team - 1]--;
      this.bots[person.team - 1]++;
    }
    person.team = team;
    return true;
  }

  /**
   * Takes what the host wants, as far as everyone still fits.
   * @returns false if the people do not fit; nothing changes then
   */
  change({ places, teamSize, bots }: LobbyPlan): boolean {
    if (!isSetup({ places, teamSize }) || places < this.people.length) return false;
    const before = this.setup;
    this.setup = { places, teamSize };
    this.bots = fullTeams(this.setup).map(() => 0);
    // Teams of another size: everyone anew, friends together. Otherwise only who lost their team.
    const homeless = this.people.filter((p) => teamSize !== before.teamSize || p.team > this.teamCount);
    for (const p of homeless) p.team = 0;
    for (const p of homeless) p.team = this.bots.findIndex((_, i) => this.emptyIn(i + 1) > 0) + 1;
    this.bots = this.bots.map((_, i) => Math.max(0, Math.min(bots[i] ?? 0, this.emptyIn(i + 1))));
    return true;
  }

  /** Puts a bot in every empty place, or takes all of them out. */
  fill(on: boolean): LobbyPlan {
    const bots = this.bots.map((n, i) => (on ? n + this.emptyIn(i + 1) : 0));
    return { ...this.setup, bots };
  }

  /** The same with one bot more or fewer in a team. */
  withBot(team: Team, change: 1 | -1): LobbyPlan {
    const { plan } = this;
    plan.bots[team - 1] += change;
    return plan;
  }

  /** The same for another setup. Bots still take every place if they did before. */
  resized(setup: Partial<Setup>): LobbyPlan {
    const next = fitSetup(setup.teamSize ?? this.setup.teamSize, Math.max(setup.places ?? this.setup.places, this.people.length));
    const teams = fullTeams(next);
    const bots = teams.map((size, i) => (this.filled ? size : next.teamSize === this.setup.teamSize ? this.botsIn(i + 1) : 0));
    return { ...next, bots };
  }
}

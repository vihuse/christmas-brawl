// Who did what in a match: kills, deaths, assists, damage and healing. The World tells it what
// happens; nothing here changes the match. A skeleton counts for its owner, and nothing done to one counts.
import { BEST, CREDIT_TIME } from '../data/rules';
import type { Team, Unit } from './unit';

export interface Score {
  kills: number;
  deaths: number;
  assists: number;
  /** HP that enemy players really lost: no shields, and nothing beyond their last HP. */
  damage: number;
  /** HP that the own circle or a box gave, to this player or to mates. Not what comes back by itself outside combat. */
  healing: number;
}

export const newScore = (): Score => ({ kills: 0, deaths: 0, assists: 0, damage: 0, healing: 0 });

/** To find the best of a match. */
export const points = ({ kills, assists, damage, healing }: Score): number => kills * BEST.kill + assists * BEST.assist + damage + healing;

export class Scores {
  /** By unit id, for each player. */
  readonly list: readonly Score[];
  private time = 0;
  /** For each player, when each enemy player last hurt them, by unit id. The latest is the last entry. */
  private readonly hurt: readonly Map<number, number>[];
  private readonly teams: readonly Team[];
  private readonly everyoneAlone: boolean;

  constructor(players: readonly Unit[]) {
    this.list = players.map(newScore);
    this.hurt = players.map(() => new Map());
    this.teams = players.map((u) => u.team);
    this.everyoneAlone = new Set(this.teams).size === players.length;
  }

  step(dt: number): void {
    this.time += dt;
  }

  /** @param lost the HP that it really lost */
  damaged(target: Unit, lost: number, from?: Unit): void {
    if (!from || lost <= 0 || !target.kind.player || from.team === target.team) return;
    const by = this.playerOf(from);
    if (by === null) return;
    this.list[by].damage += lost;
    const hurt = this.hurt[target.id];
    hurt.delete(by);
    hurt.set(by, this.time);
  }

  healed(hp: number, from?: Unit): void {
    const by = from ? this.playerOf(from) : null;
    if (by !== null && hp > 0) this.list[by].healing += hp;
  }

  /**
   * It died, of whatever. The last enemy who hurt it a moment ago gets the kill.
   * @returns the id of that player, if there is one
   */
  fell(unit: Unit): number | undefined {
    if (!unit.kind.player) return undefined;
    this.list[unit.id].deaths++;
    const hurt = this.hurt[unit.id];
    const recent = [...hurt].filter(([, at]) => this.time - at <= CREDIT_TIME + 1e-6).map(([id]) => id);
    hurt.clear();
    const killer = recent.pop();
    if (killer === undefined) return undefined;
    this.list[killer].kills++;
    for (const id of recent) if (this.everyoneAlone || this.teams[id] === this.teams[killer]) this.list[id].assists++;
    return killer;
  }

  /** The player that a unit counts for. Null for one that belongs to nobody. */
  private playerOf(unit: Unit): number | null {
    return unit.kind.player ? unit.id : unit.owner;
  }
}

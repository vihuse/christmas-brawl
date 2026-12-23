import type { Score } from '../sim/scores';
import './scoreLine.css';

/** Two boxes at the top during a match: my kills, deaths and assists on the right, and how many are left in the middle. */
export class ScoreLine {
  private readonly el = document.createElement('div');
  private readonly others = document.createElement('div');
  private shown = '';

  constructor(parent: HTMLElement, topMiddle: HTMLElement) {
    this.el.className = 'score-line';
    this.others.className = 'teams-left';
    this.el.hidden = this.others.hidden = true;
    parent.append(this.el);
    topMiddle.append(this.others);
  }

  /**
   * @param score null outside a match
   * @param inTeams without teams nobody comes back, so deaths are left out
   */
  update(score: Score | null, left: number, inTeams: boolean): void {
    const next = score ? `${score.kills} ${score.deaths} ${score.assists} ${left} ${inTeams}` : '';
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = this.others.hidden = !score;
    if (!score) return;
    const { kills, deaths, assists } = score;
    this.el.innerHTML = inTeams ? `<small>K/D/A</small> <b>${kills}/${deaths}/${assists}</b>` : `<small>K/A</small> <b>${kills}/${assists}</b>`;
    const who = inTeams ? 'team' : 'player';
    this.others.innerHTML = `<b>${left}</b> ${who}${left === 1 ? '' : 's'} left`;
  }
}

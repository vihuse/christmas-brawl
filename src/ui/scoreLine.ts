import type { Score } from '../sim/scores';
import './scoreLine.css';

/** The line at the top during a match: my kills, deaths and assists, and how many are left. */
export class ScoreLine {
  private readonly el = document.createElement('div');
  private shown = '';

  constructor(parent: HTMLElement) {
    this.el.className = 'score-line';
    this.el.hidden = true;
    parent.append(this.el);
  }

  /**
   * @param score null outside a match
   * @param inTeams without teams nobody comes back, so deaths are left out
   */
  update(score: Score | null, left: number, inTeams: boolean): void {
    const next = score ? `${score.kills} ${score.deaths} ${score.assists} ${left} ${inTeams}` : '';
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = !score;
    if (!score) return;
    const { kills, deaths, assists } = score;
    const mine = inTeams ? `<small>K/D/A</small> <b>${kills}/${deaths}/${assists}</b>` : `<small>K/A</small> <b>${kills}/${assists}</b>`;
    const who = inTeams ? 'team' : 'player';
    this.el.innerHTML = `<span>${mine}</span><span><b>${left}</b> <small>${who}${left === 1 ? '' : 's'} left</small></span>`;
  }
}

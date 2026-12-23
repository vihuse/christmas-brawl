import type { Score } from '../sim/scores';
import './scoreLine.css';

const PEOPLE = '<svg viewBox="0 0 24 16"><circle cx="8.5" cy="4" r="3.5"/><path d="M1.5 15.5a7 6.5 0 0 1 14 0zM17.2 15.5a9 8 0 0 0-3-6.2 5 5.5 0 0 1 8.3 6.2z"/><circle cx="16.8" cy="5" r="2.8"/></svg>';

/** Two boxes at the top during a match: my kills, deaths and assists on the right, and on the left, beside the settings button, how many are left. */
export class ScoreLine {
  private readonly el = document.createElement('div');
  private readonly others = document.createElement('div');
  private shown = '';

  constructor(parent: HTMLElement) {
    this.el.className = 'score-line';
    this.others.className = 'teams-left';
    this.el.hidden = this.others.hidden = true;
    parent.append(this.el, this.others);
  }

  /**
   * @param score null outside a match
   * @param left how many teams still fight, or players without teams
   * @param started how many there were at the start
   * @param inTeams without teams nobody comes back, so deaths are left out
   */
  update(score: Score | null, left: number, started: number, inTeams: boolean): void {
    const next = score ? `${score.kills} ${score.deaths} ${score.assists} ${left} ${started} ${inTeams}` : '';
    if (next === this.shown) return;
    this.shown = next;
    this.el.hidden = this.others.hidden = !score;
    if (!score) return;
    const { kills, deaths, assists } = score;
    this.el.innerHTML = inTeams ? `<small>K/D/A</small> <b>${kills}/${deaths}/${assists}</b>` : `<small>K/A</small> <b>${kills}/${assists}</b>`;
    this.others.innerHTML = `${PEOPLE}<b>${left}</b>/${started}`;
  }
}

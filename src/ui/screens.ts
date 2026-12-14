import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MODES, type ModeDef, type ModeKey } from '../data/modes';
import { teamColor } from '../render/teamColors';
import { championCard } from './championCard';
import './screens.css';

export type Portraits = Record<ChampionKey, string>;

const MODE_KEYS = Object.keys(MODES) as ModeKey[];
const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** One dot per fighter, grouped by team, in the colours they have in the match. */
function dots({ teams }: ModeDef): string {
  return teams
    .map((size, i) => `<span>${`<i style="background:${css(teamColor(i + 1, 1))}"></i>`.repeat(size)}</span>`)
    .join('');
}

/** Keeps a number and its unit on the same line. */
const keepUnits = (text: string) => text.replace(/(\d) (?=s\b|dmg|hits)/g, '$1&nbsp;');

/**
 * Everything around a match: pick a mode, pick a champion, see the result.
 * One screen at a time, made of big buttons. Shows things and reports taps;
 * what happens next is up to the Game.
 */
export class Screens {
  private readonly el = document.createElement('div');

  constructor(overlay: HTMLElement, private readonly portraits: Portraits) {
    this.el.className = 'screen';
    this.el.hidden = true;
    overlay.append(this.el);
  }

  hide(): void {
    this.el.hidden = true;
    this.el.replaceChildren();
  }

  modes(onPick: (mode: ModeKey) => void): void {
    const cards = MODE_KEYS.map((key) => {
      const mode = MODES[key];
      return `<button class="card mode"><b>${mode.name}</b><div class="dots">${dots(mode)}</div><p>${mode.about}</p></button>`;
    });
    this.show(`<h1>Christmas Brawl</h1><div class="cards">${cards.join('')}</div>`);
    this.onTap('.card', (i) => onPick(MODE_KEYS[i]));
  }

  champions(mode: ModeKey, onPick: (champion: ChampionKey) => void, onBack: () => void): void {
    const cards = CHAMPION_KEYS.map((key) => {
      const { name, stats, special } = championCard(CHAMPIONS[key]);
      const rows = stats.map(([label, value]) => `<tr><th>${label}</th><td>${keepUnits(value)}</td></tr>`).join('');
      return `<button class="card champion">
        <img src="${this.portraits[key]}" alt="" draggable="false">
        <div><b>${name}</b><table>${rows}</table>${special ? `<p><em>Special:</em> ${keepUnits(special)}</p>` : ''}</div>
      </button>`;
    });
    this.show(`<header><button class="back">‹ Back</button><h2>${MODES[mode].name}: pick your champion</h2></header>
      <div class="cards">${cards.join('')}</div>`);
    this.onTap('.card', (i) => onPick(CHAMPION_KEYS[i]));
    this.onTap('.back', onBack);
  }

  /** @param title such as "Victory" */
  result(title: string, detail: string, onRematch: () => void, onBack: () => void): void {
    this.show(`<h1>${title}</h1><p class="detail">${detail}</p>
      <div class="choices"><button class="main">Rematch</button><button class="back">Back</button></div>`);
    this.el.classList.add('over-match');
    this.onTap('.main', onRematch);
    this.onTap('.back', onBack);
  }

  private show(html: string): void {
    this.el.className = 'screen';
    this.el.innerHTML = html;
    this.el.hidden = false;
  }

  private onTap(selector: string, act: (index: number) => void): void {
    this.el.querySelectorAll(selector).forEach((b, i) => b.addEventListener('click', () => act(i)));
  }
}

import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MODES, type ModeDef, type ModeKey } from '../data/modes';
import { NAME, type RoomMessage } from '../net/messages';
import { teamColor } from '../render/teamColors';
import type { Team } from '../sim/unit';
import { championCard } from './championCard';
import './screens.css';

export type Portraits = Record<ChampionKey, string>;

/** What the room screen can ask for. */
export interface RoomActions {
  mode(mode: ModeKey): void;
  pick(champion: ChampionKey): void;
  team(team: Team): void;
  start(): void;
  share(): void;
  leave(): void;
}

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

  /** @param onFriends opens the screen to play online with friends */
  modes(onPick: (mode: ModeKey) => void, onFriends: () => void): void {
    const cards = MODE_KEYS.map((key) => {
      const mode = MODES[key];
      return `<button class="card mode"><b>${mode.name}</b><div class="dots">${dots(mode)}</div><p>${mode.about}</p></button>`;
    });
    cards.push('<button class="card mode friends"><b>With friends</b><div class="dots"><span><i></i><i></i></span></div><p>Online, in a room with a code</p></button>');
    this.show(`<h1>Christmas Brawl</h1><div class="cards">${cards.join('')}</div><p class="build">${__BUILD__}</p>`);
    this.onTap('.card:not(.friends)', (i) => onPick(MODE_KEYS[i]));
    this.onTap('.friends', onFriends);
  }

  /**
   * Name, then a new room or the code of one. A shared link fills in the code.
   * @param problem shown in red, such as "That room is full"
   */
  friends(name: string, code: string, onGo: (name: string, code: string | null) => void, onBack: () => void, problem = ''): void {
    this.show(`<header><button class="back">‹ Back</button><h2>Play with friends</h2></header>
      <label class="field">Your name <input class="name" maxlength="12" autocomplete="nickname" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${escape(name)}"></label>
      <div class="cards friends-cards">
        ${code ? '' : '<button class="card create"><b>New room</b><p>You get a link to send</p></button>'}
        <div class="card join"><b>${code ? `Room ${escape(code)}` : 'Join a room'}</b>
          <input class="code" maxlength="4" placeholder="CODE" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${escape(code)}" ${code ? 'hidden' : ''}>
          <button class="main go">Join</button></div>
      </div>
      <p class="problem">${escape(problem)}</p>`);
    const field = (selector: string) => this.el.querySelector<HTMLInputElement>(selector)!;
    const go = (asked: string | null) => {
      const typed = field('.name').value.trim() || 'Player';
      if (!NAME.test(typed)) return this.problem('Names use letters, digits, spaces, _ and -.');
      if (asked !== null && !/^[A-Z]{4}$/.test(asked)) return this.problem('A code has 4 letters.');
      onGo(typed, asked);
    };
    this.onTap('.create', () => go(null));
    this.onTap('.go', () => go(field('.code').value.trim().toUpperCase()));
    field('.code').addEventListener('keydown', (e) => e.key === 'Enter' && go(field('.code').value.trim().toUpperCase()));
    this.onTap('.back', onBack);
  }

  /** While the room is not there yet, or gone. */
  waitingRoom(code: string, text: string, onLeave: () => void): void {
    this.show(`<header><button class="back">‹ Leave</button><h2>Room ${escape(code)}</h2></header><p class="detail">${escape(text)}</p>`);
    this.onTap('.back', onLeave);
  }

  /** Who is in the room, in which team and with which champion. Drawn again after every change. */
  room(code: string, room: RoomMessage, act: RoomActions): void {
    const me = room.players.find((p) => p.id === room.you)!;
    const host = room.players.find((p) => p.id === room.host)!;
    const isHost = me === host;
    const mode = MODES[room.mode];
    const places = (key: ModeKey) => MODES[key].teams.reduce((a, b) => a + b, 0);
    const modes = MODE_KEYS.map((key) => {
      const off = !isHost || room.playing || room.players.length > places(key);
      return `<button class="pill${key === room.mode ? ' on' : ''}" ${off ? 'disabled' : ''}>${MODES[key].name}</button>`;
    });
    const teams = mode.teams.map((size, i) => {
      const team = i + 1;
      const inIt = room.players.filter((p) => p.team === team);
      const slots = Array.from({ length: size }, (_, n) => {
        const p = inIt[n];
        if (!p) return '<li class="bot">Bot</li>';
        return `<li${p === me ? ' class="me"' : ''}>${escape(p.name)} <small>${CHAMPIONS[p.champion].name}</small></li>`;
      });
      const color = css(teamColor(team, me.team));
      const join = team !== me.team && inIt.length < size;
      return `<button class="team${join ? ' open' : ''}" style="--team:${color}" ${join ? '' : 'disabled'}><ul>${slots.join('')}</ul></button>`;
    });
    const picks = CHAMPION_KEYS.map(
      (key) => `<button class="pick${key === me.champion ? ' on' : ''}"><img src="${this.portraits[key]}" alt="" draggable="false"><span>${CHAMPIONS[key].name}</span></button>`,
    );
    const start = room.playing
      ? '<p>A match is on. You play in the next one.</p>'
      : isHost
        ? '<button class="main start">Start</button>'
        : `<p>${escape(host.name)} starts the match.</p>`;
    this.show(`<header><button class="back">‹ Leave</button><h2>Room ${escape(code)}</h2></header>
      <div class="pills">${modes.join('')}</div>
      <div class="teams">${teams.join('')}</div>
      <div class="lobby-row"><div class="picks">${picks.join('')}</div>${start}<button class="pill share">Send link</button></div>`);
    this.onTap('.back', act.leave);
    this.onTap('.share', act.share);
    this.onTap('.pills .pill', (i) => act.mode(MODE_KEYS[i]));
    this.el.querySelectorAll('.team').forEach((b, i) => b.addEventListener('click', () => act.team(i + 1)));
    this.onTap('.pick', (i) => act.pick(CHAMPION_KEYS[i]));
    this.onTap('.start', act.start);
  }

  /** Shows a short note on the share button, such as "Link copied". */
  shareNote(text: string): void {
    const button = this.el.querySelector<HTMLButtonElement>('.share');
    if (button) button.textContent = text;
  }

  private problem(text: string): void {
    const p = this.el.querySelector('.problem');
    if (p) p.textContent = text;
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

  /**
   * @param title such as "Victory"
   * @param stats a few lines about the match, and what their Copy button copies
   */
  result(
    title: string,
    detail: string,
    onRematch: (() => void) | null,
    onBack: () => void,
    stats?: { lines: string[]; copy: () => Promise<boolean> },
    labels = { rematch: 'Rematch', back: 'Back' },
  ): void {
    const lines = stats?.lines.length ? stats.lines : null;
    const rematch = onRematch ? `<button class="main">${labels.rematch}</button>` : '';
    this.show(`<h1>${title}</h1><p class="detail">${detail}</p>
      <div class="choices">${rematch}<button class="back">${labels.back}</button></div>
      ${lines ? `<div class="stats"><p>${lines.map(escape).join('<br>')}</p><button class="copy">Copy</button></div>` : ''}`);
    this.el.classList.add('over-match');
    if (onRematch) this.onTap('.main', onRematch);
    this.onTap('.back', onBack);
    if (!stats || !lines) return;
    this.onTap('.copy', async () => {
      const button = this.el.querySelector<HTMLButtonElement>('.copy')!;
      button.textContent = (await stats.copy()) ? 'Copied' : 'Could not copy';
      setTimeout(() => (button.textContent = 'Copy'), 1500);
    });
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

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { placesFor, TEAM_SIZES, type TeamSize } from '../data/modes';
import { Lobby, type LobbyPlan } from '../net/lobby';
import { NAME, type RoomMessage } from '../net/messages';
import { teamColor } from '../render/teamColors';
import type { Team } from '../sim/unit';
import { championCard } from './championCard';
import { matchTime, type SavedMatch } from './lastMatches';
import './screens.css';

export type Portraits = Record<ChampionKey, string>;

/** What the lobby shows: a room on the server, or a game against bots on this device. */
export interface LobbyView extends Omit<RoomMessage, 't'> {
  /** Null without a room. */
  code: string | null;
}

/** What the lobby can ask for. */
export interface LobbyActions {
  plan(plan: LobbyPlan): void;
  champion(): void;
  name(): void;
  team(team: Team): void;
  start(): void;
  /** Back into the match that still runs. */
  comeBack(): void;
  /** Makes a room for friends. */
  invite(): void;
  share(): void;
  leave(): void;
}

export interface MenuActions {
  create(): void;
  join(): void;
  matches(): void;
  /** The room this device was in a moment ago. */
  back?: { code: string; go(): void };
}

export interface ResultView {
  /** Such as "Victory!". */
  title: string;
  detail: string;
  /** Only who may start the next match. */
  rematch: (() => void) | null;
  back: () => void;
  backLabel: string;
  /** A few lines about the match, and what their Copy button copies. */
  stats: { lines: string[]; copy: () => Promise<boolean> };
}

const CHAMPION_KEYS = Object.keys(CHAMPIONS) as ChampionKey[];
const SIZE_NAMES: Record<TeamSize, string> = { 1: 'Free-for-all', 2: 'Teams of 2', 3: 'Teams of 3' };
const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** Keeps a number and its unit on the same line. */
const keepUnits = (text: string) => text.replace(/(\d) (?=s\b|dmg|hits)/g, '$1&nbsp;');

/**
 * Everything around a match: the menu, the lobby, champions, the result.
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

  menu({ create, join, matches, back }: MenuActions): void {
    const again = back ? `<button class="card entry again"><b>Room ${escape(back.code)}</b><p>Back to your friends</p></button>` : '';
    this.show(`<h1>Christmas Brawl</h1>
      <div class="cards">${again}
        <button class="card entry create"><b>Create game</b><p>With bots or friends</p></button>
        <button class="card entry join"><b>Join game</b><p>With the code of a friend</p></button>
      </div>
      <button class="pill matches">Last matches</button><p class="build">${__BUILD__}</p>`);
    this.onTap('.create', create);
    this.onTap('.join', join);
    this.onTap('.matches', matches);
    if (back) this.onTap('.again', back.go);
  }

  /**
   * Asks for a name, and for the code of a room unless it is known.
   * @param code null if only the name is missing
   * @param problem shown in red, such as "That room is full"
   */
  ask(title: string, name: string, code: string | null, onGo: (name: string, code: string) => void, onBack: () => void, problem = ''): void {
    const codeField =
      code === null
        ? ''
        : `<label class="field">Code <input class="code" maxlength="4" placeholder="ABCD" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${escape(code)}"></label>`;
    this.show(`<header><button class="back">‹ Back</button><h2>${escape(title)}</h2></header>
      <div class="fields">
        <label class="field">Your name <input class="name" maxlength="12" autocomplete="nickname" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${escape(name)}"></label>
        ${codeField}<button class="main go">${code === null ? 'OK' : 'Join'}</button>
      </div>
      <p class="problem">${escape(problem)}</p>`);
    const field = (selector: string) => this.el.querySelector<HTMLInputElement>(selector);
    const go = () => {
      const typed = field('.name')!.value.trim() || 'Player';
      const asked = field('.code')?.value.trim().toUpperCase() ?? '';
      if (!NAME.test(typed)) return this.problem('Names use letters, digits, spaces, _ and -.');
      if (code !== null && !/^[A-Z]{4}$/.test(asked)) return this.problem('A code has 4 letters.');
      onGo(typed, asked);
    };
    this.onTap('.go', go);
    this.el.querySelectorAll('input').forEach((input) => input.addEventListener('keydown', (e) => e.key === 'Enter' && go()));
    this.onTap('.back', onBack);
  }

  /** While the room is not there yet, or gone. */
  waitingRoom(code: string, text: string, onLeave: () => void): void {
    this.show(`<header><button class="back">‹ Leave</button><h2>Room ${escape(code)}</h2></header><p class="detail">${escape(text)}</p>`);
    this.onTap('.back', onLeave);
  }

  /** Who plays, in which team and with which champion. Drawn again after every change. */
  lobby(view: LobbyView, act: LobbyActions): void {
    const { code, plan, players, you, host, busy, canReturn } = view;
    const lobby = new Lobby(plan, players.map((p) => ({ ...p })));
    const me = players.find((p) => p.id === you)!;
    const isHost = you === host;
    const hostName = players.find((p) => p.id === host)?.name ?? '';
    const sizes = TEAM_SIZES.map(
      (size) => `<button class="pill size${size === plan.teamSize ? ' on' : ''}" ${isHost ? '' : 'disabled'}>${SIZE_NAMES[size]}</button>`,
    );
    const steps = placesFor(plan.teamSize);
    const at = steps.indexOf(plan.places);
    const fewer = steps[at - 1] >= players.length ? steps[at - 1] : undefined;
    const more = steps[at + 1];
    const empty = lobby.teams.some((_, i) => lobby.emptyIn(i + 1) > 0);

    const teams = lobby.teams.map((_, i) => {
      const team = i + 1;
      const people = lobby.peopleIn(team).map((p) => {
        const mine = p.id === you;
        const text = `<span>${escape(p.name)}${p.id === host && code ? ' ♛' : ''}</span><small>${p.away ? 'away' : CHAMPIONS[p.champion].name}</small>`;
        return mine ? `<button class="slot me">${text}</button>` : `<div class="slot${p.away ? ' away' : ''}">${text}</div>`;
      });
      const bot = isHost
        ? `<button class="slot bot" data-team="${team}" aria-label="Remove this bot"><span>Bot</span><small>✕</small></button>`
        : '<div class="slot bot"><span>Bot</span></div>';
      const free = isHost
        ? `<button class="slot free" data-team="${team}"><span>+ Add bot</span></button>`
        : '<div class="slot free"><span>Empty</span></div>';
      const slots = [...people, ...Array(lobby.botsIn(team)).fill(bot), ...Array(lobby.emptyIn(team)).fill(free)];
      const open = plan.teamSize > 1 && team !== me.team && (lobby.emptyIn(team) > 0 || lobby.botsIn(team) > 0);
      const title = plan.teamSize > 1 ? `<header><span>Team ${team}</span>${open ? `<button class="join" data-team="${team}">Join</button>` : ''}</header>` : '';
      return `<div class="team" style="--team:${css(teamColor(team, me.team))}">${title}${slots.join('')}</div>`;
    });

    let start = `<p>${escape(hostName)} starts the match.</p>`;
    if (canReturn) start = '<button class="main return">Back to the match</button>';
    else if (busy) start = '<p>A match is on. You play in the next one.</p>';
    else if (isHost) start = `<button class="main start" ${lobby.ready ? '' : 'disabled'}>Start</button>`;
    const friends = code ? '<button class="pill share">Send link</button>' : '<button class="pill invite">Invite friends</button>';

    this.show(`<header class="top"><button class="back">‹ ${code ? 'Leave' : 'Menu'}</button><h2>${code ? `Room ${escape(code)}` : 'Create game'}</h2><span class="pill map">Map: Arena</span></header>
      <div class="pills">${sizes.join('')}
        <div class="stepper"><button class="fewer" aria-label="Fewer places" ${isHost && fewer ? '' : 'disabled'}>−</button><span>${plan.places} players</span><button class="more" aria-label="More places" ${isHost && more ? '' : 'disabled'}>+</button></div>
        ${isHost ? `<button class="pill fill">${empty ? 'Fill with bots' : 'Remove bots'}</button>` : ''}</div>
      <div class="teams size${plan.teamSize}" style="--columns:${Math.min(4, teams.length > 4 ? Math.ceil(teams.length / 2) : teams.length)}">${teams.join('')}</div>
      <div class="lobby-row"><button class="pick"><img src="${this.portraits[me.champion]}" alt="" draggable="false"><span>${CHAMPIONS[me.champion].name}<small>Change</small></span></button>${start}${friends}</div>`);
    const teamOf = (e: Event) => Number((e.currentTarget as HTMLElement).dataset.team);
    this.onTap('.back', act.leave);
    this.onTap('.size', (i) => act.plan(lobby.resized({ teamSize: TEAM_SIZES[i] })));
    this.onTap('.fewer', () => fewer && act.plan(lobby.resized({ places: fewer })));
    this.onTap('.more', () => more && act.plan(lobby.resized({ places: more })));
    this.onTap('.fill', () => act.plan(lobby.fill(empty)));
    this.onTap('button.bot', (_, e) => act.plan(lobby.withBot(teamOf(e), -1)));
    this.onTap('button.free', (_, e) => act.plan(lobby.withBot(teamOf(e), 1)));
    this.onTap('.join', (_, e) => act.team(teamOf(e)));
    this.onTap('.me', act.name);
    this.onTap('.pick', act.champion);
    this.onTap('.start', act.start);
    this.onTap('.return', act.comeBack);
    this.onTap('.invite', act.invite);
    this.onTap('.share', act.share);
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

  champions(onPick: (champion: ChampionKey) => void, onBack: () => void): void {
    const cards = CHAMPION_KEYS.map((key) => {
      const { name, stats, special } = championCard(CHAMPIONS[key]);
      const rows = stats.map(([label, value]) => `<tr><th>${label}</th><td>${keepUnits(value)}</td></tr>`).join('');
      return `<button class="card champion">
        <img src="${this.portraits[key]}" alt="" draggable="false">
        <div><b>${name}</b><table>${rows}</table>${special ? `<p><em>Special:</em> ${keepUnits(special)}</p>` : ''}</div>
      </button>`;
    });
    this.show(`<header><button class="back">‹ Back</button><h2>Pick your champion</h2></header>
      <div class="cards">${cards.join('')}</div>`);
    this.onTap('.card', (i) => onPick(CHAMPION_KEYS[i]));
    this.onTap('.back', onBack);
  }

  result({ title, detail, rematch, back, backLabel, stats }: ResultView): void {
    const lines = stats.lines.length ? stats.lines : null;
    this.show(`<h1>${title}</h1><p class="detail">${escape(detail)}</p>
      <div class="choices">${rematch ? '<button class="main">Rematch</button>' : ''}<button class="back">${backLabel}</button></div>
      ${lines ? `<div class="stats"><p>${lines.map(escape).join('<br>')}</p><button class="copy">Copy</button></div>` : ''}`);
    this.el.classList.add('over-match');
    if (rematch) this.onTap('.main', rematch);
    this.onTap('.back', back);
    this.onCopy(stats.copy);
  }

  /** The numbers of the last matches on this device, newest first. */
  matches(matches: readonly SavedMatch[], onCopy: () => Promise<boolean>, onBack: () => void): void {
    const list = matches.map(
      (m) => `<li><b>${escape(m.result)}</b> ${escape(matchTime(m.at))}<br>${m.lines.map(escape).join('<br>')}</li>`,
    );
    this.show(`<header><button class="back">‹ Back</button><h2>Last matches</h2>${list.length ? '<button class="main copy">Copy</button>' : ''}</header>
      ${list.length ? `<ol class="match-list scroll">${list.join('')}</ol>` : '<p class="detail">No matches on this device yet.</p>'}`);
    this.onTap('.back', onBack);
    this.onCopy(onCopy);
  }

  private onCopy(copy: () => Promise<boolean>): void {
    this.onTap('.copy', async () => {
      const button = this.el.querySelector<HTMLButtonElement>('.copy')!;
      button.textContent = (await copy()) ? 'Copied' : 'Could not copy';
      setTimeout(() => (button.textContent = 'Copy'), 1500);
    });
  }

  private show(html: string): void {
    this.el.className = 'screen';
    this.el.hidden = false;
    this.el.innerHTML = html;
  }

  private onTap(selector: string, act: (index: number, event: Event) => void): void {
    this.el.querySelectorAll(selector).forEach((b, i) => b.addEventListener('click', (e) => act(i, e)));
  }
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

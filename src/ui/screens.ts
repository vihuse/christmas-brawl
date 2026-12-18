import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MOST_PLACES, placesFor, TEAM_SIZES, type TeamSize } from '../data/modes';
import { Lobby } from '../net/lobby';
import { NAME, type RoomMessage } from '../net/messages';
import { teamColor } from '../render/teamColors';
import type { Team } from '../sim/unit';
import { championCard } from './championCard';
import { matchTime, type SavedMatch } from './lastMatches';
import './screens.css';

export type Portraits = Record<ChampionKey, string>;

/** What the lobby shows: a room on the server, or a game against bots on this device. */
export interface LobbyView extends Omit<RoomMessage, 't' | 'startsIn'> {
  /** Null without a room. */
  code: string | null;
}

/** What the lobby can ask for. */
export interface LobbyActions {
  size(teamSize: TeamSize): void;
  /** One bot more or fewer in a team; the team after the last one is a new team. */
  bot(team: Team, add: boolean): void;
  champion(): void;
  name(): void;
  team(team: Team): void;
  /** Starts at once for someone alone; with friends it says that this player is ready, or not any more. */
  ready(): void;
  /** Back into the match that still runs. */
  comeBack(): void;
  share(): void;
  leave(): void;
}

/** What the home screen shows and can do. */
export interface MenuActions {
  name: string;
  champion: ChampionKey;
  rename(): void;
  pick(): void;
  play(): void;
  join(): void;
  matches(): void;
  /** The room this device was in a moment ago. */
  back?: { code: string; go(): void };
}

/** Says what a tap does, or has done. */
export interface ReadyButton {
  label: string;
  /** This player is ready already. */
  on: boolean;
  /** Under it, such as "Waiting for Bo". */
  hint: string;
}

export interface ResultView {
  /** Such as "Victory!". */
  title: string;
  detail: string;
  /** The big button: the next match, or "Ready" with friends. */
  next: ReadyButton & { go(): void };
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

  /** Home: who I am, and the way into a game. */
  menu({ name, champion, rename, pick, play, join, matches, back }: MenuActions): void {
    this.show(`<div class="home">
        <button class="card hero"><img src="${this.portraits[champion]}" alt="" draggable="false"><span><b>${CHAMPIONS[champion].name}</b><small>Tap to change</small></span></button>
        <div class="home-side"><h1>Christmas Brawl</h1>
          <button class="pill rename" aria-label="Change your name">${escape(name)} <small>✎</small></button>
          ${back ? `<button class="main again">Back to your game</button>` : ''}
          <button class="main play">${back ? 'New game' : 'Play'}</button>
          <button class="back join">Join with code</button>
        </div>
      </div>
      <button class="pill matches">Last matches</button><p class="build">${__BUILD__}</p>`);
    this.onTap('.hero', pick);
    this.onTap('.rename', rename);
    this.onTap('.play', play);
    this.onTap('.join', join);
    this.onTap('.matches', matches);
    if (back) this.onTap('.again', back.go);
  }

  /**
   * Asks for a name, and for the code of a room unless it is known.
   * @param code null if only the name is missing
   * @param onBack null the first time, when there is nothing to go back to
   * @param problem shown in red, such as "That room is full"
   */
  ask(title: string, name: string, code: string | null, onGo: (name: string, code: string) => void, onBack: (() => void) | null, problem = ''): void {
    const codeField =
      code === null
        ? ''
        : `<label class="field">Code <input class="code" maxlength="4" placeholder="ABCD" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${escape(code)}"></label>`;
    this.show(`<header>${onBack ? '<button class="back">‹ Back</button>' : ''}<h2>${escape(title)}</h2></header>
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
    if (onBack) this.onTap('.back', onBack);
  }

  /**
   * While the room is not there yet, or gone.
   * @param onAlone the way to play without the server, if it does not answer
   */
  waitingRoom(code: string, text: string, onLeave: () => void, onAlone: (() => void) | null): void {
    this.show(`<header><button class="back">‹ Leave</button><h2>Room ${escape(code)}</h2></header><p class="detail">${escape(text)}</p>
      ${onAlone ? '<button class="main alone">Play against bots</button>' : ''}`);
    this.onTap('.back', onLeave);
    if (onAlone) this.onTap('.alone', onAlone);
  }

  /** Who plays, in which team and with which champion. Drawn again after every change. */
  lobby(view: LobbyView, ready: ReadyButton, act: LobbyActions): void {
    const { code, plan, players, you, host, busy, canReturn } = view;
    const lobby = new Lobby(plan, players.map((p) => ({ ...p })));
    const me = players.find((p) => p.id === you)!;
    const isHost = you === host;
    const { teamSize } = plan;
    const inTeams = teamSize > 1;
    const sizes = TEAM_SIZES.map((size) => {
      const fits = placesFor(size).at(-1)! >= players.length;
      return `<button class="pill size${size === teamSize ? ' on' : ''}" ${isHost && fits ? '' : 'disabled'}>${SIZE_NAMES[size]}</button>`;
    });

    const teams = lobby.teams.map((_, i) => {
      const team = i + 1;
      const people = lobby.peopleIn(team).map((p) => {
        const state = p.away ? 'away' : `${CHAMPIONS[p.champion].name}${p.ready ? ' <b class="check">✓</b>' : ''}`;
        const text = `<span>${escape(p.name)}${p.id === host && players.length > 1 ? ' ♛' : ''}</span><small>${state}</small>`;
        return p.id === you ? `<button class="slot me">${text}</button>` : `<div class="slot${p.away ? ' away' : ''}">${text}</div>`;
      });
      const bot = `<div class="slot bot"><span>Bot</span>${isHost ? `<button class="drop" data-team="${team}" aria-label="Remove this bot">×</button>` : ''}</div>`;
      const free = isHost
        ? `<button class="slot free" data-team="${team}" aria-label="Add a bot">+</button>`
        : '<div class="slot free"><span>Empty</span></div>';
      const slots = [...people, ...Array(lobby.botsIn(team)).fill(bot), ...Array(lobby.emptyIn(team)).fill(free)];
      const open = inTeams && team !== me.team && (lobby.emptyIn(team) > 0 || lobby.botsIn(team) > 0);
      const title = inTeams ? `<header><span>Team ${team}</span>${open ? `<button class="join" data-team="${team}">Join</button>` : ''}</header>` : '';
      return `<div class="team" style="--team:${css(teamColor(team, me.team))}">${title}${slots.join('')}</div>`;
    });
    if (isHost && lobby.mayGrow) {
      const label = inTeams ? 'Add a team' : 'Add a bot';
      teams.push(`<button class="team free new" data-team="${teams.length + 1}" aria-label="${label}">+${inTeams ? ' Team' : ''}</button>`);
    }

    const start = canReturn
      ? '<button class="main return">Back to the match</button>'
      : `<button class="main ready${ready.on ? ' on' : ''}" ${lobby.canStart ? '' : 'disabled'}>${escape(ready.label)}</button>`;
    const hint = lobby.canStart ? (busy ? 'A match is on. You play in the next one.' : ready.hint) : 'Add a bot or invite a friend to play against.';
    const friends = code && players.length < MOST_PLACES ? `<button class="pill share">${canShare() ? 'Invite' : 'Copy link'}</button>` : '';

    this.show(`<header class="top"><button class="back">‹ ${code ? 'Leave' : 'Menu'}</button><h2>${code ? `Room ${escape(code)}` : 'Against bots'}</h2>${friends}</header>
      <div class="pills">${sizes.join('')}</div>
      <div class="teams size${teamSize}" style="--columns:${teams.length > 4 ? Math.ceil(teams.length / 2) : teams.length}">${teams.join('')}</div>
      <div class="lobby-row"><button class="pick"><img src="${this.portraits[me.champion]}" alt="" draggable="false"><span>${CHAMPIONS[me.champion].name}<small>Change</small></span></button>${start}<p class="hint">${escape(hint)}</p></div>`);
    const teamOf = (e: Event) => Number((e.currentTarget as HTMLElement).dataset.team);
    this.onTap('.top .back', act.leave);
    this.onTap('.size', (i) => act.size(TEAM_SIZES[i]));
    this.onTap('.drop', (_, e) => act.bot(teamOf(e), false));
    this.onTap('button.free', (_, e) => act.bot(teamOf(e), true));
    this.onTap('.join', (_, e) => act.team(teamOf(e)));
    this.onTap('.me', act.name);
    this.onTap('.pick', act.champion);
    this.onTap('.ready', act.ready);
    this.onTap('.return', act.comeBack);
    this.onTap('.share', act.share);
  }

  /** Counts down on the ready button, without drawing the screen again. */
  countdown(label: string): void {
    const button = this.el.querySelector('.ready');
    if (button) button.textContent = label;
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

  /** @param onBack null the first time: there is no champion to go back to */
  champions(onPick: (champion: ChampionKey) => void, onBack: (() => void) | null): void {
    const cards = CHAMPION_KEYS.map((key) => {
      const { name, stats, special } = championCard(CHAMPIONS[key]);
      const rows = stats.map(([label, value]) => `<tr><th>${label}</th><td>${keepUnits(value)}</td></tr>`).join('');
      return `<button class="card champion">
        <img src="${this.portraits[key]}" alt="" draggable="false">
        <div><b>${name}</b><table>${rows}</table>${special ? `<p><em>Special:</em> ${keepUnits(special)}</p>` : ''}</div>
      </button>`;
    });
    this.show(`<header>${onBack ? '<button class="back">‹ Back</button>' : ''}<h2>Pick your champion</h2></header>
      <div class="cards">${cards.join('')}</div>`);
    this.onTap('.card', (i) => onPick(CHAMPION_KEYS[i]));
    if (onBack) this.onTap('.back', onBack);
  }

  result({ title, detail, next, back, backLabel, stats }: ResultView): void {
    const lines = stats.lines.length ? stats.lines : null;
    this.show(`<h1>${title}</h1><p class="detail">${escape(detail)}</p>
      <div class="choices"><button class="main ready${next.on ? ' on' : ''}">${escape(next.label)}</button><button class="back">${backLabel}</button></div>${next.hint ? `<p>${escape(next.hint)}</p>` : ''}
      ${lines ? `<div class="stats"><p>${lines.map(escape).join('<br>')}</p><button class="copy">Copy</button></div>` : ''}`);
    this.el.classList.add('over-match');
    this.onTap('.main', next.go);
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

/** Phones have a share sheet. Computers may too, but a link on the clipboard is quicker there. */
export const canShare = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

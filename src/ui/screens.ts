import { CHAMPIONS } from '../data/champions';
import { EXTRA_KEYS, EXTRAS, type ExtraKey, MOST_PLACES, placesFor, TEAM_SIZES, type TeamSize } from '../data/modes';
import { CHAMPION_KEYS, PICKS, type ChampionPick } from '../data/picks';
import { Lobby } from '../net/lobby';
import { NAME, type RoomMessage } from '../net/messages';
import { teamColor } from '../render/teamColors';
import type { Team } from '../sim/unit';
import { championCard } from './championCard';
import { matchTime, type SavedMatch } from './lastMatches';
import './screens.css';

/** What the lobby shows: a room on the server, or a game against bots on this device. */
export interface LobbyView extends Omit<RoomMessage, 't' | 'startsIn'> {
  /** Null without a room. */
  code: string | null;
  /** What just happened, or empty. */
  note: string;
}

/** What the lobby can ask for. */
export interface LobbyActions {
  size(teamSize: TeamSize): void;
  /** Switches boxes or meteors on or off. */
  extra(key: ExtraKey, on: boolean): void;
  /** One bot more or fewer, or a whole team in teams of 2 or 3. The team after the last one is a new one. */
  bot(team: Team, add: boolean): void;
  pick(champion: ChampionPick): void;
  /** What the nth bot of a team plays, counted from 0. */
  pickBot(team: Team, nth: number, champion: ChampionPick): void;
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
  /** Empty the first time. */
  name: string;
  champion: ChampionPick;
  /** In red, such as why the last game ended. Or empty. */
  problem: string;
  rename(name: string): void;
  pick(champion: ChampionPick): void;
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

const SIZE_NAMES: Record<TeamSize, string> = { 1: 'Free-for-all', 2: 'Teams of 2', 3: 'Teams of 3' };
const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

const BAD_NAME = 'Names use letters, digits, spaces, _ and -.';
const nameInput = (name: string) =>
  `<input class="name" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="nickname" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${escape(name)}">`;
/** @returns null if it cannot be a name */
const readName = (input: HTMLInputElement) => (NAME.test(input.value.trim()) ? input.value.trim() : null);

const pickName = (pick: ChampionPick) => (pick === 'random' ? 'Random' : CHAMPIONS[pick].name);
/** A small picture of a champion, or a "?". ChampionStage takes the pictures. @param pick null if it is hidden */
const face = (pick: ChampionPick | null) =>
  pick && pick !== 'random' ? `<i class="face" style="background-image:var(--face-${pick})"></i>` : `<i class="face ${pick ?? 'hidden-pick'}">?</i>`;

/** Keeps a number and its unit on the same line. */
const keepUnits = (text: string) => text.replace(/(\d) (?=s\b|dmg|hits)/g, '$1&nbsp;');

/**
 * Everything around a match: the home screen, the lobby, the result.
 * One screen at a time, made of big buttons. Shows things and reports taps;
 * what happens next is up to the Game.
 */
export class Screens {
  private readonly el = document.createElement('div');
  /** Windows in the screen where ChampionStage draws a live champion. */
  models: readonly HTMLElement[] = [];
  /** The champion grid is open over the lobby. News from the room must not take it away. */
  private picking = false;
  /** Draws the lobby with the last news. */
  private redraw = () => {};

  constructor(overlay: HTMLElement) {
    this.el.className = 'screen';
    this.el.hidden = true;
    overlay.append(this.el);
  }

  hide(): void {
    this.picking = false;
    this.el.hidden = true;
    this.el.replaceChildren();
    this.models = [];
  }

  /** Home: who I am, and the way into a game. Everything is changed in place. */
  menu({ name, champion, problem, rename, pick, play, join, matches, back }: MenuActions): void {
    this.show(`<div class="home">
        <div class="choose">${championRow(champion)}<table class="numbers">${numbers(champion)}</table></div>
        <div class="home-side"><h1>Christmas Brawl</h1>
          <label class="rename">${nameInput(name)}<span>✎</span></label>
          <p class="problem">${escape(problem)}</p>
          ${back ? `<button class="main again">Back to your game</button>` : ''}
          <div class="ways${back ? ' beside' : ''}"><button class="main play">${back ? 'New game' : 'Play'}</button><button class="back join">${back ? 'Join code' : 'Join with code'}</button></div>
        </div>
      </div>
      <button class="pill matches">Last matches</button><p class="build">${__BUILD__}</p>`);
    const input = this.el.querySelector<HTMLInputElement>('.name')!;
    let saved = name;
    const save = () => {
      const typed = readName(input);
      this.problem(typed ? '' : input.value.trim() ? BAD_NAME : 'Type your name first.');
      if (typed && typed !== saved) rename((saved = typed));
      return typed !== null;
    };
    input.addEventListener('change', save);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
    const named = (then: () => void) => () => (save() ? then() : input.focus());
    this.onPick((key) => {
      pick(key);
      this.el.querySelector('.numbers')!.innerHTML = numbers(key);
    });
    this.onTap('.play', named(play));
    this.onTap('.join', named(join));
    this.onTap('.matches', matches);
    if (back) this.onTap('.again', named(back.go));
  }

  /**
   * Asks for the code of a room, and for a name if there is none yet, such as after opening a link.
   * @param problem shown in red, such as "That room is full"
   */
  join(name: string, code: string, onGo: (name: string, code: string) => void, onBack: () => void, problem = ''): void {
    const nameField = name ? '' : `<label class="field">Your name ${nameInput('')}</label>`;
    const codeField = `<label class="field">Code <input class="code" maxlength="4" placeholder="ABCD" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${escape(code)}"></label>`;
    this.show(`<header><button class="back">‹ Back</button><h2>Join with code</h2></header>
      <div class="fields">
        ${nameField}${codeField}<button class="main go">Join</button>
      </div>
      <p class="problem">${escape(problem)}</p>`);
    const field = (selector: string) => this.el.querySelector<HTMLInputElement>(selector);
    const go = () => {
      const input = field('.name');
      const typed = input ? readName(input) : name;
      const asked = field('.code')!.value.trim().toUpperCase();
      if (!typed) return this.problem(input!.value.trim() ? BAD_NAME : 'Type your name first.');
      if (!/^[A-Z]{4}$/.test(asked)) return this.problem('A code has 4 letters.');
      onGo(typed, asked);
    };
    this.onTap('.go', go);
    this.el.querySelectorAll('input').forEach((input) => input.addEventListener('keydown', (e) => e.key === 'Enter' && go()));
    this.onTap('.back', onBack);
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
    this.redraw = () => this.lobby(view, ready, act);
    if (this.picking) return;
    const { code, note, plan, players, you, host, busy, canReturn } = view;
    const lobby = new Lobby(plan, players.map((p) => ({ ...p })));
    const me = players.find((p) => p.id === you)!;
    const isHost = you === host;
    const { teamSize } = plan;
    const inTeams = teamSize > 1;
    const sizes = TEAM_SIZES.map((size) => {
      const fits = placesFor(size).at(-1)! >= players.length;
      return `<button class="pill size${size === teamSize ? ' on' : ''}" ${isHost && fits ? '' : 'disabled'}>${SIZE_NAMES[size]}</button>`;
    });

    const extras = EXTRA_KEYS.map(
      (key) => `<button class="pill extra${plan[key] ? ' on' : ''}" aria-pressed="${!!plan[key]}" ${isHost ? '' : 'disabled'}>${plan[key] ? '✓ ' : ''}${EXTRAS[key]}</button>`,
    );

    const teams = lobby.teams.map((_, i) => {
      const team = i + 1;
      const who = (pick: ChampionPick | null, name: string) =>
        `${face(pick)}<span>${name}<small>${pick ? pickName(pick) : 'Hidden'}</small></span>`;
      const people = lobby.peopleIn(team).map((p) => {
        const text = who(p.champion, `${escape(p.name)}${p.id === host && players.length > 1 ? ' ♛' : ''}`);
        const state = p.away ? '<em>away</em>' : p.ready ? '<b class="check">✓</b>' : '';
        return p.id === you
          ? `<div class="slot me"><button class="choose-mine">${text}</button>${state}</div>`
          : `<div class="slot${p.away ? ' away' : ''}">${text}${state}</div>`;
      });
      const remove = (label: string) =>
        isHost && lobby.mayRemove(team) ? `<button class="drop" data-team="${team}" aria-label="${label}">×</button>` : '';
      const bots = lobby.picksIn(team).map((pick, nth) => {
        const text = who(pick, 'Bot');
        const row = isHost ? `<button class="choose-bot" data-team="${team}" data-nth="${nth}">${text}</button>` : text;
        return `<div class="slot bot">${row}${inTeams ? '' : remove('Remove this bot')}</div>`;
      });
      const free = isHost
        ? `<button class="slot free" data-team="${team}" aria-label="Add a bot">+</button>`
        : '<div class="slot free"><span>Empty</span></div>';
      const slots = [...people, ...bots, ...Array(lobby.emptyIn(team)).fill(free)];
      const open = inTeams && team !== me.team && lobby.botsIn(team) > 0;
      const title = inTeams ? `<header><span>Team ${team}</span>${open ? `<button class="join" data-team="${team}">Join</button>` : ''}${remove('Remove this team')}</header>` : '';
      return `<div class="team" style="--team:${css(teamColor(team, me.team))}">${title}${slots.join('')}</div>`;
    });
    if (isHost && lobby.mayGrow) {
      const label = inTeams ? 'Add a team' : 'Add a bot';
      teams.push(`<button class="team free new" data-team="${teams.length + 1}" aria-label="${label}">+${inTeams ? ' Team' : ''}</button>`);
    }

    const start = canReturn
      ? '<button class="main return">Back to the match</button>'
      : `<button class="main ready${ready.on ? ' on' : ''}" ${lobby.canStart ? '' : 'disabled'}>${escape(ready.label)}</button>`;
    const next = lobby.canStart ? (busy ? 'A match is on. You play in the next one.' : ready.hint) : 'Add a bot or invite a friend to play against.';
    const hint = `${note} ${next}`.trim();
    const friends = code && players.length < MOST_PLACES ? `<button class="pill share">${canShare() ? 'Invite' : 'Copy link'}</button>` : '';

    this.show(`<header class="top"><button class="back">‹ ${code ? 'Leave' : 'Menu'}</button><h2>${code ? `Room ${escape(code)}` : 'Against bots'}</h2>${friends}</header>
      <div class="pills">${sizes.join('')}<i class="gap"></i>${extras.join('')}</div>
      <div class="teams size${teamSize}" style="--columns:${teams.length > 4 ? Math.ceil(teams.length / 2) : teams.length}">${teams.join('')}</div>
      <div class="lobby-row">${start}<p class="hint">${escape(hint)}</p></div>`);
    const teamOf = (e: Event) => Number((e.currentTarget as HTMLElement).dataset.team);
    this.onTap('.top .back', act.leave);
    this.onTap('.size', (i) => act.size(TEAM_SIZES[i]));
    this.onTap('.extra', (i) => act.extra(EXTRA_KEYS[i], !plan[EXTRA_KEYS[i]]));
    this.onTap('.drop', (_, e) => act.bot(teamOf(e), false));
    this.onTap('button.free', (_, e) => act.bot(teamOf(e), true));
    this.onTap('.join', (_, e) => act.team(teamOf(e)));
    this.onTap('.choose-mine', () => this.pickChampion('Your champion', me.champion ?? 'random', act.pick));
    this.onTap('.choose-bot', (_, e) => {
      const team = teamOf(e);
      const nth = Number((e.currentTarget as HTMLElement).dataset.nth);
      this.pickChampion('Champion of the bot', lobby.picksIn(team)[nth], (pick) => act.pickBot(team, nth, pick));
    });
    this.onTap('.ready', act.ready);
    this.onTap('.return', act.comeBack);
    this.onTap('.share', act.share);
  }

  /** All champions to choose from, over the lobby, until one is tapped. */
  private pickChampion(title: string, now: ChampionPick, act: (champion: ChampionPick) => void): void {
    this.show(`<header class="top"><button class="back">‹ Back</button><h2>${title}</h2></header>${championRow(now)}`);
    this.picking = true;
    this.onTap('.back', () => this.closePicker());
    this.onPick((champion) => {
      this.closePicker();
      act(champion);
    });
  }

  /** @returns false if the champion grid was not open */
  closePicker(): boolean {
    if (!this.picking) return false;
    this.picking = false;
    this.redraw();
    return true;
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

  /** Marks the champion at once; the room may take a moment to say the same. */
  private onPick(act: (champion: ChampionPick) => void): void {
    const all = [...this.el.querySelectorAll('.champion')];
    this.onTap('.champion', (picked) => {
      all.forEach((el, i) => el.classList.toggle('on', i === picked));
      act(PICKS[picked]);
    });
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
    this.picking = false;
    this.el.className = 'screen';
    this.el.hidden = false;
    this.el.innerHTML = html;
    this.models = [...this.el.querySelectorAll<HTMLElement>('[data-champion]')];
  }

  private onTap(selector: string, act: (index: number, event: Event) => void): void {
    this.el.querySelectorAll(selector).forEach((b, i) => b.addEventListener('click', (e) => act(i, e)));
  }
}

/** All champions to pick from. Their models are drawn into the empty windows, see ChampionStage. */
function championRow(picked: ChampionPick): string {
  const all = PICKS.map((pick) => {
    const picture = pick === 'random' ? '<i class="surprise">?</i>' : `<i data-champion="${pick}"></i>`;
    return `<button class="champion${pick === picked ? ' on' : ''}">${picture}<b>${pickName(pick)}</b></button>`;
  });
  return `<div class="champions">${all.join('')}</div>`;
}

/** The rows of the table with the numbers of one champion. A surprise has none, but as many rows, so nothing jumps. */
function numbers(pick: ChampionPick): string {
  const { stats, special } = championCard(CHAMPIONS[pick === 'random' ? CHAMPION_KEYS[0] : pick]);
  const rows = [...stats, ['Special', special ?? 'none']];
  return rows
    .map(([label, value]) => `<tr><th>${label}</th><td>${pick === 'random' ? '?' : keepUnits(value[0].toUpperCase() + value.slice(1))}</td></tr>`)
    .join('');
}

/** Phones have a share sheet. Computers may too, but a link on the clipboard is quicker there. */
export const canShare = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

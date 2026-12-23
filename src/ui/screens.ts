import { CHAMPIONS } from '../data/champions';
import { EXTRA_KEYS, EXTRAS, type ExtraKey, teamsOf, TEAM_SIZES, type TeamSize } from '../data/modes';
import { CHAMPION_KEYS, PICKS, type ChampionPick } from '../data/picks';
import { Lobby } from '../net/lobby';
import { NAME, type RoomMessage } from '../net/messages';
import { teamColor } from '../render/teamColors';
import type { Team } from '../sim/unit';
import { championCard } from './championCard';
import type { ScoreRow } from './scoreTable';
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
  /** Switches meteors on or off. */
  extra(key: ExtraKey, on: boolean): void;
  /** Bots in a team, or nobody. A place in a free-for-all is a team of 1. */
  turn(team: Team, on: boolean): void;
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
  /** Such as "Victory!" or "2nd place". */
  title: string;
  rows: readonly ScoreRow[];
  /** Whether this comes for the first time: then the champions attack once. */
  first: boolean;
  /** The big button: the next match, or "Ready" with friends. */
  next: ReadyButton & { go(): void };
  back: () => void;
  backLabel: string;
  /** Watches the others: null once the match is over, and undefined if it was over from the start. */
  watch?: (() => void) | null;
  /** A few lines about the match, only with debug numbers on, and what their Copy button copies. */
  stats: { lines: string[]; copy: () => Promise<boolean> };
}

const SIZE_NAMES: Record<TeamSize, string> = { 1: 'Free-for-all', 2: 'Teams of 2', 3: 'Teams of 3' };
const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** Milliseconds that the champions stay over the lobby after a tap. */
const PICKED_TIME = 900;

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
const keepUnits = (text: string) => text.replace(/(\d) (?=s\b|dmg|hits|HP)/g, '$1&nbsp;');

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
  /** Closes it a moment after a tap. */
  private closing = 0;
  /** Draws the lobby with the last news. */
  private redraw = () => {};

  constructor(overlay: HTMLElement) {
    this.el.className = 'screen';
    this.el.hidden = true;
    overlay.append(this.el);
  }

  hide(): void {
    this.picking = false;
    clearTimeout(this.closing);
    this.el.hidden = true;
    this.el.replaceChildren();
    this.models = [];
  }

  /** Home: who I am, and the way into a game. Everything is changed in place. */
  menu({ name, champion, problem, rename, pick, play, join, matches, back }: MenuActions): void {
    this.show(`<div class="home">
        <div class="home-top"><h1>Christmas Brawl</h1><label class="rename">${nameInput(name)}<span>✎</span></label><button class="pill matches">Last matches</button></div>
        <div class="choosing">${championGrid(champion)}<div class="side">
          <table class="numbers">${numbers(champion)}</table>
          <p class="problem">${escape(problem)}</p>
          ${back ? `<button class="main again">Back to your game</button>` : ''}
          <div class="ways${back ? ' beside' : ''}"><button class="main play">${back ? 'New game' : 'Play'}</button><button class="back join">${back ? 'Join code' : 'Join with code'}</button></div>
        </div></div>
      </div>
      <p class="build">${__BUILD__}</p>`);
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

  /** Who plays, in which team and with which champion. Every place is always there, so nothing moves. Drawn again after every change. */
  lobby(view: LobbyView, ready: ReadyButton, act: LobbyActions): void {
    this.redraw = () => this.lobby(view, ready, act);
    if (this.picking) return;
    const { code, note, plan, players, you, host, busy, canReturn } = view;
    const lobby = new Lobby(plan, players.map((p) => ({ ...p })));
    const me = players.find((p) => p.id === you)!;
    const isHost = you === host;
    const friends = players.length > 1;
    const { teamSize } = plan;
    const inTeams = teamSize > 1;
    const sizes = TEAM_SIZES.map((size) => {
      const fits = teamsOf(size) * size >= players.length;
      return `<button class="pill size${size === teamSize ? ' on' : ''}" ${isHost && fits ? '' : 'disabled'}>${SIZE_NAMES[size]}</button>`;
    });

    const extras = EXTRA_KEYS.map(
      (key) => `<button class="pill extra${plan[key] ? ' on' : ''}" aria-pressed="${!!plan[key]}" ${isHost ? '' : 'disabled'}><i>✓</i>${EXTRAS[key]}</button>`,
    );

    const teams = lobby.teams.map((_, i) => {
      const team = i + 1;
      const on = lobby.isOn(team);
      const color = `style="--team:${css(teamColor(team, me.team))}"`;
      const open = inTeams && team !== me.team && lobby.peopleIn(team).length < teamSize;
      const join = open ? `<button class="join" data-team="${team}">Join</button>` : '';
      const label = `${inTeams ? 'Team' : 'Place'} ${team}`;
      // The whole place brings the bots back. Guests can still join an empty team.
      if (!on) return isHost ? `<button class="team off turn" ${color} aria-label="Turn on ${label}" data-team="${team}">+</button>` : `<div class="team off" ${color}>${join}</div>`;
      const who = (pick: ChampionPick | null, name: string, marks = '') =>
        `<span class="portrait">${face(pick)}${marks}</span><span class="who">${name}<small>${pick ? pickName(pick) : 'Hidden'}</small></span>`;
      const people = lobby.peopleIn(team).map((p) => {
        // On the face, so that nothing moves when they come and go.
        const state = p.away ? '<em>away</em>' : p.ready ? '<b class="check">✓</b>' : '';
        const text = who(p.champion, escape(p.name), `${p.id === host && friends ? '<b class="crown">♛</b>' : ''}${state}`);
        return p.id === you ? `<button class="slot me">${text}</button>` : `<div class="slot${p.away ? ' away' : ''}">${text}</div>`;
      });
      const bots = lobby.picksIn(team).map((pick, nth) =>
        isHost ? `<button class="slot bot" data-team="${team}" data-nth="${nth}">${who(pick, 'Bot')}</button>` : `<div class="slot bot">${who(pick, 'Bot')}</div>`,
      );
      const title = inTeams ? `<div class="title">Team ${team}${join}</div>` : '';
      // Nobody can turn off a person, nor the last two teams.
      const off = isHost && !people.length && lobby.mayTurnOff(team) ? `<button class="turn x" aria-label="Turn off ${label}" data-team="${team}">×</button>` : '';
      return `<div class="team" ${color}>${title}<div class="slots">${people.join('')}${bots.join('')}</div>${off}</div>`;
    });

    const start = canReturn
      ? '<button class="main return">Back to the match</button>'
      : `<button class="main ready${ready.on ? ' on' : ''}">${escape(ready.label)}</button>`;
    const hint = `${note} ${busy ? 'A match is on. You play in the next one.' : ready.hint}`.trim();
    const invite = code && !lobby.isFull ? `<button class="pill share">${canShare() ? 'Invite' : 'Copy link'}</button>` : '';

    this.show(`<header class="top"><button class="back">‹ ${code ? 'Leave' : 'Menu'}</button><h2>${code ? `Room ${escape(code)}` : 'Against bots'}</h2>${invite}</header>
      <div class="pills">${sizes.join('')}<i class="gap"></i>${extras.join('')}</div>
      <div class="teams size${teamSize}">${teams.join('')}</div>
      <div class="lobby-row">${start}<p class="hint">${escape(hint)}</p></div>`);
    const teamOf = (e: Event) => Number((e.currentTarget as HTMLElement).dataset.team);
    this.onTap('.top .back', act.leave);
    this.onTap('.size', (i) => act.size(TEAM_SIZES[i]));
    this.onTap('.extra', (i) => act.extra(EXTRA_KEYS[i], !plan[EXTRA_KEYS[i]]));
    this.onTap('.turn', (_, e) => act.turn(teamOf(e), !lobby.isOn(teamOf(e))));
    this.onTap('.join', (_, e) => act.team(teamOf(e)));
    this.onTap('.me', () => this.pickChampion('Your champion', me.champion ?? 'random', act.pick));
    this.onTap('button.bot', (_, e) => {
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
    this.show(`<header class="top"><button class="back">‹ Back</button><h2>${title}</h2></header>${championGrid(now)}`);
    this.picking = true;
    this.onTap('.back', () => this.closePicker());
    this.onPick((champion) => {
      act(champion);
      clearTimeout(this.closing);
      // Its attack is seen before the lobby comes back.
      if (champion === 'random') this.closePicker();
      else this.closing = window.setTimeout(() => this.closePicker(), PICKED_TIME);
    });
  }

  /** @returns false if the champion grid was not open */
  closePicker(): boolean {
    if (!this.picking) return false;
    this.picking = false;
    clearTimeout(this.closing);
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

  /** Marks the champion at once, which attacks; the room may take a moment to say the same. */
  private onPick(act: (champion: ChampionPick) => void): void {
    const all = [...this.el.querySelectorAll('.champion')];
    this.onTap('.champion', (picked) => {
      all.forEach((el, i) => el.classList.toggle('on', i === picked));
      all[picked].querySelector('[data-champion]')?.setAttribute('data-attack', '');
      act(PICKS[picked]);
    });
  }

  /** How it went: my champion with my mates, and what everyone did. */
  result({ title, rows, first, next, back, backLabel, watch, stats }: ResultView): void {
    const lines = stats.lines.length ? stats.lines : null;
    const me = rows.find((r) => r.me)!;
    const mates = rows.filter((r) => r.team === me.team && !r.me);
    // I am in the middle.
    const fighters = [...mates.slice(0, 1), me, ...mates.slice(1)].map(
      (r) => `<div class="fighter${r.me ? ' me' : ''}"><i data-champion="${r.champion}" ${first ? 'data-attack' : ''}></i><b>${escape(r.name)}</b></div>`,
    );
    this.show(`<div class="result${watch === undefined ? '' : ' with-watch'}">
        <div class="result-side"><h1>${title}</h1>
          <div class="fighters">${fighters.join('')}</div>
          ${watch === undefined ? '' : `<button class="watch-others"${watch ? '' : ' disabled'}>Watch</button>`}
          <div class="choices"><button class="main ready${next.on ? ' on' : ''}">${escape(next.label)}</button><button class="back">${backLabel}</button></div>
          <p class="hint">${escape(next.hint)}</p>
        </div>
        <div class="result-table"><table class="scores">
          <thead><tr><th></th><th></th><th></th><th>Kills</th>${hasMates(rows) ? '<th>Deaths</th>' : ''}<th>Assists</th><th>Damage</th><th>Healing</th></tr></thead>
          <tbody>${scoreTable(rows)}</tbody></table>
          ${lines ? `<div class="stats"><p>${lines.map(escape).join('<br>')}</p><button class="copy">Copy</button></div>` : ''}
        </div>
      </div>`);
    this.onTap('.main', next.go);
    this.onTap('.back', back);
    if (watch) this.onTap('.watch-others', watch);
    this.onCopy(stats.copy);
  }

  /** New numbers in the table of the result, while others still fight. */
  scores(rows: readonly ScoreRow[]): void {
    const body = this.el.querySelector('.scores tbody');
    if (body) body.innerHTML = scoreTable(rows);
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
    clearTimeout(this.closing);
    this.el.className = 'screen';
    this.el.hidden = false;
    this.el.innerHTML = html;
    this.models = [...this.el.querySelectorAll<HTMLElement>('[data-champion]')];
  }

  private onTap(selector: string, act: (index: number, event: Event) => void): void {
    this.el.querySelectorAll(selector).forEach((b, i) => b.addEventListener('click', (e) => act(i, e)));
  }
}

/** All champions to pick from, in two rows. Their models are drawn into the empty windows, see ChampionStage. */
function championGrid(picked: ChampionPick): string {
  const all = PICKS.map((pick) => {
    const picture = pick === 'random' ? '<i class="surprise">?</i>' : `<i data-champion="${pick}"></i>`;
    return `<button class="champion${pick === picked ? ' on' : ''}">${picture}<b>${pickName(pick)}</b></button>`;
  });
  return `<div class="champions" style="--columns:${Math.ceil(all.length / 2)}">${all.join('')}</div>`;
}

/** The rows of the table with the numbers of one champion. A surprise has none, but as many rows, so nothing jumps. */
function numbers(pick: ChampionPick): string {
  const { stats, special } = championCard(CHAMPIONS[pick === 'random' ? CHAMPION_KEYS[0] : pick]);
  const rows = [...stats, ['Special', special ?? 'none']];
  return rows
    .map(([label, value]) => `<tr><th>${label}</th><td>${pick === 'random' ? '?' : keepUnits(value[0].toUpperCase() + value.slice(1))}</td></tr>`)
    .join('');
}

export const placeName = (place: number) => `${place}${['st', 'nd', 'rd'][place - 1] ?? 'th'}`;

/** In a free-for-all nobody comes back, so the place says it all and deaths are left out. */
const hasMates = (rows: readonly ScoreRow[]) => new Set(rows.map((r) => r.team)).size < rows.length;

function scoreTable(rows: readonly ScoreRow[]): string {
  const mine = rows.find((r) => r.me)!.team;
  const deaths = hasMates(rows);
  return rows
    .map((r) => {
      const numbers = [r.kills, ...(deaths ? [r.deaths] : []), r.assists, r.damage, r.healing].map((n) => `<td>${Math.round(n)}</td>`).join('');
      return `<tr class="${r.me ? 'me' : ''}" style="--team:${css(teamColor(r.team, mine))}"><td>${r.place === null ? '–' : placeName(r.place)}</td><td>${face(r.champion)}</td><td>${escape(r.name)}${r.best ? '<b class="star" aria-label="Best">★</b>' : ''}</td>${numbers}</tr>`;
    })
    .join('');
}

/** Phones have a share sheet. Computers may too, but a link on the clipboard is quicker there. */
export const canShare = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

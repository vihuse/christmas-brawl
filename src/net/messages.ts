// What client and server say to each other, as JSON. Nothing in src/net may touch three.js
// or the DOM: the Room runs in a page (?net=local) and on a server.
import type { ChampionKey } from '../data/champions';
import { EXTRA_KEYS, extrasOf, MOST_PLACES, TEAM_SIZES, teamsOf } from '../data/modes';
import { isPick, type ChampionPick } from '../data/picks';
import type { LowHp, StatusKind } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { clampLength } from '../sim/movement';
import type { Intent, SavedUnit, Team } from '../sim/unit';
import type { ArenaEvent } from '../sim/arena';
import type { SimEvent } from '../sim/world';
import type { LobbyPlan } from './lobby';

/** Goes up when an old page could not play with a new server. The page then has to reload. */
export const PROTOCOL = 20;

/** The server sends a snapshot after every this many sim steps: 15 per second. */
export const SNAPSHOT_EVERY = 2;
/** Longer messages from a client are not even read. */
const MAX_LENGTH = 400;
/**
 * A client sends the inputs of 2 steps together, 15 messages per second: the free plan of the
 * server counts messages from players. A tap goes at once. Late ones may come in threes.
 */
export const INPUTS_PER_MESSAGE = 2;
const MOST_INPUTS = 3;

/** An Intent for one sim step. Buttons: 1 attack, 2 special. */
export type WireIntent = [tick: number, mx: number, mz: number, ax: number | null, az: number | null, reach: number, buttons: number];

export type ClientMessage =
  /**
   * The first message, which asks for a place. The key is a secret of this device: whoever comes
   * back with it is the same player. With a plan it makes the room; without, the room has to exist.
   * A guest, such as a fake player, is only host while nobody else is there.
   */
  | { t: 'hello'; v: number; key: string; name: string; champion: ChampionPick; plan?: LobbyPlan; guest?: boolean }
  /** The host decides about teams and bots, everyone about their champion and team. */
  | { t: 'plan'; plan: LobbyPlan }
  /** Bots in a team, or nobody. Only the host's counts. */
  | { t: 'turn'; team: Team; on: boolean }
  /** What the nth bot of a team plays, counted from 0. Only the host's counts. */
  | { t: 'botPick'; team: Team; nth: number; champion: ChampionPick }
  | { t: 'pick'; champion: ChampionPick }
  | { t: 'team'; team: Team }
  /** Once every person who is there is ready, the match starts after a countdown. */
  | { t: 'ready'; on: boolean }
  /** Inputs of consecutive steps, oldest first, and a ping during a match. */
  | { t: 'input'; match: number; i: WireIntent[]; p?: number }
  /** Out of the match, back in the room: a bot plays on. And back into the match. */
  | { t: 'leave' }
  | { t: 'return' }
  /** Out of the room. */
  | { t: 'quit' }
  /** Nobody can see the page now, such as while sending the link to a friend, or someone can again. */
  | { t: 'hidden'; on: boolean }
  | { t: 'ping'; id: number };

/** `calm` is 1 while it heals outside combat. */
export type WireUnit = [
  id: number, x: number, z: number, facing: number, gait: number, hp: number, calm: 0 | 1,
  statuses: [kind: StatusKind, left: number, amount: number, low?: LowHp][],
];
/** `special` is 1 for the shot of a skill, 0 for a basic attack. `left` is how far it can still fly. */
export type WireShot = [id: number, owner: number, special: 0 | 1, x: number, z: number, dx: number, dz: number, left: number];

/** Of one player: `Score` with whole numbers. */
export type WireScore = [unit: number, kills: number, deaths: number, assists: number, damage: number, healing: number];

/** `arming` is how long it still took to work when it was sent, 0 once it works. Team and size follow from the owner. */
export type WireTrap = [id: number, owner: number, x: number, z: number, arming: number];

/** Who is in the room and what they picked. Comes after every change. */
export interface RoomMessage {
  t: 'room';
  /** The player who gets it, and the one who may set up the teams. */
  you: number;
  host: number;
  plan: LobbyPlan;
  players: RoomPlayer[];
  /** Someone still plays, so the next match has to wait. */
  busy: boolean;
  /** Everyone is ready: the match starts in this many ms. */
  startsIn: number | null;
  /** The receiver is in a match. Not any more if it ended early because nobody played. */
  playing: boolean;
  /** The receiver's unit still fights, or comes back soon, played by a bot: they can go back into the match. */
  canReturn: boolean;
  /** The last match, if the server lost it instead of ending it. */
  lost?: LostMatch;
}

/** A match that ended without a result: the server restarted, or a bug stopped it. */
export interface LostMatch {
  match: number;
  why: 'restart' | 'error';
}

export interface RoomPlayer {
  id: number;
  name: string;
  /** Null for someone in another team: nobody may pick against them before the match starts. */
  champion: ChampionPick | null;
  team: Team;
  /** Their line is gone or silent, or they left the page a while ago. Nobody waits for them. */
  away: boolean;
  ready: boolean;
}

export interface StartMessage {
  t: 'start';
  match: number;
  /** Steps that the match is old: not 0 for someone who comes back into it. */
  tick: number;
  /** The last step of the count at the start: nobody does anything until then. */
  begins: number;
  /** The players' units, by id. The reserve of helpers follows from it, see `reserve` in match.ts. */
  slots: { team: Team; champion: ChampionKey; name: string }[];
  /** Which start of the map each team got, see `WorldExtras`. */
  starts: readonly number[];
  /** Unit id of the one who gets this message. */
  you: number;
  /** The players' units that are dead now, for how many seconds, and how long they wait in all. */
  gone: [unit: number, seconds: number, wait: number][];
  /** What has changed on the map so far. */
  arena: ArenaEvent[];
}

/**
 * Why the server closes a line: no place left, the room does not exist (any more), a new room got
 * the code of another, the player opened the room elsewhere, the page is too old, or it sent too much.
 */
export type Goodbye = 'full' | 'gone' | 'taken' | 'moved' | 'old' | 'flood';

/** The state after one sim step, as far as the team of the receiver may know it. */
export interface Snapshot {
  t: 'snap';
  match: number;
  tick: number;
  /** For each input since the last snapshot: the step it was for, and the step that was next when it came. */
  got: [tick: number, next: number][];
  units: WireUnit[];
  shots: WireShot[];
  events: [tick: number, event: SimEvent][];
  /** Team mates whose special is ready, if any. Never those of an enemy. */
  ready?: number[];
  places: [Team, number][];
  /** Only if it changed. The receiver's own; those of everyone once the receiver has a result. */
  scores?: WireScore[];
  /** Only if they changed: all traps that the receiver's team knows about, see `seesTrap`. */
  traps?: WireTrap[];
  /** The receiver's own unit, complete, so that it can be predicted. Null once its body is gone. */
  me: SavedUnit | null;
}

export type ServerMessage =
  | RoomMessage
  | StartMessage
  | Snapshot
  | { t: 'pong'; id: number }
  | { t: 'bye'; why: Goodbye };

/** A name a player gives: letters, digits, spaces, _ and -, up to 12. */
export const NAME = /^[\p{L}\p{N} _-]{1,12}$/u;

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

export function packIntent(tick: number, { move, aim, reach, attack, skill }: Intent): WireIntent {
  return [
    tick,
    round(move.x, 3), round(move.z, 3),
    aim && round(aim.x, 4), aim && round(aim.z, 4),
    round(reach, 3),
    (attack ? 1 : 0) + (skill ? 2 : 0),
  ];
}

/**
 * Also makes it safe: nobody runs faster than 1 or aims with a direction that is not one.
 * The client predicts with the result of this too, so both sides use the same numbers.
 */
export function readIntent([, mx, mz, ax, az, reach, buttons]: WireIntent): Intent {
  return {
    move: clampLength({ x: mx, z: mz }),
    aim: ax === null || az === null ? null : direction(ax, az),
    reach: Math.max(0, Math.min(1, reach)),
    attack: (buttons & 1) !== 0,
    skill: (buttons & 2) !== 0,
  };
}

function direction(x: number, z: number): Vec2 | null {
  const length = Math.hypot(x, z);
  return length > 0.1 ? { x: x / length, z: z / length } : null;
}

/** What a device keeps as its secret. */
export const KEY = /^[a-z0-9]{16,40}$/;

export const isPlan = (v: unknown): v is LobbyPlan => {
  const plan = v as LobbyPlan | null;
  return (
    typeof plan === 'object' && plan !== null && TEAM_SIZES.includes(plan.teamSize) && EXTRA_KEYS.every((k) => plan[k] === undefined || typeof plan[k] === 'boolean') &&
    Array.isArray(plan.off) && plan.off.length <= MOST_PLACES && plan.off.every((team: unknown) => Number.isInteger(team) && (team as number) >= 1 && (team as number) <= teamsOf(plan.teamSize)) &&
    Array.isArray(plan.bots) && plan.bots.length <= teamsOf(plan.teamSize) &&
    plan.bots.every((picks: unknown) => Array.isArray(picks) && picks.length <= plan.teamSize && picks.every(isPick))
  );
};
const readPlan = ({ teamSize, off, bots, ...extras }: LobbyPlan): LobbyPlan => ({ teamSize, off: [...off], ...extrasOf(extras), bots: bots.map((picks) => [...picks]) });
const readName = (v: unknown): string | null => {
  const name = typeof v === 'string' ? v.trim() : '';
  return NAME.test(name) ? name : null;
};

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Reads a message from a client. Null for anything that is not exactly right: never trust it. */
export function readClientMessage(text: string): ClientMessage | null {
  if (text.length > MAX_LENGTH) return null;
  let m: Record<string, unknown> | null;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  if (m.t === 'leave' || m.t === 'return' || m.t === 'quit') return { t: m.t };
  if (m.t === 'ping' && isNumber(m.id)) return { t: 'ping', id: m.id };
  if ((m.t === 'ready' || m.t === 'hidden') && typeof m.on === 'boolean') return { t: m.t, on: m.on };
  if (m.t === 'hello') {
    const name = readName(m.name);
    // A page from before this version sends less. It must hear that it is old.
    const { v, key, champion, plan, guest } = m;
    if (v !== PROTOCOL) return { t: 'hello', v: 0, key: '', name: '', champion: 'archer' };
    if (!name || typeof key !== 'string' || !KEY.test(key) || !isPick(champion)) return null;
    if (plan !== undefined && !isPlan(plan)) return null;
    return { t: 'hello', v, key, name, champion, guest: guest === true, ...(plan === undefined ? {} : { plan: readPlan(plan) }) };
  }
  if (m.t === 'plan' && isPlan(m.plan)) return { t: 'plan', plan: readPlan(m.plan) };
  if (m.t === 'pick' && isPick(m.champion)) return { t: 'pick', champion: m.champion };
  if (Number.isInteger(m.team) && (m.team as number) >= 1 && (m.team as number) <= MOST_PLACES) {
    const team = m.team as Team;
    if (m.t === 'team') return { t: 'team', team };
    const { nth, champion } = m;
    if (m.t === 'botPick' && Number.isInteger(nth) && (nth as number) >= 0 && isPick(champion)) return { t: 'botPick', team, nth: nth as number, champion };
    if (m.t === 'turn' && typeof m.on === 'boolean') return { t: 'turn', team, on: m.on };
  }
  if (m.t === 'input' && isNumber(m.match) && Array.isArray(m.i) && m.i.length >= 1 && m.i.length <= MOST_INPUTS) {
    if (m.p !== undefined && !isNumber(m.p)) return null;
    const good = m.i.every(
      (w: unknown) =>
        Array.isArray(w) && w.length === 7 && Number.isInteger(w[0]) && w.every((v, n) => isNumber(v) || (v === null && (n === 3 || n === 4))),
    );
    if (good) return { t: 'input', match: m.match, i: m.i as WireIntent[], ...(m.p === undefined ? {} : { p: m.p }) };
  }
  return null;
}

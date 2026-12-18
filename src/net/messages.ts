// What client and server say to each other, as JSON. Nothing in src/net may touch three.js
// or the DOM: the Room runs in a page (?net=local) and on a server.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MODES, type ModeKey } from '../data/modes';
import type { StatusKind } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { clampLength } from '../sim/movement';
import type { Intent, SavedUnit, Team } from '../sim/unit';
import type { SimEvent } from '../sim/world';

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
  /** The first message: how the others see this player. */
  | { t: 'hello'; name: string }
  /** The host picks the mode, everyone their champion and team. */
  | { t: 'mode'; mode: ModeKey }
  | { t: 'pick'; champion: ChampionKey }
  | { t: 'team'; team: Team }
  /** The host starts a match with everyone in the room. */
  | { t: 'start' }
  /** Inputs of consecutive steps, oldest first, and a ping during a match. */
  | { t: 'input'; match: number; i: WireIntent[]; p?: number }
  | { t: 'leave' }
  | { t: 'ping'; id: number };

/** `calm` is 1 while it heals outside combat. */
export type WireUnit = [
  id: number, x: number, z: number, facing: number, gait: number, hp: number, calm: 0 | 1,
  statuses: [kind: StatusKind, left: number, amount: number][],
];
/** `special` is 1 for the shot of a skill, 0 for a basic attack. `left` is how far it can still fly. */
export type WireShot = [id: number, owner: number, special: 0 | 1, x: number, z: number, dx: number, dz: number, left: number];

/** Who is in the room and what they picked. Comes after every change. */
export interface RoomMessage {
  t: 'room';
  /** The player who gets it, and the one who may pick the mode and start. */
  you: number;
  host: number;
  mode: ModeKey;
  players: RoomPlayer[];
  /** A match is on. Who joined during it plays in the next one. */
  playing: boolean;
}

export interface RoomPlayer {
  id: number;
  name: string;
  champion: ChampionKey;
  team: Team;
}

export interface StartMessage {
  t: 'start';
  match: number;
  mode: ModeKey;
  slots: { team: Team; champion: ChampionKey }[];
  /** Unit id of the one who gets this message. */
  you: number;
}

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
  places: [Team, number][];
  /** The receiver's own unit, complete, so that it can be predicted. Null once its body is gone. */
  me: SavedUnit | null;
}

export type ServerMessage =
  | RoomMessage
  | StartMessage
  | Snapshot
  | { t: 'pong'; id: number }
  /** The room has no place left: it is closed after this. */
  | { t: 'full' };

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
  if (m.t === 'leave') return { t: 'leave' };
  if (m.t === 'ping' && isNumber(m.id)) return { t: 'ping', id: m.id };
  if (m.t === 'start') return { t: 'start' };
  if (m.t === 'hello' && typeof m.name === 'string') {
    const name = m.name.trim();
    return NAME.test(name) ? { t: 'hello', name } : null;
  }
  if (m.t === 'mode' && typeof m.mode === 'string' && Object.hasOwn(MODES, m.mode)) return { t: 'mode', mode: m.mode as ModeKey };
  if (m.t === 'pick' && typeof m.champion === 'string' && Object.hasOwn(CHAMPIONS, m.champion)) {
    return { t: 'pick', champion: m.champion as ChampionKey };
  }
  if (m.t === 'team' && Number.isInteger(m.team) && (m.team as number) >= 1 && (m.team as number) <= 4) return { t: 'team', team: m.team as Team };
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

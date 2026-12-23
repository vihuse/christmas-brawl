// A fake player for testing rooms alone: it joins a room over the real server, like a phone,
// and plays with the bot of the game. It sees only what the server sends its team.
// Run with `npm run fake-player CODE`; see `usage` below for the options.
import { CHAMPION_KEYS, isPick, PICKS, type ChampionPick } from '../src/data/picks';
import { arena01 } from '../src/data/maps/arena01';
import { matchName } from '../src/data/modes';
import { OnlineClient } from '../src/net/client';
import { Lobby } from '../src/net/lobby';
import type { Goodbye } from '../src/net/messages';
import type { OnlineMatch } from '../src/net/onlineMatch';
import { SocketConnection } from '../src/net/socket';
import { Bot, type BotView } from '../src/sim/bot';
import { parseMap } from '../src/sim/map';
import { IDLE } from '../src/sim/unit';
import type { SimEvent } from '../src/sim/world';

const SERVER = 'wss://christmas-brawl.christmas-brawl.workers.dev';
/** Frames per second of the fake player. A phone draws more, but the sim steps 30 times a second anyway. */
const FPS = 60;
/** Seconds after its result before it goes back to the room, as a person would. */
const RESULT_WAIT = 3;
const CODE = /^[A-Z]{4}$/;

const usage = `npm run fake-player CODE [count=1..7] [champion=${PICKS.join('|')}] [name=Elf] [server=ws://localhost:8787]

Joins room CODE as players that the bot of the game moves. Create the room on the phone
first: the phone is then the host. They are always ready, and take the places that are
off, then those of bots, and a champion their team does not have yet, or a random one when they play
alone. Ctrl+C stops them.`;

interface Options {
  code: string;
  /** Without one they pick what is missing. */
  champion: ChampionPick | null;
  name: string;
  count: number;
  server: string;
}

function options(args: string[]): Options {
  const found: Options = { code: '', champion: null, name: 'Elf', count: 1, server: SERVER };
  for (const arg of args) {
    const [key, value] = arg.includes('=') ? arg.split('=', 2) : ['code', arg];
    if (key === 'code' && CODE.test(value.toUpperCase())) found.code = value.toUpperCase();
    else if (key === 'champion' && isPick(value)) found.champion = value;
    else if (key === 'name' && /^[A-Za-z0-9 _-]{1,9}$/.test(value)) found.name = value;
    else if (key === 'count' && /^[1-7]$/.test(value)) found.count = Number(value);
    else if (key === 'server' && /^wss?:\/\//.test(value)) found.server = value.replace(/\/$/, '');
    else throw new Error(`Not understood: ${arg}\n\n${usage}`);
  }
  if (!found.code) throw new Error(`Which room? Give its 4 letters.\n\n${usage}`);
  return found;
}

const GOODBYES: Record<Goodbye, string> = {
  full: 'the room is full',
  gone: 'there is no such room. Create it on the phone first',
  taken: 'the code is taken',
  moved: 'someone else plays with its key',
  old: 'the server is newer than this script: pull and try again',
  flood: 'it sent too much',
};
/** Seconds between two that join, so that each sees what the last one took. */
const JOIN_EVERY = 0.4;

const map = parseMap(arena01);

/** One fake player, with its own line to the server. */
class FakePlayer {
  private client!: OnlineClient;
  private bot: Bot | null = null;
  private view: BotView | null = null;
  private match: OnlineMatch | null = null;
  private doneAt = -1;
  private tries = 0;
  private champion: ChampionPick;
  private picked: boolean;
  /** The same for as long as it runs, so it gets its place back after a lost line. */
  private readonly key = crypto.randomUUID().replaceAll('-', '');
  /** The server does not want it, or it left. */
  done = false;
  /** The last room line it printed, so that the same one is not printed again. */
  private said = '';
  private readonly events: SimEvent[] = [];
  private last = performance.now() / 1000;

  constructor(private readonly options: Options, private readonly name: string, private readonly seed: number) {
    this.champion = options.champion ?? 'random';
    this.picked = options.champion !== null;
    this.connect();
  }

  /** Leaves the room, so that its place is free at once. */
  quit(): void {
    this.done = true;
    this.client.quit();
  }

  private log(text: string): void {
    console.log(`${new Date().toLocaleTimeString()} ${this.name}: ${text}`);
  }

  private connect(): void {
    const { code, server } = this.options;
    const socket = new SocketConnection(`${server}/room/${code}`);
    socket.onClose = () => {
      this.client.poll(performance.now() / 1000);
      if (this.done) return;
      this.match = null;
      const wait = Math.min(10, 2 ** this.tries++);
      this.log(`line lost, trying again in ${wait} s`);
      setTimeout(() => this.connect(), wait * 1000);
    };
    const client = new OnlineClient(map, socket, {
      intent: () => (this.bot && this.view && !this.match?.world.startsIn ? this.bot.think(this.view) : IDLE),
      stepped: () => {},
    });
    client.onRoom = (room) => {
      if (this.tries > 0) this.log(`back in room ${code}`);
      this.tries = 0;
      const me = room.players.find((p) => p.id === room.you);
      // A champion that its team lacks, bots too. Nobody knows what the other teams picked.
      if (me && !this.picked) {
        const team = room.players.filter((p) => p !== me && p.team === me.team).map((p) => p.champion);
        const taken = [...team, ...(room.plan.bots[me.team - 1] ?? [])];
        this.champion = (taken.length && CHAMPION_KEYS.find((key) => !taken.includes(key))) || 'random';
        this.picked = true;
        client.pick(this.champion);
      }
      // The server ended the match, because no person played.
      if (this.match && !room.playing && this.match.world.resultFor(this.match.me.team) === 'playing') {
        this.log('match ended, nobody played');
        this.match = null;
        this.bot = null;
        client.leave();
      }
      // Always wants the next match, as soon as it is out of the last one.
      if (me && !me.ready && !this.match) client.setReady(true);
      const line =
        `room ${code}: ${matchName(new Lobby(room.plan, [...room.players]).teams)}, ${room.players.map((p) => `${p.name} (${p.champion ?? 'hidden'}, team ${p.team})`).join(', ')}` +
        (me && !room.players.some((p) => p !== me && !p.ready) ? '' : '. Waiting for the others.');
      if (line !== this.said) this.log(line);
      this.said = line;
    };
    client.onBye = (why) => {
      this.done = true;
      this.log(GOODBYES[why]);
    };
    client.onMatch = (match) => {
      this.match = match;
      this.doneAt = -1;
      this.bot = new Bot(match.me.id, this.seed + Date.now());
      const { world } = match;
      this.view = { map: world.map, arena: world.arena, units: world.units, solids: world.solids, paths: world.arena.paths, traps: world.traps };
      this.log(`match on, as ${match.me.def.name}`);
    };
    client.hello({ key: this.key, name: this.name, champion: this.champion, guest: true });
    this.client = client;
  }

  /** Called every frame. */
  frame(): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    this.client.poll(now);
    const { match } = this;
    if (!match) return;
    // The view keeps the same arrays, but online the list of units can be replaced.
    if (this.view) this.view.units = match.world.units;
    this.events.length = 0;
    match.advance(dt, this.events);
    const result = match.world.resultFor(match.me.team);
    if (result === 'playing') return;
    if (this.doneAt < 0) {
      this.doneAt = now;
      const numbers = this.client.numbers;
      this.log(
        `${result}` +
          (numbers ? `, ping ${numbers.ping?.toFixed(0) ?? '?'} ms, ${numbers.fixes} fixes, biggest ${numbers.biggest.toFixed(2)}` : ''),
      );
    } else if (now - this.doneAt > RESULT_WAIT) {
      this.match = null;
      this.bot = null;
      this.client.leave();
    }
  }
}

/** @returns what to call before the end, so that the places are free at once */
export function fakePlayer(args: string[]): () => void {
  const found = options(args);
  console.log(`Joining room ${found.code} on ${found.server}. Ctrl+C stops.`);
  const players: FakePlayer[] = [];
  for (let i = 0; i < found.count; i++) {
    const name = found.count > 1 ? `${found.name} ${i + 1}` : found.name;
    setTimeout(() => players.push(new FakePlayer(found, name, i * 7919)), i * JOIN_EVERY * 1000);
  }
  const timer = setInterval(() => {
    for (const p of players) p.frame();
    if (players.length === found.count && players.every((p) => p.done)) clearInterval(timer);
  }, 1000 / FPS);
  return () => players.forEach((p) => p.quit());
}

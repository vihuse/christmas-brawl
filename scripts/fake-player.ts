// A fake player for testing rooms alone: it joins a room over the real server, like a phone,
// and plays with the bot of the game. It sees only what the server sends its team.
// Run with `npm run fake-player CODE`; see `usage` below for the options.
import { CHAMPIONS, type ChampionKey } from '../src/data/champions';
import { arena01 } from '../src/data/maps/arena01';
import { OnlineClient } from '../src/net/client';
import type { OnlineMatch } from '../src/net/onlineMatch';
import { SocketConnection } from '../src/net/socket';
import { Bot, type BotView } from '../src/sim/bot';
import { parseMap } from '../src/sim/map';
import { PathFinder } from '../src/sim/path';
import { IDLE } from '../src/sim/unit';
import type { SimEvent } from '../src/sim/world';

const SERVER = 'wss://christmas-brawl.christmas-brawl.workers.dev';
/** Frames per second of the fake player. A phone draws more, but the sim steps 30 times a second anyway. */
const FPS = 60;
/** Seconds after its result before it goes back to the room, as a person would. */
const RESULT_WAIT = 3;
const CODE = /^[A-Z]{4}$/;

const usage = `npm run fake-player CODE [champion=archer|tank] [name=Elf] [count=1..3] [server=ws://localhost:8787]

Joins room CODE as a player that the bot of the game moves. Create the room on the phone
first: the phone is then the host and starts the matches. Ctrl+C stops it.`;

interface Options {
  code: string;
  champion: ChampionKey;
  name: string;
  count: number;
  server: string;
}

function options(args: string[]): Options {
  const found: Options = { code: '', champion: 'archer', name: 'Elf', count: 1, server: SERVER };
  for (const arg of args) {
    const [key, value] = arg.includes('=') ? arg.split('=', 2) : ['code', arg];
    if (key === 'code' && CODE.test(value.toUpperCase())) found.code = value.toUpperCase();
    else if (key === 'champion' && value in CHAMPIONS) found.champion = value as ChampionKey;
    else if (key === 'name' && /^[A-Za-z0-9 _-]{1,9}$/.test(value)) found.name = value;
    else if (key === 'count' && /^[1-3]$/.test(value)) found.count = Number(value);
    else if (key === 'server' && /^wss?:\/\//.test(value)) found.server = value.replace(/\/$/, '');
    else throw new Error(`Not understood: ${arg}\n\n${usage}`);
  }
  if (!found.code) throw new Error(`Which room? Give its 4 letters.\n\n${usage}`);
  return found;
}

const map = parseMap(arena01);

/** One fake player, with its own line to the server. */
class FakePlayer {
  private client!: OnlineClient;
  private bot: Bot | null = null;
  private view: BotView | null = null;
  private match: OnlineMatch | null = null;
  private doneAt = -1;
  private tries = 0;
  /** The last room line it printed, so that the same one is not printed again. */
  private said = '';
  private readonly events: SimEvent[] = [];
  private last = performance.now() / 1000;

  constructor(private readonly options: Options, private readonly name: string, private readonly seed: number) {
    this.connect();
  }

  private log(text: string): void {
    console.log(`${new Date().toLocaleTimeString()} ${this.name}: ${text}`);
  }

  private connect(): void {
    const { code, server, champion } = this.options;
    const socket = new SocketConnection(`${server}/room/${code}`);
    socket.onClose = () => {
      this.match = null;
      const wait = Math.min(10, 2 ** this.tries++);
      this.log(`line lost, trying again in ${wait} s`);
      setTimeout(() => this.connect(), wait * 1000);
    };
    const client = new OnlineClient(map, socket, {
      intent: () => (this.bot && this.view ? this.bot.think(this.view) : IDLE),
      stepped: () => {},
    });
    client.onRoom = (room) => {
      if (this.tries > 0) this.log(`back in room ${code}`);
      this.tries = 0;
      const me = room.players.find((p) => p.id === room.you);
      const host = room.players.find((p) => p.id === room.host);
      const line =
        `room ${code}: ${room.mode}, ${room.players.map((p) => `${p.name} (${p.champion}, team ${p.team})`).join(', ')}` +
        (me && host && host !== me ? `. ${host.name} starts.` : '');
      if (line !== this.said) this.log(line);
      this.said = line;
    };
    client.onFull = () => this.log(`room ${code} is full`);
    client.onMatch = (match) => {
      this.match = match;
      this.doneAt = -1;
      this.bot = new Bot(match.me.id, this.seed + Date.now());
      const { world } = match;
      this.view = { map: world.map, units: world.units, solids: world.solids, paths: new PathFinder(world.map, world.solids) };
      this.log(`match on, as ${match.me.def.name}`);
    };
    client.hello(this.name);
    client.pick(champion);
    this.client = client;
  }

  /** Called every frame. */
  frame(): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    this.client.poll(now);
    const { match } = this;
    if (!match || this.client.waiting) return;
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

export function fakePlayer(args: string[]): void {
  const found = options(args);
  console.log(`Joining room ${found.code} on ${found.server}. Ctrl+C stops.`);
  const players = Array.from(
    { length: found.count },
    (_, i) => new FakePlayer(found, found.count > 1 ? `${found.name} ${i + 1}` : found.name, i * 7919),
  );
  setInterval(() => {
    for (const p of players) p.frame();
  }, 1000 / FPS);
}

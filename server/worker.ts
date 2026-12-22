// The online server on Cloudflare: one Durable Object per room, named by its code. All the game
// is in src/net and src/sim; this file only connects them to Cloudflare's WebSockets, storage
// and timers.
import { DurableObject } from 'cloudflare:workers';
import { arena01 } from '../src/data/maps/arena01';
import { PROTOCOL } from '../src/net/messages';
import { Room, type Line, type SavedRoom, type Seat } from '../src/net/room';
import { parseMap } from '../src/sim/map';
import { STEP } from '../src/sim/world';

/** /room/ABCD: four capital letters. */
const ROOM_PATH = /^\/room\/([A-Z]{4})$/;
const map = parseMap(arena01);
/** After a longer stall the match goes on from where it was, as it does in the page. */
const MOST_BEHIND = 500;
const STEP_MS = STEP * 1000;

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const code = ROOM_PATH.exec(new URL(request.url).pathname)?.[1];
    if (!code) return new Response('Christmas Brawl server', { status: 404 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

/**
 * One room. Between matches nothing runs, so Cloudflare may put it to sleep (hibernation) with
 * the phones still connected: who is in the room is in storage, and each WebSocket knows its
 * player. An alarm wakes it when the countdown ends, or when a place, the host or the whole room expires. During a match a
 * timer keeps it awake.
 */
export class GameRoom extends DurableObject<Env> {
  private readonly room = new Room(map, {
    log: (line) => console.log(line),
    failed: (error) => console.error('match stopped by an error:', error instanceof Error ? error.stack : error),
  });
  private readonly seats = new Map<WebSocket, Seat>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saved = '';
  private alarmAt: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alives from the phones are answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      let saved = await ctx.storage.get<string>('room');
      // Written by another version of the server: its players have to reload their page anyway.
      if (saved && (JSON.parse(saved) as Partial<SavedRoom>).v !== PROTOCOL) {
        await ctx.storage.deleteAll();
        saved = undefined;
      }
      this.alarmAt = await ctx.storage.getAlarm();
      const open = ctx.getWebSockets().flatMap((ws) => {
        const player = (ws.deserializeAttachment() as { player?: unknown } | null)?.player;
        if (saved && typeof player === 'number') return [{ ws, player, line: this.line(ws) }];
        ws.close(1000, 'unknown');
        return [];
      });
      if (!saved) return;
      this.saved = saved;
      this.room.load(JSON.parse(saved) as SavedRoom, open).forEach((seat, i) => this.seats.set(open[i].ws, seat));
    });
  }

  fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.seats.set(server, this.room.connect(this.line(server)));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const seat = this.seats.get(ws);
    if (!seat || typeof message !== 'string') return;
    const before = seat.player;
    seat.receive(message);
    if (seat.player !== before) ws.serializeAttachment({ player: seat.player });
    // Inputs change nothing worth keeping, and come 15 times per second.
    if (!message.startsWith('{"t":"input"')) this.remember();
    this.run();
  }

  webSocketClose(ws: WebSocket): void {
    this.drop(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.drop(ws);
  }

  alarm(): void {
    this.alarmAt = null;
    this.room.upkeep();
    this.remember();
    // The countdown may just have ended.
    this.run();
  }

  private line(ws: WebSocket): Line {
    return {
      send: (text) => {
        try {
          ws.send(text);
        } catch {
          // Closing already; webSocketClose cleans up.
        }
      },
      close: () => ws.close(1000, 'bye'),
      heard: () => this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0,
    };
  }

  private drop(ws: WebSocket): void {
    this.seats.get(ws)?.closed();
    this.seats.delete(ws);
    this.remember();
  }

  /** Writes down what has to survive a sleep, if it changed, and when to wake up for it. */
  private remember(): void {
    const state = this.room.save();
    const text = state ? JSON.stringify(state) : '';
    if (text !== this.saved) {
      this.saved = text;
      if (text) void this.ctx.storage.put('room', text);
      // Nobody came back for 10 minutes: the code is free again.
      else {
        this.alarmAt = null;
        void this.ctx.storage.deleteAll();
      }
    }
    const { due } = this.room;
    // Waking up too early is harmless, so a later time alone is no reason to write.
    if (due === null || (this.alarmAt !== null && this.alarmAt <= due)) return;
    this.alarmAt = due;
    void this.ctx.storage.setAlarm(due);
  }

  /**
   * Steps the match 30 times per second while it lasts, then lets the room sleep. Each step has
   * its own time: a timer every 33 ms would skip a step every few seconds, and everyone would
   * see the others stutter.
   */
  private run(): void {
    if (this.timer || !this.room.playing) return;
    let next = Date.now() + STEP_MS;
    let { current } = this.room;
    const tick = () => {
      const now = Date.now();
      if (now - next > MOST_BEHIND) next = now;
      for (; next <= now && this.room.playing; next += STEP_MS) this.room.step();
      // The next match can begin while the last one still runs. After a restart the room has to know which one is lost.
      if (this.room.playing && this.room.current !== current) {
        ({ current } = this.room);
        this.remember();
      }
      if (this.room.playing) {
        this.timer = setTimeout(tick, Math.ceil(next - now));
        return;
      }
      this.timer = null;
      this.remember();
    };
    this.timer = setTimeout(tick, STEP_MS);
  }
}

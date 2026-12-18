// The online server on Cloudflare: one Durable Object per room, named by its code. All the game
// is in src/net and src/sim; this file only connects them to Cloudflare's WebSockets and timers.
import { DurableObject } from 'cloudflare:workers';
import { arena01 } from '../src/data/maps/arena01';
import { MODES, type ModeKey } from '../src/data/modes';
import { Room, type SavedPlayer, type Seat } from '../src/net/room';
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
 * the phones still connected; each WebSocket keeps its player, and storage the mode. During a
 * match a 30 Hz timer keeps it awake.
 */
export class GameRoom extends DurableObject<Env> {
  private readonly room = new Room(map);
  private readonly seats = new Map<WebSocket, Seat>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private mode: ModeKey | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alives from the phones are answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      const mode = await ctx.storage.get<string>('mode');
      if (mode && Object.hasOwn(MODES, mode)) this.room.savedMode = this.mode = mode as ModeKey;
      for (const ws of ctx.getWebSockets()) {
        const saved = ws.deserializeAttachment() as SavedPlayer | null;
        if (saved) this.seat(ws, saved);
      }
    });
  }

  fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.seat(server);
    this.remember();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const seat = this.seats.get(ws);
    if (!seat || typeof message !== 'string') return;
    seat.receive(message);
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

  private seat(ws: WebSocket, saved?: SavedPlayer): void {
    const send = (text: string) => {
      try {
        ws.send(text);
      } catch {
        // Closing already; webSocketClose cleans up.
      }
    };
    const seat = this.room.join(send, saved);
    if (seat) this.seats.set(ws, seat);
    else ws.close(1000, 'full');
  }

  private drop(ws: WebSocket): void {
    this.seats.get(ws)?.leave();
    this.seats.delete(ws);
    this.remember();
  }

  /** What has to survive a sleep: each player on their WebSocket, and the mode. */
  private remember(): void {
    for (const [ws, seat] of this.seats) ws.serializeAttachment(seat.saved());
    const mode = this.room.savedMode;
    if (mode === this.mode) return;
    this.mode = mode;
    void this.ctx.storage.put('mode', mode);
  }

  /** Steps the match 30 times per second while it lasts, then lets the room sleep. */
  private run(): void {
    if (this.timer || !this.room.playing) return;
    let last = Date.now();
    let owed = 0;
    this.timer = setInterval(() => {
      const now = Date.now();
      owed += Math.min(now - last, MOST_BEHIND);
      last = now;
      while (owed >= STEP_MS && this.room.playing) {
        owed -= STEP_MS;
        this.room.step();
      }
      if (this.room.playing) return;
      clearInterval(this.timer!);
      this.timer = null;
      this.remember();
    }, STEP_MS);
  }
}

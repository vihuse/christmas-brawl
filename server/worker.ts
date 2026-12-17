// The online server on Cloudflare. For now only the message-counting test of M7.2 step 1
// (docs/m7-plan.md): does the free daily limit of 100,000 requests count every incoming
// WebSocket message, or 20 of them as one? Rooms come after that answer.
import { DurableObject } from 'cloudflare:workers';

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/count') return env.COUNTER.get(env.COUNTER.idFromName('test')).fetch(request);
    return new Response('Christmas Brawl server', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** Counts every message it gets, and says the count every 1000 and when asked. */
export class Counter extends DurableObject<Env> {
  private count = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.count = (await ctx.storage.get<number>('count')) ?? 0;
    });
  }

  fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    // The Hibernation API, as the rooms will use it.
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'count') return ws.send(JSON.stringify({ count: this.count }));
    if (message === 'timer') return this.timeTimer(ws);
    this.count++;
    if (this.count % 1000 === 0) {
      // Rarely, so that storage writes (100,000 a day) do not matter.
      await this.ctx.storage.put('count', this.count);
      ws.send(JSON.stringify({ count: this.count }));
    }
  }

  /** Runs a 30 Hz timer for 10 s, as a room will, and says how evenly it came. */
  private timeTimer(ws: WebSocket): void {
    const gaps: number[] = [];
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      gaps.push(now - last);
      last = now;
      if (gaps.length < 300) return;
      clearInterval(timer);
      gaps.sort((a, b) => a - b);
      const at = (share: number) => gaps[Math.floor(share * (gaps.length - 1))];
      ws.send(JSON.stringify({ timer: { ticks: gaps.length, median: at(0.5), p95: at(0.95), max: at(1) } }));
    }, 1000 / 30);
  }
}

// The line to the real server: a WebSocket. Messages wait until the frame asks for them,
// as with the line inside the page.
import type { Connection } from './connection';

export type SocketState = 'connecting' | 'open' | 'closed';

/** Seconds between two keep-alives outside matches. The server answers them without waking up. */
const KEEP_ALIVE = 30;
/** Answered by Cloudflare itself (`setWebSocketAutoResponse` in server/worker.ts). */
export const KEEP_ALIVE_TEXT = 'ping';
/** Seconds to wait for the line to open. A server that hangs would otherwise keep it opening forever. */
const OPEN_WITHIN = 8;
/** Seconds to wait for the answer to a keep-alive. Without one the line is dead, even if nobody said so. */
const ANSWER_WITHIN = 6;

export class SocketConnection implements Connection {
  private readonly socket: WebSocket;
  private readonly unsent: string[] = [];
  private readonly arrived: string[] = [];
  private lastSent = 0;
  private asked = 0;
  private polled = 0;
  state: SocketState = 'connecting';
  /** Called once when the line is gone, for whatever reason. */
  onClose: () => void = () => {};

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.addEventListener('open', () => {
      this.state = 'open';
      for (const text of this.unsent.splice(0)) this.socket.send(text);
    });
    this.socket.addEventListener('message', (e) => {
      this.asked = 0;
      if (typeof e.data === 'string' && e.data !== 'pong') this.arrived.push(e.data);
    });
    this.socket.addEventListener('close', () => this.lose());
    this.socket.addEventListener('error', () => this.lose());
    setTimeout(() => this.state === 'connecting' && this.lose(), OPEN_WITHIN * 1000);
  }

  send(text: string): void {
    this.lastSent = Date.now();
    if (this.state === 'open') this.socket.send(text);
    else if (this.state === 'connecting') this.unsent.push(text);
  }

  poll(_now: number, receive: (text: string) => void): void {
    const now = Date.now();
    // While the page was hidden an answer may have come that it has not read yet.
    if (this.asked && now - this.polled > 1000) this.asked = now;
    this.polled = now;
    // Some mobile networks close a line that stays quiet for minutes.
    if (this.state === 'open' && now - this.lastSent > KEEP_ALIVE * 1000) this.check();
    if (this.asked && now - this.asked > ANSWER_WITHIN * 1000) this.lose();
    for (const text of this.arrived.splice(0)) receive(text);
  }

  /** Asks for a sign of life, such as after the page was hidden. No answer ends the line. */
  check(): void {
    if (this.state !== 'open') return;
    this.asked ||= Date.now();
    this.send(KEEP_ALIVE_TEXT);
  }

  /** The line is dead: closes it and says so. */
  lose(): void {
    if (this.state === 'closed') return;
    this.close();
    this.onClose();
  }

  close(): void {
    this.state = 'closed';
    this.socket.close();
  }
}

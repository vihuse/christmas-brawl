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

export class SocketConnection implements Connection {
  private readonly socket: WebSocket;
  private readonly unsent: string[] = [];
  private readonly arrived: string[] = [];
  private lastSent = 0;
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
      if (typeof e.data === 'string' && e.data !== 'pong') this.arrived.push(e.data);
    });
    const closed = () => {
      if (this.state === 'closed') return;
      this.state = 'closed';
      this.onClose();
    };
    this.socket.addEventListener('close', closed);
    this.socket.addEventListener('error', closed);
    setTimeout(() => {
      if (this.state !== 'connecting') return;
      this.socket.close();
      closed();
    }, OPEN_WITHIN * 1000);
  }

  send(text: string): void {
    this.lastSent = Date.now();
    if (this.state === 'open') this.socket.send(text);
    else if (this.state === 'connecting') this.unsent.push(text);
  }

  poll(_now: number, receive: (text: string) => void): void {
    // Some mobile networks close a line that stays quiet for minutes.
    if (this.state === 'open' && Date.now() - this.lastSent > KEEP_ALIVE * 1000) this.send(KEEP_ALIVE_TEXT);
    for (const text of this.arrived.splice(0)) receive(text);
  }

  close(): void {
    this.state = 'closed';
    this.socket.close();
  }
}

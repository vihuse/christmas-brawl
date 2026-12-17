// Plays an online match with a clock that is turned by hand, for tests. No waiting.
import type { ChampionKey } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import type { ModeKey } from '../data/modes';
import { parseMap } from '../sim/map';
import { seededRandom } from '../sim/random';
import { IDLE, type Intent } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import { OnlineClient } from './client';
import { NO_LAG, type LagOptions } from './connection';
import { LocalServer } from './localServer';
import type { OnlineMatch } from './onlineMatch';

export const testMap = parseMap(arena01);
const FPS = 90;

/** @param script what the player does, by number of the step */
export function playOnline(
  options: { mode?: ModeKey; champion?: ChampionKey; lag?: Partial<LagOptions>; seed?: number },
  script: (step: number, match: OnlineMatch) => Partial<Intent>,
) {
  const { mode = 'duel', champion = 'archer', lag, seed = 1 } = options;
  const server = new LocalServer(testMap, { ...NO_LAG, ...lag }, 0, seededRandom(seed));
  const received: string[] = [];
  let match: OnlineMatch | undefined;
  let steps = 0;
  const client = new OnlineClient(
    testMap,
    { send: (text) => server.send(text), poll: (now, receive) => server.poll(now, (text) => (received.push(text), receive(text))) },
    { intent: () => ({ ...IDLE, ...script(steps++, match!) }), stepped: () => {} },
  );
  let frame = 0;
  // The menu, where the client gets to know the ping.
  while (frame < 2 * FPS) client.poll(++frame / FPS);
  client.start(mode, champion, (m) => (match = m));
  const events: SimEvent[] = [];
  return {
    server,
    received,
    events,
    get match() {
      return match!;
    },
    get real() {
      return server.room.current!;
    },
    /** @param each runs after every frame */
    run(seconds: number, each?: () => void) {
      for (const end = frame + seconds * FPS; frame < end; ) {
        const now = ++frame / FPS;
        client.poll(now);
        match?.advance(0, events);
        each?.();
      }
    },
    /** The page draws nothing for a while, such as under a prompt, but the server goes on. */
    pause(seconds: number) {
      for (const end = frame + seconds * FPS; frame < end; ) server.run(++frame / FPS);
    },
  };
}

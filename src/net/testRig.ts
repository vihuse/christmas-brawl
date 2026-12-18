// Plays an online match with a clock that is turned by hand, for tests. No waiting.
import { arena01 } from '../data/maps/arena01';
import type { ChampionPick } from '../data/picks';
import { randomBots, type LobbyPlan } from './lobby';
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

/** The player against bots in all other places. */
export const DUEL: LobbyPlan = { places: 2, teamSize: 1, bots: randomBots([0, 1]) };
export const FFA: LobbyPlan = { places: 4, teamSize: 1, bots: randomBots([0, 1, 1, 1]) };
export const KEY = 'test0000000000000000';

/** @param script what the player does, by number of the step */
export function playOnline(
  options: { plan?: LobbyPlan; champion?: ChampionPick; lag?: Partial<LagOptions>; seed?: number },
  script: (step: number, match: OnlineMatch) => Partial<Intent>,
) {
  const { plan = DUEL, champion = 'archer', lag, seed = 1 } = options;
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
  client.onMatch = (m) => (match = m);
  client.hello({ key: KEY, name: 'Ana', champion }, plan);
  // The room, where the client gets to know the ping.
  while (frame < 2 * FPS) client.poll(++frame / FPS);
  client.setReady(true);
  while (!match) client.poll(++frame / FPS);
  const events: SimEvent[] = [];
  return {
    server,
    client,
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

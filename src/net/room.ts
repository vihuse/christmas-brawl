// One room on the server: runs the match, takes Intents, sends each player what their team may see.
import { CHAMPIONS, type ChampionKey } from '../data/champions';
import { MODES } from '../data/modes';
import type { UnitDef } from '../data/types';
import { canSee } from '../sim/targeting';
import type { ArenaMap } from '../sim/map';
import { Match } from '../sim/match';
import type { Intent, Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import { InputQueue } from './inputQueue';
import { readClientMessage, SNAPSHOT_EVERY, type ClientMessage, type ServerMessage, type Snapshot, type WireShot, type WireUnit } from './messages';

const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Someone in the room. */
interface Player {
  send: (message: ServerMessage) => void;
  /** Their unit. Its object stays the same for the whole match, also after its death. */
  unit: Unit | null;
  inputs: InputQueue;
  events: Snapshot['events'];
}

/** The way into a room for one connection. */
export interface Seat {
  /** Takes a message as it came over the line. Ignores anything that makes no sense. */
  receive(text: string): void;
  leave(): void;
}

export class Room {
  private readonly players = new Set<Player>();
  private match: Match | null = null;
  private matchId = 0;
  /** By unit id, also of units that are gone. */
  private defs: UnitDef[] = [];
  private tick = 0;

  /** @param random only picks the seed of each match */
  constructor(private readonly map: ArenaMap, private readonly random: () => number = Math.random) {}

  join(send: (text: string) => void): Seat {
    const player: Player = { send: (m) => send(JSON.stringify(m)), unit: null, inputs: new InputQueue(), events: [] };
    this.players.add(player);
    return {
      receive: (text) => this.receive(player, text),
      leave: () => {
        this.players.delete(player);
        if (!this.players.size) this.match = null;
      },
    };
  }

  /** The running match, for tests. */
  get current(): Match | null {
    return this.match;
  }

  /** Call 30 times per second. */
  step(): void {
    const { match } = this;
    if (!match) return;
    this.tick++;
    const intents = new Map<number, Intent>();
    for (const { unit, inputs } of this.players) {
      const intent = inputs.take(this.tick);
      if (unit) intents.set(unit.id, intent);
    }
    const events = match.step(intents);
    const { units } = match.world;
    for (const player of this.players) {
      const { unit } = player;
      if (!unit) continue;
      for (const e of events) if (mayKnow(unit, e, units)) player.events.push([this.tick, e]);
      if (this.tick % SNAPSHOT_EVERY === 0) this.sendSnapshot(player, unit, match);
    }
  }

  private receive(player: Player, text: string): void {
    const message = readClientMessage(text);
    if (message?.t === 'ping') player.send({ t: 'pong', id: message.id });
    else if (message?.t === 'start') this.start(player, message);
    else if (message?.t === 'leave') this.match = null;
    else if (message?.t === 'input' && message.match === this.matchId) {
      for (const wire of message.i) player.inputs.add(wire, this.tick + 1);
      if (message.p !== undefined) player.send({ t: 'pong', id: message.p });
    }
  }

  private start(player: Player, { ask, mode, champion }: Extract<ClientMessage, { t: 'start' }>): void {
    const match = new Match(this.map, MODES[mode], [{ team: 1, champion }], Math.floor(this.random() * 2 ** 31));
    this.match = match;
    this.matchId++;
    this.tick = 0;
    for (const p of this.players) Object.assign(p, { unit: null, inputs: new InputQueue(), events: [] });
    const { units } = match.world;
    this.defs = units.map((u) => u.def);
    const you = match.people[0];
    player.unit = units[you];
    const keys = Object.keys(CHAMPIONS) as ChampionKey[];
    const slots = units.map(({ team, def }) => ({ team, champion: keys.find((k) => CHAMPIONS[k] === def)! }));
    player.send({ t: 'start', ask, match: this.matchId, mode, slots, you });
  }

  private sendSnapshot(player: Player, me: Unit, { world }: Match): void {
    const { units, projectiles, places } = world;
    player.send({
      t: 'snap',
      match: this.matchId,
      tick: this.tick,
      got: player.inputs.takeArrivals(),
      // The rule that matters most here: what a team cannot see never leaves the server.
      units: units.filter((u) => u !== me && canSee(me.team, u, units)).map(packUnit),
      shots: projectiles.map(({ id, owner, shot, x, z, dir, left }): WireShot => {
        const special = this.defs[owner].basic !== shot;
        return [id, owner, special ? 1 : 0, round(x), round(z), round(dir.x, 5), round(dir.z, 5), round(left)];
      }),
      events: player.events,
      places: [...places],
      me: units.includes(me) ? me.save() : null,
    });
    player.events = [];
  }
}

/** Deaths are known to all, like the places. Everything else only if the team sees the unit. */
function mayKnow(me: Unit, event: SimEvent, units: readonly Unit[]): boolean {
  if (event.type === 'death' || event.unit === me.id) return true;
  const unit = units.find((u) => u.id === event.unit);
  return unit !== undefined && canSee(me.team, unit, units);
}

function packUnit({ id, x, z, facing, gait, hp, regenerating, status }: Unit): WireUnit {
  return [
    id, round(x), round(z), round(facing), round(gait, 2),
    // Rounded up, or someone with a sliver of HP left would look dead.
    Math.ceil(hp * 10) / 10,
    regenerating ? 1 : 0,
    status.save().map(([kind, left, amount]) => [kind, round(left, 2), amount]),
  ];
}

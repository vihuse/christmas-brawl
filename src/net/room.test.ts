import { describe, expect, it } from 'vitest';
import { arena01 } from '../data/maps/arena01';
import { TEAM_SIZES, teamsOf } from '../data/modes';
import { CHAMPION_KEYS } from '../data/picks';
import { RESPAWN } from '../data/rules';
import { parseMap } from '../sim/map';
import { STEP } from '../sim/world';
import { botsPlan, type LobbyPlan } from './lobby';
import { PROTOCOL, type Goodbye, type RoomMessage, type ServerMessage, type Snapshot, type StartMessage } from './messages';
import { COUNTDOWN, Room, type Line, type SavedRoom, type Seat } from './room';

const map = parseMap(arena01);
/** A free-for-all where the host turns off every bot once a friend is there. See `Rig.connect`. */
const EMPTY = botsPlan(1, undefined, {});
const PAIRS = botsPlan(2, 2, {});
const FULL_PAIRS = botsPlan(2, undefined, {});
const randomBots = (...counts: number[]) => counts.map((n) => Array(n).fill('random'));
const EMPTY_TEAMS = [1, 2, 3, 4, 5, 6, 7, 8];
const SECOND = 1000;

/** A server with one room and a clock that is turned by hand. */
class Rig {
  now = 1_000_000;
  /** @param luck what the server's random always says, from 0 to 1 */
  constructor(public luck = 0.5) {}
  readonly log: string[] = [];
  room: Room = this.make();
  /** Turns off all bots, as the host who made the room with EMPTY. */
  private noBots = () => {};

  private make(): Room {
    return new Room(map, { count: 0, random: () => this.luck, now: () => this.now, log: (line) => this.log.push(line) });
  }

  /** One line of a device. The first device makes the room. */
  connect(name: string, plan?: LobbyPlan, guest = false, key = `${name.toLowerCase()}0000000000000000`.slice(0, 16)) {
    const got: ServerMessage[] = [];
    let open = true;
    const line: Line = { send: (text) => got.push(JSON.parse(text)), close: () => (open = false) };
    const seat: Seat = this.room.connect(line);
    const last = <T extends ServerMessage>(t: T['t']) => got.filter((m) => m.t === t).at(-1) as T | undefined;
    const say = (m: object) => seat.receive(JSON.stringify(m));
    say({ t: 'hello', v: PROTOCOL, key, name, champion: 'archer', guest, ...(plan && { plan }) });
    if (plan === EMPTY) this.noBots = () => EMPTY_TEAMS.forEach((team) => say({ t: 'turn', team, on: false }));
    else if (plan) this.noBots = () => {};
    else this.noBots();
    return {
      name,
      seat,
      line,
      got,
      say,
      get open() {
        return open;
      },
      get room() {
        return last<RoomMessage>('room')!;
      },
      get start() {
        return last<StartMessage>('start');
      },
      get bye(): Goodbye | undefined {
        return last<Extract<ServerMessage, { t: 'bye' }>>('bye')?.why;
      },
      get snapshot() {
        return last<Snapshot>('snap');
      },
      get isHost() {
        return this.room.host === this.room.you;
      },
      /** The line breaks without a word. */
      drop: () => seat.closed(),
      /** An input for the next step, so that nobody is taken for gone. @param move whether someone touches the stick */
      input: (move = 0) => {
        const tick = (this.room as unknown as { tick: number }).tick + 1;
        say({ t: 'input', match: last<StartMessage>('start')!.match, i: [[tick, move, 0, null, null, 0, 0]] });
      },
    };
  }

  /** Time in the room screen. */
  wait(ms: number): void {
    for (const end = this.now + ms; this.now < end; ) {
      const due = this.room.due;
      this.now = due !== null && due < end ? Math.max(this.now, due) : end;
      this.room.upkeep();
    }
  }

  /** Everyone given is ready, and the countdown passes. */
  go(...all: { say(m: object): void }[]): void {
    for (const p of all) p.say({ t: 'ready', on: true });
    if (this.room.playing) this.play(COUNTDOWN / SECOND + 0.1);
    // A match that was decided may end meanwhile; the countdown goes on.
    if (!this.room.playing) this.wait(COUNTDOWN);
  }

  /** Time in a match. @param there who keeps sending */
  play(seconds: number, ...there: { input(): void }[]): void {
    for (let i = 0; i < seconds * 30 && this.room.playing; i++) {
      this.now += 1000 / 30;
      for (const p of there) p.input();
      this.room.step();
    }
  }

  /** The server sleeps and wakes up. Lines that are not given are lost meanwhile. */
  restart(open: { seat: Seat; line: Line }[] = []): Seat[] {
    const saved = JSON.parse(JSON.stringify(this.room.save())) as SavedRoom;
    const lines = open.map(({ seat, line }) => ({ line, player: seat.player! }));
    this.room = this.make();
    return this.room.load(saved, lines);
  }

  /** Everyone stays alive, whatever the bots do. */
  nobodyDies(): void {
    for (const u of this.room.current!.world.units) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {}, configurable: true });
  }
}

const names = (m: RoomMessage) => m.players.map((p) => p.name);

describe('Room: who is in it', () => {
  it('tells everyone, with who made it as host', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    b.say({ t: 'pick', champion: 'tank' });
    expect(a.isHost).toBe(true);
    expect(b.isHost).toBe(false);
    expect(a.room.players).toEqual([
      { id: 1, name: 'Ana', champion: 'archer', team: 1, away: false, ready: false },
      { id: 2, name: 'Bo', champion: null, team: 2, away: false, ready: false },
    ]);
    // The secrets of the others stay secret.
    expect(JSON.stringify(b.got)).not.toContain('ana0000');
  });

  it('has to be made before anyone can join, and keeps its code for itself', () => {
    const rig = new Rig();
    const early = rig.connect('Bo');
    expect(early.bye).toBe('gone');
    expect(early.open).toBe(false);
    rig.connect('Ana', EMPTY);
    expect(rig.connect('Cy', EMPTY).bye).toBe('taken');
    expect(rig.connect('Bo').room.players).toHaveLength(2);
  });

  it('gives a friend a place that is off, then that of a bot, and turns people away when all have people', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', botsPlan(1, 3, {}));
    rig.connect('Bo');
    expect(a.room.players[1].team).toBe(4);
    expect(a.room.plan.bots).toEqual(randomBots(0, 1, 1, 0, 0, 0, 0, 0));
    for (const name of ['Cy', 'Di', 'Ed', 'Flo']) rig.connect(name);
    expect(a.room.plan.bots).toEqual(randomBots(0, 1, 1, 0, 0, 0, 0, 0));
    rig.connect('Gus');
    expect(a.room.plan.bots).toEqual(randomBots(0, 0, 1, 0, 0, 0, 0, 0));
    rig.connect('Hal');
    expect(rig.connect('Ida').bye).toBe('full');
    expect(names(a.room)).toHaveLength(8);
    expect(new Set(a.room.players.map((p) => p.team)).size).toBe(8);
  });

  it('tells an old page to reload, and stops one that sends far too much', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const got: string[] = [];
    rig.room.connect({ send: (t) => got.push(t), close: () => {} }).receive('{"t":"hello","name":"Old"}');
    expect(got).toEqual(['{"t":"bye","why":"old"}']);
    for (let i = 0; i < 500; i++) a.say({ t: 'ping', id: i });
    expect(a.bye).toBe('flood');
  });
});

describe('Room: what everyone picks', () => {
  /** The lines of a device that say which champion someone picked. */
  const heard = (got: ServerMessage[]) => JSON.stringify(got.filter((m) => m.t !== 'start'));

  it('never tells the pick of a person to other teams before the match', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    // All others have an archer or a hidden pick, so a tank anywhere is a leak.
    b.say({ t: 'pick', champion: 'tank' });
    expect(b.room.players.map((p) => p.champion)).toEqual([null, 'tank']);
    a.say({ t: 'ready', on: true });
    b.say({ t: 'ready', on: true });
    expect(rig.room.playing).toBe(false);
    expect(heard(a.got)).not.toContain('tank');
    rig.wait(COUNTDOWN * SECOND + 100);
    expect(a.start!.slots.map((s) => s.champion)).toEqual(['archer', 'tank']);
    // Nor after it, for the next match.
    expect(heard(a.got)).not.toContain('tank');
    b.drop();
    expect(heard(a.got)).not.toContain('tank');
  });

  it('tells it to the own team, and hides it again from who changes sides', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', FULL_PAIRS);
    const b = rig.connect('Bo');
    b.say({ t: 'pick', champion: 'tank' });
    expect(a.room.players.map((p) => p.champion)).toEqual(['archer', 'tank']);
    b.say({ t: 'team', team: 2 });
    expect(a.room.players.map((p) => p.champion)).toEqual(['archer', null]);
    expect(b.room.players.map((p) => p.champion)).toEqual([null, 'tank']);
  });

  it('lets only the host pick for bots, in sight of all, and they play it', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', FULL_PAIRS);
    const b = rig.connect('Bo');
    b.say({ t: 'botPick', team: 2, nth: 0, champion: 'archer' });
    a.say({ t: 'botPick', team: 2, nth: 1, champion: 'tank' });
    a.say({ t: 'botPick', team: 2, nth: 2, champion: 'tank' });
    expect(b.room.plan.bots).toEqual([[], ['random', 'tank'], ['random', 'random'], ['random', 'random']]);
    a.say({ t: 'botPick', team: 2, nth: 0, champion: 'tank' });
    rig.go(a, b);
    expect(a.start!.slots.slice(2, 4).map((s) => s.champion)).toEqual(['tank', 'tank']);
  });

  it('turns a random pick into a champion only as the match starts', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    for (const p of [a, b]) p.say({ t: 'pick', champion: 'random' });
    expect(a.room.players[0].champion).toBe('random');
    rig.go(a, b);
    for (const { champion } of a.start!.slots) expect(CHAMPION_KEYS).toContain(champion);
    expect(a.start!.slots).toEqual(b.start!.slots);
    // The next match is a surprise again.
    expect(a.room.players[0].champion).toBe('random');
  });

  it('has every champion, for people, for bots and at random', () => {
    const found = new Set<string>();
    for (const champion of CHAMPION_KEYS) {
      const rig = new Rig(found.size / 20);
      const a = rig.connect('Ana', FULL_PAIRS);
      const b = rig.connect('Bo');
      a.say({ t: 'pick', champion });
      b.say({ t: 'pick', champion });
      a.say({ t: 'botPick', team: 2, nth: 0, champion });
      expect(a.room.players.map((p) => p.champion)).toEqual([champion, champion]);
      rig.go(a, b);
      expect(a.start!.slots.slice(0, 3).map((s) => s.champion)).toEqual([champion, champion, champion]);
      for (const slot of a.start!.slots.slice(3)) found.add(slot.champion);
    }
    for (let i = 0; i < 20 && found.size < CHAMPION_KEYS.length; i++) {
      const rig = new Rig(i / 20);
      const a = rig.connect('Ana', FULL_PAIRS);
      rig.go(a, rig.connect('Bo'));
      for (const slot of a.start!.slots) found.add(slot.champion);
    }
    expect([...found].sort()).toEqual([...CHAMPION_KEYS].sort());
  });

  it('says nothing about skeletons in the start of a match, also to who comes back into it', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    b.say({ t: 'pick', champion: 'necromancer' });
    rig.go(a, b);
    const { world } = rig.room.current!;
    world.summon(world.players[1]);
    rig.play(1, a, b);
    a.say({ t: 'leave' });
    a.say({ t: 'return' });
    expect(a.start!.slots).toHaveLength(2);
    expect(a.start!.gone).toEqual([]);
  });
});

describe('Room: where the teams start', () => {
  it('is by chance in every match, the same for everyone there and for who comes back', () => {
    const rig = new Rig();
    const [a, b] = [rig.connect('Ana', EMPTY), rig.connect('Bo')];
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      rig.luck = i / 12;
      rig.go(a, b);
      const { starts, world } = rig.room.current!;
      seen.add(starts.join());
      expect(a.start!.starts).toEqual(starts);
      expect(b.start!.starts).toEqual(starts);
      a.say({ t: 'leave' });
      a.say({ t: 'return' });
      expect(a.start!.starts).toEqual(starts);
      world.players[0].status.clear();
      world.damage(world.players[0], 1e9);
      rig.play(3, a, b);
      expect(rig.room.playing).toBe(false);
    }
    expect(seen.size).toBe(2);
  });
});

describe('Room: what the host sets up', () => {
  it('puts two friends together in teams, and bots against them', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    a.say({ t: 'plan', plan: PAIRS });
    expect(b.room.players.map((p) => p.team)).toEqual([1, 1]);
    expect(b.room.plan.bots).toEqual(randomBots(0, 2, 0, 0));
    rig.go(a, b);
    expect(a.start!.slots.map((s) => s.team)).toEqual([1, 1, 2, 2]);
    expect([a.start!.you, b.start!.you]).toEqual([0, 1]);
  });

  it('listens only to the host, and never throws anyone out', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    rig.connect('Cy');
    b.say({ t: 'plan', plan: PAIRS });
    b.say({ t: 'turn', team: 4, on: true });
    a.say({ t: 'turn', team: 2, on: false });
    expect(b.room.plan).toEqual({ teamSize: 1, off: [3, 4, 5, 6, 7, 8], bots: randomBots(0, 0, 0, 0, 0, 0, 0, 0) });
    for (const name of ['Di', 'Ed', 'Flo', 'Gus']) rig.connect(name);
    // Seven people do not fit into two teams of 3.
    a.say({ t: 'plan', plan: botsPlan(3) });
    expect(a.room.plan.teamSize).toBe(1);
  });

  it('leaves places that are off out of the match', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', botsPlan(1, 5, {}));
    const b = rig.connect('Bo');
    a.say({ t: 'turn', team: 3, on: false });
    rig.go(a, b);
    expect(a.start!.slots.map((s) => s.team)).toEqual([1, 2, 4, 5, 6]);
  });

  it('puts who joins beside the host, wherever the host is and whoever is off', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', PAIRS);
    a.say({ t: 'team', team: 2 });
    rig.connect('Bo');
    rig.connect('Cy');
    expect(a.room.players.map((p) => p.team)).toEqual([2, 2, 3]);
  });

  it('lets people change teams, also with a bot', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', FULL_PAIRS);
    const b = rig.connect('Bo');
    expect(a.room.players.map((p) => p.team)).toEqual([1, 1]);
    b.say({ t: 'team', team: 2 });
    expect(a.room.players.map((p) => p.team)).toEqual([1, 2]);
    expect(a.room.plan.bots).toEqual(randomBots(1, 1, 2, 2));
    b.say({ t: 'team', team: 5 });
    expect(a.room.players[1].team).toBe(2);
  });

  it('plays with 8 people, and with two teams of 3', () => {
    for (const teamSize of TEAM_SIZES) {
      const rig = new Rig();
      const count = teamsOf(teamSize) * teamSize;
      const all = 'Ana Bo Cy Di Ed Flo Gus Hal'.split(' ').slice(0, count).map((name, i) => rig.connect(name, i ? undefined : botsPlan(teamSize, undefined, {})));
      rig.go(...all);
      expect(new Set(all.map((p) => p.start!.you)).size).toBe(count);
      rig.play(1, ...all);
      expect(all.at(-1)!.snapshot!.tick).toBeGreaterThan(20);
    }
  });
});

describe('Room: leaving and coming back', () => {
  const started = (count = 2, plan = EMPTY) => {
    const rig = new Rig();
    const all = ['Ana', 'Bo', 'Cy'].slice(0, count).map((name, i) => rig.connect(name, i ? undefined : plan));
    rig.go(...all);
    rig.nobodyDies();
    rig.play(1, ...all);
    return { rig, all };
  };

  it('what went wrong in the first real test: one leaves, the other stays, both play again', () => {
    const { rig, all } = started();
    const [a, b] = all;
    // Ana goes out to the menu. Bo plays on, against a bot in her place, and is host now.
    a.say({ t: 'quit' });
    expect(b.room.players.map((p) => p.name)).toEqual(['Bo']);
    expect(b.isHost).toBe(true);
    rig.play(5, b);
    expect(rig.room.playing).toBe(true);
    // She comes back with the same code: the same player, in the match she left.
    const again = rig.connect('Ana');
    expect(again.room.you).toBe(1);
    expect(again.start).toMatchObject({ match: 1, you: 0 });
    expect(again.start!.tick).toBeGreaterThan(150);
    expect(again.isHost).toBe(false);
    // She leaves again. Bo can still start.
    again.say({ t: 'quit' });
    b.say({ t: 'leave' });
    rig.play(3);
    expect(rig.room.playing).toBe(false);
    rig.go(b);
    expect(b.start!.match).toBe(2);
  });

  it('lets a bot play for someone who is silent for 3 s, until they are back', () => {
    const { rig, all } = started();
    const [a, b] = all;
    const unit = rig.room.current!.world.units[a.start!.you];
    const from = { x: unit.x, z: unit.z };
    rig.play(2.5, b);
    expect(unit.x).toBe(from.x);
    rig.play(3, b);
    expect(Math.hypot(unit.x - from.x, unit.z - from.z)).toBeGreaterThan(2);
    // Back, standing still.
    rig.play(0.5, a, b);
    const at = { x: unit.x, z: unit.z };
    rig.play(1, a, b);
    expect(Math.hypot(unit.x - at.x, unit.z - at.z)).toBeLessThan(0.1);
  });

  it('gives a broken line its unit back, on a new line and even before the old one is closed', () => {
    const { rig, all } = started();
    const [a, b] = all;
    const back = rig.connect('Ana');
    expect(a.bye).toBe('moved');
    expect(a.open).toBe(false);
    a.drop();
    expect(back.start!.you).toBe(a.start!.you);
    rig.play(1, back, b);
    expect(back.snapshot!.me).not.toBeNull();
    expect(b.room.players).toHaveLength(2);
    expect(b.room.players.every((p) => !p.away)).toBe(true);
  });

  it('begins for everyone at the same step, and not again for who comes back', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', PAIRS);
    const b = rig.connect('Bo');
    (rig.room as unknown as { count: number }).count = 3;
    rig.go(a, b);
    expect([a.start, b.start].map((s) => [s!.tick, s!.begins])).toEqual([[0, 90], [0, 90]]);
    rig.play(4, a, b);
    a.say({ t: 'leave' });
    a.say({ t: 'return' });
    expect(a.start!.tick).toBeGreaterThan(a.start!.begins);
  });

  it('gives everyone the same names, also who comes back into the match', () => {
    const { rig, all } = started(2, botsPlan(1, 4, {}));
    const [a, b] = all;
    const called = (p: typeof a) => p.start!.slots.map((s) => s.name);
    const first = called(a);
    expect(called(b)).toEqual(first);
    expect(first[a.start!.you]).toBe('Ana');
    expect(first[b.start!.you]).toBe('Bo');
    expect(first.length).toBeGreaterThan(2);
    expect(new Set(first).size).toBe(first.length);
    a.say({ t: 'leave' });
    rig.play(1, b);
    a.say({ t: 'return' });
    expect(a.start!.tick).toBeGreaterThan(0);
    expect(called(a)).toEqual(first);
  });

  it('can go to the room screen and back into the match', () => {
    const { rig, all } = started();
    const [a, b] = all;
    a.say({ t: 'leave' });
    expect(a.room).toMatchObject({ busy: true, canReturn: true });
    rig.play(1, b);
    a.say({ t: 'return' });
    expect(a.room.canReturn).toBe(false);
    expect(a.start!.tick).toBeGreaterThan(30);
  });

  it('never lets someone who is gone keep the host from starting', () => {
    const { rig, all } = started();
    const [a, b] = all;
    a.say({ t: 'leave' });
    a.say({ t: 'ready', on: true });
    rig.play(5, b);
    expect(a.start!.match).toBe(1);
    expect(a.room.startsIn).toBeNull();
    // Bo is in a tunnel: after 10 s without a word nobody waits for him.
    rig.play(11);
    expect(a.room.busy).toBe(false);
    rig.go(b);
    expect(a.start!.match).toBe(2);
    expect(b.start!.match).toBe(2);
  });

  it('starts the next match as soon as everyone has a result', () => {
    const { rig, all } = started();
    const [a, b] = all;
    const { world } = rig.room.current!;
    world.units[b.start!.you].status.clear();
    Object.defineProperty(world.units[b.start!.you], 'hp', { value: 1, writable: true });
    world.damage(world.units[b.start!.you], 1e9);
    rig.play(0.1, a, b);
    expect(a.room.busy).toBe(false);
    rig.go(a, b);
    expect([a.start!.match, b.start!.match]).toEqual([2, 2]);
    expect(rig.log[0]).toMatch(/^match: 1 v 1, \d s, archer person team 1 place 1, archer person team 2 place 2$/);
  });

  it('passes the host on when the host leaves, at once or after 10 s without a line', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    const c = rig.connect('Cy');
    a.drop();
    rig.wait(5 * SECOND);
    expect(b.isHost).toBe(false);
    rig.wait(6 * SECOND);
    expect(b.isHost).toBe(true);
    // Back as the same player, but not as host.
    const back = rig.connect('Ana');
    expect(back.room.you).toBe(1);
    expect(back.isHost).toBe(false);
    b.say({ t: 'quit' });
    expect([back, c].filter((p) => p.isHost)).toHaveLength(1);
    expect(names(c.room)).toEqual(['Ana', 'Cy']);
  });

  it('takes the host role from a fake player as soon as a person is there', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const elf = rig.connect('Elf', undefined, true);
    a.say({ t: 'quit' });
    expect(elf.isHost).toBe(true);
    expect(rig.connect('Ana').isHost).toBe(true);
    expect(elf.isHost).toBe(false);
  });

  it('passes the host on when their line died without a word', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    Object.assign(b.line, { heard: () => rig.now });
    rig.wait(130 * SECOND);
    expect(b.isHost).toBe(true);
    expect(b.room.players[0]).toMatchObject({ name: 'Ana', away: true });
    // The page was only hidden: the line still works.
    a.say({ t: 'ping', id: 1 });
    expect(b.room.players[0].away).toBe(false);
  });

  it('keeps a place for a minute', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', PAIRS);
    const b = rig.connect('Bo');
    b.say({ t: 'team', team: 2 });
    b.drop();
    expect(a.room.players[1]).toMatchObject({ team: 2, away: true });
    rig.wait(50 * SECOND);
    expect(rig.connect('Bo').room.players[1]).toMatchObject({ id: 2, team: 2, away: false });
    const gone = rig.connect('Bo');
    gone.drop();
    rig.wait(61 * SECOND);
    expect(names(a.room)).toEqual(['Ana']);
    // A bot has the place again.
    expect(a.room.plan.bots).toEqual(randomBots(1, 2, 0, 0));
    expect(rig.connect('Bo').room.you).toBe(3);
  });

  it('keeps the code of an empty room for 10 minutes', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', PAIRS);
    a.say({ t: 'quit' });
    rig.wait(9 * 60 * SECOND);
    const b = rig.connect('Bo');
    expect(b.isHost).toBe(true);
    expect(b.room.plan.teamSize).toBe(2);
    b.drop();
    rig.wait(11 * 60 * SECOND);
    expect(rig.room.save()).toBeNull();
    expect(rig.room.due).toBeNull();
    expect(rig.connect('Ana').bye).toBe('gone');
  });

  it('is the same after the server slept, with the lines still open', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', FULL_PAIRS);
    const b = rig.connect('Bo');
    rig.restart([a, b]);
    const c = rig.connect('Cy');
    expect(names(c.room)).toEqual(['Ana', 'Bo', 'Cy']);
    expect(c.room.players.map((p) => p.team)).toEqual([1, 1, 2]);
    expect(c.room.host).toBe(1);
    expect(c.room.players.every((p) => !p.away)).toBe(true);
  });

  it('lets everyone back in after a restart in the middle of a match', () => {
    const { rig } = started();
    rig.restart();
    const [a, b] = [rig.connect('Ana'), rig.connect('Bo')];
    expect(a.isHost).toBe(true);
    expect(b.room).toMatchObject({ busy: false, canReturn: false });
    rig.go(a, b);
    expect(b.start!.match).toBe(2);
  });

  it('ends a match that nobody plays any more, so the server can sleep', () => {
    const { rig } = started();
    rig.play(70);
    expect(rig.room.playing).toBe(false);
  });

  it('ends it too when the pages are open but nobody touches them, and says so', () => {
    const { rig, all } = started();
    const [a, b] = all;
    rig.play(55, a, b);
    expect(rig.room.playing).toBe(true);
    a.input(1);
    rig.play(55, a, b);
    expect(rig.room.playing).toBe(true);
    expect(a.room.playing).toBe(true);
    rig.play(10, a, b);
    expect(rig.room.playing).toBe(false);
    expect([a.room.playing, b.room.playing]).toEqual([false, false]);
  });

  it('does not end for someone who watches their skeletons fight on', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    a.say({ t: 'pick', champion: 'necromancer' });
    rig.go(a, b);
    const { world } = rig.room.current!;
    const skeleton = world.summon(world.players[0])!;
    Object.defineProperty(skeleton, 'hp', { get: () => 1, set: () => {} });
    Object.defineProperty(world.players[1], 'hp', { get: () => 100, set: () => {} });
    // Until nothing protects them any more.
    rig.play(4, a, b);
    world.damage(world.players[0], 1e9);
    rig.play(100, a, b);
    expect(rig.room.playing).toBe(true);
    expect(world.resultFor(1)).toBe('playing');
    // Nobody there any more: a minute later it is over.
    rig.play(70, b);
    expect(rig.room.playing).toBe(false);
  });

  it('ends for the last one who is there, however busy fake players are', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    const elf = rig.connect('Elf', undefined, true);
    rig.go(a, b, elf);
    rig.nobodyDies();
    b.say({ t: 'quit' });
    const busy = { input: () => elf.input(1) };
    // Ana's phone is locked: the line is open, but nothing comes.
    rig.play(58, busy);
    expect(rig.room.playing).toBe(true);
    rig.play(5, busy);
    expect(rig.room.playing).toBe(false);
  });

  it('expires when the only line is that of a sleeping phone, also if the server slept too', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    rig.wait(5 * 60 * SECOND);
    rig.restart([a]);
    rig.wait(4 * 60 * SECOND);
    expect(rig.room.save()).not.toBeNull();
    rig.wait(2 * 60 * SECOND);
    expect(a.bye).toBe('gone');
    expect(rig.room.save()).toBeNull();
    expect(rig.room.due).toBeNull();
    expect(rig.connect('Ana').bye).toBe('gone');
  });

  it('expires 10 minutes after the last person, even with fake players in it', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const elf = rig.connect('Elf', undefined, true);
    a.drop();
    for (let i = 0; i < 9; i++) {
      rig.wait(60 * SECOND);
      elf.say({ t: 'ping', id: 1 });
    }
    expect(elf.open).toBe(true);
    rig.wait(61 * SECOND);
    expect(elf.bye).toBe('gone');
    expect(rig.connect('Ana').bye).toBe('gone');
  });

  it('finds dead lines although the server sleeps in between', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    let seats = [a.seat, b.seat];
    for (let i = 0; i < 5; i++) {
      seats[1].receive('{"t":"ping","id":1}');
      rig.wait(30 * SECOND);
      seats = rig.restart([a, b]);
    }
    expect(b.room.players[0]).toMatchObject({ name: 'Ana', away: true });
    expect(b.isHost).toBe(true);
  });
});

describe('Room: the ready check', () => {
  const two = () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    return { rig, a, b };
  };
  const ready = { t: 'ready', on: true };

  it('starts a moment after the last one is ready, not before', () => {
    const { rig, a, b } = two();
    a.say(ready);
    rig.wait(10 * SECOND);
    expect(rig.room.playing).toBe(false);
    expect(b.room.players.map((p) => p.ready)).toEqual([true, false]);
    expect(b.room.startsIn).toBeNull();
    b.say(ready);
    expect([a.room.startsIn, b.room.startsIn]).toEqual([COUNTDOWN, COUNTDOWN]);
    rig.wait(COUNTDOWN - 1);
    expect(rig.room.playing).toBe(false);
    rig.wait(1);
    expect([a.start!.match, b.start!.match]).toEqual([1, 1]);
    // For the next match everyone says it again.
    expect(a.room.players.some((p) => p.ready)).toBe(false);
  });

  it('stops when someone is not ready any more, or comes in', () => {
    const { rig, a, b } = two();
    a.say(ready);
    b.say(ready);
    rig.wait(COUNTDOWN * 0.7);
    a.say({ t: 'ready', on: false });
    expect(b.room.startsIn).toBeNull();
    rig.wait(5 * SECOND);
    expect(rig.room.playing).toBe(false);
    a.say(ready);
    rig.wait(COUNTDOWN * 0.7);
    const c = rig.connect('Cy');
    expect(a.room.startsIn).toBeNull();
    rig.wait(5 * SECOND);
    expect(rig.room.playing).toBe(false);
    c.say(ready);
    rig.wait(COUNTDOWN);
    expect(c.start!.slots).toHaveLength(3);
  });

  it('begins again when the teams change', () => {
    const { rig, a, b } = two();
    a.say(ready);
    b.say(ready);
    rig.wait(COUNTDOWN * 0.7);
    a.say({ t: 'turn', team: 3, on: true });
    expect(b.room.startsIn).toBe(COUNTDOWN);
    rig.wait(COUNTDOWN * 0.7);
    expect(rig.room.playing).toBe(false);
    rig.wait(COUNTDOWN * 0.3);
    expect(b.start!.slots).toHaveLength(3);
  });

  it('does not wait for a lost line, and fake players alone never start', () => {
    const { rig, a, b } = two();
    a.say(ready);
    b.drop();
    expect(a.room.startsIn).toBe(COUNTDOWN);
    rig.wait(COUNTDOWN);
    expect(a.start!.slots).toHaveLength(2);
    const other = new Rig();
    const c = other.connect('Cy', EMPTY);
    const elf = other.connect('Elf', undefined, true);
    elf.say(ready);
    other.connect('Elk', undefined, true).say(ready);
    c.say({ t: 'quit' });
    other.wait(10 * SECOND);
    expect(other.room.playing).toBe(false);
  });

  it('counts on when the server slept meanwhile', () => {
    const { rig, a, b } = two();
    a.say(ready);
    b.say(ready);
    rig.restart([a, b]);
    rig.wait(COUNTDOWN);
    expect(b.start!.match).toBe(1);
  });
});

describe('Room: a page that nobody looks at', () => {
  const ready = { t: 'ready', on: true };
  const hide = { t: 'hidden', on: true };
  const show = { t: 'hidden', on: false };

  function two() {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const b = rig.connect('Bo');
    for (const p of [a, b]) Object.assign(p.line, { heard: () => rig.now });
    return { rig, a, b };
  }

  it('holds the others up for 15 s, not longer', () => {
    const { rig, a, b } = two();
    a.say(hide);
    b.say(ready);
    rig.wait(14 * SECOND);
    expect(b.room.startsIn).toBeNull();
    expect(b.room.players[0].away).toBe(false);
    rig.wait(1 * SECOND);
    expect(b.room.players[0].away).toBe(true);
    expect(b.room.startsIn).toBe(COUNTDOWN);
    rig.wait(COUNTDOWN);
    expect(b.start!.slots).toHaveLength(2);
  });

  it('waits for them again when they are back in time', () => {
    const { rig, a, b } = two();
    a.say(hide);
    b.say(ready);
    rig.wait(15.5 * SECOND);
    a.say(show);
    expect(b.room.players[0].away).toBe(false);
    expect(b.room.startsIn).toBeNull();
    rig.wait(30 * SECOND);
    expect(rig.room.playing).toBe(false);
  });

  it('keeps the place, and the host role for 60 s, also when the phone closes the line', () => {
    for (const closes of [false, true]) {
      const { rig, a, b } = two();
      a.say(hide);
      rig.wait(5 * SECOND);
      if (closes) a.drop();
      rig.wait(54 * SECOND);
      expect(b.isHost, String(closes)).toBe(false);
      const back = closes ? rig.connect('Ana') : (a.say(show), a);
      expect(back.isHost).toBe(true);
      expect(back.room.you).toBe(1);
      back.say(hide);
      rig.wait(61 * SECOND);
      expect(b.isHost).toBe(true);
      expect(names(b.room)).toEqual(['Ana', 'Bo']);
    }
  });

  it('lets a bot play for them, and brings them into the match when they are back', () => {
    const { rig, a, b } = two();
    a.say(hide);
    b.say(ready);
    rig.wait(15 * SECOND + COUNTDOWN);
    rig.nobodyDies();
    const [mine] = rig.room.current!.world.units;
    const from = { x: mine.x, z: mine.z };
    rig.play(5, b);
    expect(Math.hypot(mine.x - from.x, mine.z - from.z)).toBeGreaterThan(1);
    expect(a.start).toBeUndefined();
    a.say(show);
    expect(a.start).toMatchObject({ match: 1, you: 0, tick: 150 });
    expect(a.room.playing).toBe(true);
    // Only once: looking away and back during the match changes nothing.
    const starts = () => a.got.filter((m) => m.t === 'start').length;
    a.say(hide);
    a.say(show);
    a.say({ t: 'leave' });
    a.say(hide);
    a.say(show);
    expect(starts()).toBe(1);
  });

  it('is remembered when the server sleeps', () => {
    const { rig, a, b } = two();
    a.say(hide);
    rig.restart([a, b]);
    rig.wait(16 * SECOND);
    expect(b.room.players[0].away).toBe(true);
    rig.restart([a, b]);
    rig.wait(30 * SECOND);
    expect(b.isHost).toBe(false);
    rig.wait(16 * SECOND);
    expect(b.isHost).toBe(true);
  });

  it('never starts a match for hidden pages only', () => {
    const { rig, a, b } = two();
    a.say(hide);
    b.say(hide);
    rig.wait(5 * 60 * SECOND);
    expect(rig.room.playing).toBe(false);
  });
});

describe('Room: a match that is lost', () => {
  it('says so after a restart, only until the next match', () => {
    const rig = new Rig();
    rig.go(rig.connect('Ana', EMPTY), rig.connect('Bo'));
    rig.restart();
    const [a, b] = [rig.connect('Ana'), rig.connect('Bo')];
    expect(a.room.lost).toEqual({ match: 1, why: 'restart' });
    // Sleeping between matches loses nothing more.
    rig.restart();
    expect(rig.connect('Ana').room.lost).toEqual({ match: 1, why: 'restart' });
    const again = [rig.connect('Ana'), rig.connect('Bo')];
    rig.go(...again);
    again[0].say({ t: 'leave' });
    expect(again[0].room.lost).toBeUndefined();
    void b;
  });

  it('goes back to the room after an error, and can start the next one', () => {
    const rig = new Rig();
    const [a, b] = [rig.connect('Ana', EMPTY), rig.connect('Bo')];
    rig.go(a, b);
    const errors: unknown[] = [];
    Object.assign(rig.room, { failed: (error: unknown) => errors.push(error) });
    Object.assign(rig.room.current!, { step: () => { throw new Error('a bug'); } });
    rig.play(1, a, b);
    expect(errors).toHaveLength(1);
    expect(rig.room.playing).toBe(false);
    for (const p of [a, b]) expect(p.room).toMatchObject({ playing: false, canReturn: false, lost: { match: 1, why: 'error' } });
    rig.go(a, b);
    expect(b.start!.match).toBe(2);
    rig.play(1, a, b);
    expect(b.snapshot!.match).toBe(2);
  });

  it('throws the error where nobody takes care of it, so that tests see it', () => {
    const rig = new Rig();
    rig.go(rig.connect('Ana', EMPTY), rig.connect('Bo'));
    Object.assign(rig.room.current!, { step: () => { throw new Error('a bug'); } });
    expect(() => rig.room.step()).toThrow('a bug');
  });
});

describe('Room: who is dead in a team', () => {
  it('can leave and come back while waiting for the respawn', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', PAIRS);
    const b = rig.connect('Bo');
    rig.go(a, b);
    const { world } = rig.room.current!;
    const [mine] = world.units;
    for (const u of world.units) if (u !== mine) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
    mine.status.clear();
    // Late in the match, so the wait is a longer one.
    Object.assign(world, { steps: RESPAWN.later[0].from / STEP });
    world.damage(mine, 1e9);
    rig.play(4, a, b);
    expect(a.snapshot!.me).toBeNull();
    a.say({ t: 'leave' });
    expect(a.room.canReturn).toBe(true);
    a.say({ t: 'return' });
    expect(a.start!.gone).toEqual([[0, expect.any(Number), RESPAWN.delay[2] + RESPAWN.later[0].more]]);
    expect(a.start!.gone[0][1]).toBeGreaterThan(3.5);
    rig.play(7 + RESPAWN.later[0].more, a, b);
    expect(a.snapshot!.me).not.toBeNull();
  });
});

describe('Room: who is out and watches', () => {
  it('gets everyone in the open, but nobody in a bush, no traps, and no names of those that one caught', () => {
    const rig = new Rig();
    const a = rig.connect('Ana', EMPTY);
    const [b, c] = [rig.connect('Bo'), rig.connect('Cy')];
    for (const p of [a, b, c]) p.say({ t: 'pick', champion: 'trapper' });
    rig.go(a, b, c);
    const { world } = rig.room.current!;
    const [mine, hidden, open] = world.players;
    const { effect } = mine.def.skill!;
    if (effect.kind !== 'trap') throw new Error('not a trap');
    for (const u of world.players) u.status.clear();
    const spot = map.bushes[0].tiles[0];
    const hold = { x: 0, z: 0 };
    const play = (seconds: number) => {
      for (let i = 0; i < seconds * 30; i++) {
        Object.assign(hidden, spot);
        Object.assign(open, hold);
        rig.play(1 / 30, a, b, c);
      }
    };
    // One of mine that already works, one of someone who hides, one that is just put in the open.
    world.setTrap(mine, { x: 5, z: 5 }, effect);
    world.setTrap(mine, { x: 0.5, z: 0 }, effect);
    play(0.2);
    world.damage(mine, 1e9);
    play(0.5);
    let from = a.got.length;
    const snapshots = () => a.got.slice(from).filter((m): m is Snapshot => m.t === 'snap');
    world.setTrap(open, open, effect);
    play(3);
    expect(world.resultFor(mine.team)).toBe('lost');
    const snaps = snapshots();
    expect(snaps.length).toBeGreaterThan(30);
    expect(snaps.every((s) => s.units.some(([id]) => id === open.id))).toBe(true);
    expect(snaps.flatMap((s) => s.units).filter(([id]) => id === hidden.id)).toEqual([]);
    expect(snaps.flatMap((s) => s.traps ?? [])).toEqual([]);
    const blast = snaps.flatMap((s) => s.events).filter(([, e]) => e.type === 'trapBlast');
    expect(blast).toMatchObject([[expect.any(Number), { unit: mine.id, caught: [open.id] }]]);
    // The others still play, so there is something to watch.
    expect(rig.room.playing).toBe(true);
    // Now someone hidden is caught, but nothing hurts them, so nobody sees them.
    hidden.addStatus({ kind: 'shield', time: 9, amount: 1 });
    world.setTrap(mine, spot, effect);
    from = a.got.length;
    play(1.5);
    const later = snapshots().flatMap((s) => s.events).filter(([, e]) => e.type === 'trapBlast');
    expect(later).toMatchObject([[expect.any(Number), { caught: [] }]]);
    // Until the end: then the camera goes to the winner, wherever they are.
    expect(a.snapshot!.units.map(([id]) => id)).not.toContain(hidden.id);
    world.damage(open, 1e9);
    play(0.3);
    expect(world.over).toBe(true);
    expect(a.snapshot!.units.map(([id]) => id)).toContain(hidden.id);
  });
});

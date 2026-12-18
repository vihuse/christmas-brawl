import { describe, expect, it } from 'vitest';
import { arena01 } from '../data/maps/arena01';
import { parseMap } from '../sim/map';
import type { RoomMessage, ServerMessage, StartMessage } from './messages';
import { Room, type Seat } from './room';

const map = parseMap(arena01);

/** A room with people in it, each with what they got. */
function setUp(count: number) {
  const room = new Room(map, () => 0.5);
  const people: { seat: Seat; got: ServerMessage[]; say: (m: object) => void; room: () => RoomMessage; start: () => StartMessage | undefined }[] = [];
  for (let i = 0; i < count; i++) {
    const got: ServerMessage[] = [];
    const seat = room.join((text) => got.push(JSON.parse(text)))!;
    people.push({
      seat,
      got,
      say: (m) => seat.receive(JSON.stringify(m)),
      room: () => got.filter((m) => m.t === 'room').at(-1) as RoomMessage,
      start: () => got.filter((m) => m.t === 'start').at(-1) as StartMessage | undefined,
    });
  }
  return { room, people };
}

describe('Room', () => {
  it('tells everyone who is in it, with the first one as host and in different teams', () => {
    const { people } = setUp(2);
    const [a, b] = people;
    a.say({ t: 'hello', name: 'Ana' });
    b.say({ t: 'pick', champion: 'tank' });
    const room = b.room();
    expect(room.host).toBe(a.room().you);
    expect(room.you).not.toBe(room.host);
    expect(room.players).toEqual([
      { id: 1, name: 'Ana', champion: 'archer', team: 1 },
      { id: 2, name: 'Player 2', champion: 'tank', team: 2 },
    ]);
  });

  it('lets only the host pick the mode and start', () => {
    const { room, people } = setUp(2);
    const [a, b] = people;
    b.say({ t: 'mode', mode: 'ffa' });
    b.say({ t: 'start' });
    expect(a.room().mode).toBe('duel');
    expect(room.playing).toBe(false);
    a.say({ t: 'mode', mode: 'teams2v2' });
    a.say({ t: 'start' });
    expect(room.playing).toBe(true);
    expect(b.room().mode).toBe('teams2v2');
  });

  it('starts a match with each person in their team and bots in the rest', () => {
    const { room, people } = setUp(2);
    const [a, b] = people;
    a.say({ t: 'mode', mode: 'teams2v2' });
    b.say({ t: 'team', team: 1 });
    b.say({ t: 'pick', champion: 'tank' });
    a.say({ t: 'start' });
    const [sa, sb] = [a.start()!, b.start()!];
    expect(sa.match).toBe(sb.match);
    expect(sa.slots).toEqual(sb.slots);
    expect(sa.slots[sa.you]).toEqual({ team: 1, champion: 'archer' });
    expect(sb.slots[sb.you]).toEqual({ team: 1, champion: 'tank' });
    expect(sa.slots.filter((s) => s.team === 2)).toHaveLength(2);
    expect(room.current!.world.units).toHaveLength(4);
  });

  it('keeps teams to their size', () => {
    const { people } = setUp(2);
    const [a, b] = people;
    b.say({ t: 'team', team: 1 });
    expect(b.room().players[1].team).toBe(2);
    a.say({ t: 'mode', mode: 'teams2v2' });
    b.say({ t: 'team', team: 1 });
    b.say({ t: 'team', team: 3 });
    expect(b.room().players[1].team).toBe(1);
  });

  it('makes room for a third friend, and turns a fifth away', () => {
    const { people } = setUp(3);
    expect(people[2].room().mode).toBe('ffa');
    expect(new Set(people[2].room().players.map((p) => p.team)).size).toBe(3);
    const { people: four, room } = setUp(4);
    const got: ServerMessage[] = [];
    expect(room.join((text) => got.push(JSON.parse(text)))).toBeNull();
    expect(got).toEqual([{ t: 'full' }]);
    expect(four[0].room().players).toHaveLength(4);
  });

  it('is free again after a match, for the rematch', () => {
    const { room, people } = setUp(2);
    const [a, b] = people;
    a.say({ t: 'start' });
    const { world } = room.current!;
    world.damage(world.units[b.start()!.you], 1e9);
    for (let i = 0; i < 100 && room.playing; i++) room.step();
    expect(room.playing).toBe(false);
    expect(b.room().playing).toBe(false);
    a.say({ t: 'start' });
    expect(a.start()!.match).toBe(2);
  });

  it('ends a match that nobody plays any more, so the server can sleep', () => {
    const { room, people } = setUp(2);
    people[0].say({ t: 'start' });
    for (let i = 0; i < 70 * 30 && room.playing; i++) room.step();
    expect(room.playing).toBe(false);
  });

  it('gives the host to the next one when the host leaves', () => {
    const { people } = setUp(3);
    const [a, b, c] = people;
    a.seat.leave();
    expect(c.room().host).toBe(b.room().you);
    expect(c.room().players).toHaveLength(2);
  });

  it('comes back as it was after the server slept', () => {
    const { room, people } = setUp(2);
    people[0].say({ t: 'mode', mode: 'ffa' });
    people[1].say({ t: 'hello', name: 'Bo' });
    const saved = people.map((p) => p.seat.saved());
    const again = new Room(map);
    again.savedMode = room.savedMode;
    const got: ServerMessage[] = [];
    for (const s of saved) again.join(() => {}, s);
    again.join((text) => got.push(JSON.parse(text)));
    const last = got.at(-1) as RoomMessage;
    expect(last.mode).toBe('ffa');
    expect(last.players.map((p) => [p.id, p.name])).toEqual([[1, 'Player 1'], [2, 'Bo'], [3, 'Player 3']]);
  });
});

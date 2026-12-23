import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { RESPAWN } from '../data/rules';
import type { Arena } from '../sim/arena';
import { parseMap } from '../sim/map';
import { canSee } from '../sim/targeting';
import { IDLE, type Intent } from '../sim/unit';
import { STEP, World } from '../sim/world';
import { SlowPipe } from './connection';
import { InputQueue } from './inputQueue';
import { TEAM_SIZES, teamsOf } from '../data/modes';
import { botsPlan, Lobby } from './lobby';
import { packIntent, PROTOCOL, readClientMessage, readIntent, type ServerMessage } from './messages';
import { FFA, playOnline } from './testRig';

/** Runs in circles, attacks now and then, and uses the special when it can. */
const busy = (step: number): Partial<Intent> => {
  const a = Math.floor(step / 20) * 1.7;
  const dir = { x: Math.cos(a), z: Math.sin(a) };
  return { move: dir, aim: dir, attack: step % 25 === 0, skill: step % 60 === 0 };
};

describe('online match', () => {
  it('never sends a player anything about an enemy their team cannot see', () => {
    let hidden = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const rig = playOnline({ plan: FFA, seed }, busy);
      rig.run(0.5);
      const { world } = rig.real;
      const me = world.units[rig.match.me.id];
      const step = rig.real.step.bind(rig.real);
      rig.real.step = (intents) => {
        const events = step(intents);
        const unseen = world.units.filter((u) => !canSee(me.team, u, world.units)).map((u) => u.id);
        hidden += unseen.length;
        return events;
      };
      const before = rig.received.length;
      rig.run(20, () => {
        const unseen = world.units.filter((u) => !canSee(me.team, u, world.units)).map((u) => u.id);
        for (const text of rig.received.slice(before)) {
          const message = JSON.parse(text) as ServerMessage;
          if (message.t !== 'snap') continue;
          for (const [id] of message.units) expect(unseen).not.toContain(id);
          for (const [, e] of message.events) if ('unit' in e && e.type !== 'death') expect(unseen).not.toContain(e.unit);
        }
        rig.received.length = before;
      });
    }
    // Or the test proved nothing.
    expect(hidden).toBeGreaterThan(100);
  });

  it('runs every input of the player exactly once on the server, also with a slow line', () => {
    const rig = playOnline({ lag: { lag: 100, jitter: 40 } }, busy);
    const sent = new Map<number, Intent>();
    const ran: Intent[] = [];
    rig.run(0.5);
    const { me } = rig.match;
    let messages = 0;
    const send = (rig.match as unknown as { send: (m: { i: Parameters<typeof readIntent>[0][] }) => void }).send;
    (rig.match as unknown as { send: typeof send }).send = (m) => {
      messages++;
      for (const wire of m.i) sent.set(wire[0], readIntent(wire));
      send(m);
    };
    const step = rig.real.step.bind(rig.real);
    rig.real.step = (intents) => {
      ran.push(intents.get(me.id) ?? IDLE);
      return step(intents);
    };
    const first = (rig.server.room as unknown as { tick: number }).tick + 1;
    rig.run(10);
    const ticks = [...sent.keys()].filter((t) => t >= first && t < first + ran.length);
    expect(ticks.length).toBeGreaterThan(250);
    for (const t of ticks) expect(ran[t - first]).toEqual(sent.get(t));
    // About 15 messages per second, a few more for taps.
    expect(messages).toBeLessThan(10 * 18);
  });

  it('starts in time after the page was asleep, although that looked like a very long ping', () => {
    const rig = playOnline({ plan: FFA, lag: { lag: 80 } }, busy);
    // Pings go every half second: one of these pauses catches one on its way.
    for (let i = 0; i < 8; i++) {
      rig.run(0.55);
      rig.pause(12);
    }
    rig.run(1);
    rig.client.leave();
    rig.run(1);
    const old = rig.match;
    rig.client.setReady(true);
    rig.run(5);
    expect(rig.match).not.toBe(old);
    const before = (rig.match as unknown as { tick: number }).tick;
    rig.run(2);
    const { tick } = rig.match as unknown as { tick: number };
    expect(tick - before).toBeGreaterThan(50);
    expect(Math.abs(tick - (rig.server.room as unknown as { tick: number }).tick)).toBeLessThan(10);
  });

  it('gets going again if its first guess of the time was far ahead', () => {
    const rig = playOnline({ plan: FFA, lag: { lag: 80 } }, busy);
    const match = rig.match as unknown as { tick: number };
    match.tick += 900;
    rig.run(2);
    expect(Math.abs(match.tick - (rig.server.room as unknown as { tick: number }).tick)).toBeLessThan(10);
  });

  it('breaks rocks and bushes on the page too, also for someone who comes back later', () => {
    const rig = playOnline({ lag: { lag: 100, jitter: 40 } }, () => ({}));
    rig.run(0.5);
    const { arena } = rig.match.world;
    const [rock] = arena.map.rocks;
    const all = arena.map.rocks.length;
    const step = rig.real.step.bind(rig.real);
    let broken = false;
    rig.real.step = (intents) => {
      const events = step(intents);
      if (!broken) rig.real.world.breakCover(rock, 2.5);
      broken = true;
      return events;
    };
    rig.run(1);
    const same = () => {
      const { map, solids } = rig.real.world;
      expect(map.rocks.length).toBeLessThan(all);
      expect(rig.match.world.arena.map).toEqual(map);
      expect(rig.match.world.solids).toEqual(solids);
    };
    same();
    expect(rig.events.filter((e) => e.type === 'broke').length).toBeGreaterThan(0);
    const old = rig.match;
    rig.client.comeBack();
    rig.run(0.5);
    expect(rig.match).not.toBe(old);
    same();
  });

  it('has the same boxes, drops and circles on the page as on the server', () => {
    for (const seed of [1, 2, 3]) {
      const rig = playOnline({ plan: FFA, seed, lag: { lag: 100, jitter: 40 } }, busy);
      const state = ({ crates, drops, areas }: Arena) => JSON.stringify([crates, drops, areas.map((a) => a.id)]);
      for (let i = 0; i < 10; i++) {
        rig.run(2);
        if (!rig.server.room.playing) break;
        let same = false;
        const { world } = rig.real;
        rig.run(1, () => (same ||= state(rig.match.world.arena) === state(world.arena)));
        if (!rig.server.room.playing) break;
        expect(same).toBe(true);
      }
    }
  });

  it('shows a circle that runs out in the step in which the server looks who is in it', () => {
    const rig = playOnline({ lag: { lag: 100 } }, () => ({}));
    rig.run(1);
    const { room } = rig.server;
    const steps = room as unknown as { tick: number };
    const step = rig.real.step.bind(rig.real);
    let landed = 0;
    rig.real.step = (intents) => {
      const events = step(intents);
      if (!landed) {
        rig.real.world.mark({ kind: 'blast', x: 0, z: 0, radius: 1, left: 1, damage: 0, breaksCover: false });
        landed = steps.tick + 30;
      }
      return events;
    };
    let shown = 0;
    rig.run(1.5, () => {
      const [area] = rig.match.world.arena.areas;
      if (area && area.left <= 1e-6) shown ||= (rig.match as unknown as { tick: number }).tick;
    });
    expect(Math.abs(shown - landed)).toBeLessThanOrEqual(1);
  });

  it('puts a healing circle where the player aimed it, and takes it away again', () => {
    let cast = false;
    const rig = playOnline({ champion: 'healer', lag: { lag: 100, jitter: 40 } }, (_, match) => {
      const skill = cast && match.me.skillReady;
      return { aim: { x: 0.6, z: 0.8 }, reach: 0.5, skill };
    });
    rig.run(0.5);
    const unit = rig.real.world.units.find((u) => u.id === rig.match.me.id)!;
    unit.superCharge = 1;
    const { x, z } = unit;
    rig.run(0.3);
    cast = true;
    rig.run(1);
    const [area] = rig.match.world.arena.areas;
    const { castRange } = CHAMPIONS.healer.skill.aim;
    expect(area.field).toEqual({ team: unit.team, heal: CHAMPIONS.healer.skill.effect.heal, damage: CHAMPIONS.healer.skill.effect.damage });
    expect(area.x).toBeCloseTo(x + 0.6 * castRange * 0.5, 1);
    expect(area.z).toBeCloseTo(z + 0.8 * castRange * 0.5, 1);
    rig.run(CHAMPIONS.healer.skill.effect.time);
    expect(rig.match.world.arena.areas.filter((a) => a.field)).toEqual([]);
  });

  it('shows each attack of the player once, as soon as it is made', () => {
    const rig = playOnline({ champion: 'tank', lag: { lag: 100, jitter: 40 } }, busy);
    rig.run(0.5);
    const { me } = rig.match;
    let server = 0;
    const step = rig.real.step.bind(rig.real);
    rig.real.step = (intents) => {
      const events = step(intents);
      server += events.filter((e) => e.type === 'attack' && e.unit === me.id).length;
      return events;
    };
    rig.events.length = 0;
    rig.run(10);
    const shown = rig.events.filter((e) => e.type === 'attack' && e.unit === me.id).length;
    expect(server).toBeGreaterThan(10);
    // The last one may still be on its way.
    expect(Math.abs(shown - server)).toBeLessThanOrEqual(1);
  });

  it('predicts the own unit so well that nothing needs correcting while nobody touches it', () => {
    for (const lag of [{}, { lag: 100, jitter: 40 }, { lag: 250 }]) {
      const rig = playOnline({ lag }, busy);
      rig.run(0.5);
      // The enemy stays, or the match would end, but far away and stunned.
      for (const u of rig.real.world.units) {
        if (u.id === rig.match.me.id) continue;
        Object.assign(u, { x: 40, z: 34 });
        rig.real.world.applyStatus(u, { kind: 'stun', time: 1000 });
      }
      const fixes = (rig.match as unknown as { fixes: unknown[] }).fixes;
      fixes.length = 0;
      rig.run(10);
      expect(fixes, JSON.stringify(lag)).toEqual([]);
      const truth = rig.real.world.units.find((u) => u.id === rig.match.me.id)!;
      // The client is ahead of the server, by the steps that are still on their way.
      expect(Math.hypot(truth.x - rig.match.me.x, truth.z - rig.match.me.z)).toBeLessThan(5 * 0.2);
    }
  });

  it('counts down first, and nobody moves, without a correction when it begins', () => {
    for (const lag of [{}, { lag: 200, jitter: 40 }]) {
      const rig = playOnline({ lag, count: 3 }, busy);
      const before = rig.real.world.all.map((u) => [u.x, u.z, u.hp]);
      const { me, world } = rig.match;
      const place = [me.x, me.z];
      expect(world.startsIn).toBeGreaterThan(2);
      rig.run(2.4);
      expect([me.x, me.z]).toEqual(place);
      expect(rig.real.world.all.map((u) => [u.x, u.z, u.hp])).toEqual(before);
      expect(rig.events).toEqual([]);
      rig.run(2);
      expect(world.startsIn).toBe(0);
      expect([me.x, me.z]).not.toEqual(place);
      expect((rig.match as unknown as { fixes: unknown[] }).fixes, JSON.stringify(lag)).toEqual([]);
    }
  });

  it('draws the others as late as before after the page stopped for a while', () => {
    const rig = playOnline({ lag: { lag: 100 } }, busy);
    rig.run(2);
    const before = rig.match.totals.others;
    rig.pause(4);
    rig.run(0.5);
    expect(rig.match.totals.others).toBeLessThan(before + 100);
  });

  it('ends the match on the client as on the server', () => {
    const rig = playOnline({ plan: FFA, lag: { lag: 80 } }, busy);
    rig.run(0.5);
    for (const u of rig.real.world.units) {
      if (u.id === rig.match.me.id) continue;
      u.status.clear();
      rig.real.world.damage(u, 1e9);
    }
    // Long enough for the bodies to go.
    rig.run(3);
    expect(rig.match.world.resultFor(rig.match.me.team)).toBe('won');
    expect(rig.match.world.units).toEqual([rig.match.me]);
  });
});

describe('respawn online', () => {
  const PAIRS = botsPlan(2, 2, {});
  /** Only the given units can die, by hand. */
  const rigged = (victims: number[]) => {
    const rig = playOnline({ plan: PAIRS, lag: { lag: 100, jitter: 40 } }, () => ({}));
    rig.run(0.5);
    const { world } = rig.real;
    const { me } = rig.match;
    for (const u of world.units) if (!victims.includes(u.id)) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
    for (const id of victims) {
      world.units[id].status.clear();
      world.damage(world.units[id], 1e9);
    }
    rig.events.length = 0;
    return { rig, world, me };
  };

  it('has the scores of the server: only the own ones during the match, all of them after the end', () => {
    for (const lag of [{}, { lag: 160, jitter: 60, stall: 2 }]) {
      const rig = playOnline({ plan: FFA, lag, seed: 2 }, busy);
      const me = rig.match.me.id;
      let early = 0;
      const rounded = () => rig.real.world.scores.map((s) => ({ ...s, damage: Math.round(s.damage), healing: Math.round(s.healing) }));
      let last = rounded();
      for (let i = 0; i < 3000 && rig.server.room.playing; i++) {
        last = rounded();
        rig.run(0.1);
        // By the server: the page gets the scores a moment before it shows the result.
        if (rig.server.room.current?.world.resultFor(rig.match.me.team) !== 'playing') continue;
        for (const [id, s] of rig.match.world.scores.entries()) if (id !== me) early += s.kills + s.damage + s.deaths;
      }
      expect(rig.server.room.playing).toBe(false);
      rig.run(1);
      expect(early).toBe(0);
      expect(rig.match.world.scores).toEqual(last);
      expect(last.reduce((sum, s) => sum + s.damage, 0)).toBeGreaterThan(100);
    }
  });

  it('brings my unit back where the server puts it, without counting it as a correction', () => {
    const { rig, world, me } = rigged([0]);
    rig.run(3);
    expect(me.alive).toBe(false);
    expect(rig.match.world.units).not.toContain(me);
    const { fixes } = rig.match.totals;
    rig.run(RESPAWN.delay[2] - 2);
    expect(me.alive).toBe(true);
    expect(rig.match.world.units).toContain(me);
    expect(me.status.has('spawnShield')).toBe(true);
    expect(rig.match.totals.fixes - fixes).toBeLessThanOrEqual(1);
    const truth = world.units.find((u) => u.id === me.id)!;
    expect(Math.hypot(truth.x - me.x, truth.z - me.z)).toBeLessThan(0.5);
    expect(rig.events.filter((e) => e.type === 'respawn')).toEqual([{ type: 'respawn', unit: me.id }]);
  });

  it('counts down the longer wait of a long match, for my unit and for the others', () => {
    const rig = playOnline({ plan: PAIRS, lag: { lag: 100, jitter: 40 } }, () => ({}));
    rig.run(0.5);
    const { world } = rig.real;
    for (const u of world.units) if (u.id > 1) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
    const wait = RESPAWN.delay[2] + RESPAWN.later[0].more;
    for (const id of [0, 1]) {
      // As if a minute had passed, just before it and after it.
      Object.assign(world, { steps: (RESPAWN.later[0].from - (id ? 0.5 : -1)) / STEP });
      world.players.forEach((u) => u.status.clear());
      world.damage(world.players[id], 1e9);
      const expected = id ? RESPAWN.delay[2] : wait;
      const mine = rig.match.world.all[id];
      let first = true;
      for (let t = 0; t < expected + 1; t += 0.1) {
        // The enemy bots must not end the match.
        world.players[1 - id].hp = world.players[1 - id].def.hp;
        rig.run(0.1);
        if (mine.alive || world.players[id].alive) continue;
        if (first) first = false;
        // The number on the screen is right from the first moment.
        expect(mine.respawnDelay).toBe(expected);
        expect(Math.abs(mine.deadTime - world.players[id].deadTime)).toBeLessThan(0.5);
      }
      expect(first).toBe(false);
      expect(mine.alive).toBe(true);
    }
  });

  it('shows everyone where the dead come back, enemies too, 2 s before and exactly there', () => {
    for (const victim of [1, 2]) {
      const { rig, world } = rigged([victim]);
      rig.run(RESPAWN.delay[2] - RESPAWN.telegraph - 0.2);
      expect(rig.events.some((e) => e.type === 'respawnSoon')).toBe(false);
      rig.run(0.6);
      const marks = rig.events.filter((e) => e.type === 'respawnSoon');
      expect(marks).toMatchObject([{ unit: victim, team: victim === 1 ? 1 : 2 }]);
      const back: unknown[] = [];
      const step = rig.real.step.bind(rig.real);
      rig.real.step = (intents) => {
        const events = step(intents);
        const unit = world.units.find((u) => u.id === victim);
        if (events.some((e) => e.type === 'respawn')) back.push({ x: unit!.x, z: unit!.z });
        return events;
      };
      rig.run(2.2);
      expect(back).toHaveLength(1);
      const { x, z } = marks[0].at;
      const there = back[0] as { x: number; z: number };
      expect(Math.hypot(there.x - x, there.z - z)).toBeLessThan(0.02);
    }
  });

  it('does not end the match for a team that only has a mark left, for friend or enemy', () => {
    for (const [first, last] of [[0, 1], [1, 0], [2, 3]]) {
      const rig = playOnline({ plan: PAIRS, lag: { lag: 100, jitter: 40 } }, () => ({}));
      rig.run(0.5);
      const { world } = rig.real;
      const team = world.all[first].team;
      for (const u of world.all) if (u.team !== team) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
      const kill = (id: number) => {
        world.all[id].status.clear();
        world.damage(world.all[id], 1e9);
      };
      kill(first);
      rig.run(RESPAWN.delay[2] - RESPAWN.telegraph / 2);
      kill(last);
      rig.run(2);
      expect(rig.match.world.resultFor(team)).toBe('playing');
      expect(rig.match.world.all[first].alive).toBe(true);
      expect(rig.match.world.units.map((u) => u.id)).toContain(first);
      // Everyone counts down to the same moment, also for who has no body any more.
      rig.run(3);
      expect(Math.abs(rig.match.world.all[last].deadTime - world.all[last].deadTime)).toBeLessThan(0.5);
      kill(first);
      rig.run(0.5);
      expect(rig.match.world.resultFor(team)).toBe('lost');
    }
  });

  it('brings the others back, once each', () => {
    const { rig } = rigged([1, 2]);
    rig.run(3);
    expect(rig.match.world.units.map((u) => u.id)).toEqual([0, 3]);
    rig.run(RESPAWN.delay[2]);
    expect(rig.match.world.units.map((u) => u.id).sort()).toEqual([0, 1, 2, 3]);
    expect(rig.match.world.units.every((u) => u.alive)).toBe(true);
    const back = rig.events.flatMap((e) => (e.type === 'respawn' ? [e.unit] : []));
    expect(back.sort()).toEqual([1, 2]);
  });
});

describe('messages from a client', () => {
  it('has room for the longest setup, and reads it back', () => {
    for (const teamSize of TEAM_SIZES) {
      const plan = new Lobby({ ...botsPlan(teamSize), bots: Array(teamsOf(teamSize)).fill(Array(teamSize).fill('barbarian')) }).plan;
      const hello = { t: 'hello', v: PROTOCOL, key: 'k'.repeat(40), name: 'n'.repeat(12), champion: 'barbarian', guest: false, plan } as const;
      expect(readClientMessage(JSON.stringify(hello))).toEqual(hello);
    }
  });
  it('refuses anything that is not exactly right', () => {
    const input = (i: unknown) => JSON.stringify({ t: 'input', match: 1, i: [i] });
    for (const text of [
      'nonsense',
      '{"t":"plan","plan":{"teamSize":1,"off":[],"bots":[],"meteors":"yes"}}',
      '{"t":"plan","plan":{"teamSize":4,"off":[],"bots":[]}}',
      '{"t":"plan","plan":{"teamSize":2,"bots":[]}}',
      '{"t":"plan","plan":{"teamSize":2,"off":[5],"bots":[]}}',
      '{"t":"plan","plan":{"teamSize":2,"off":["1"],"bots":[]}}',
      '{"t":"plan","plan":{"teamSize":3,"off":[],"bots":[[],[],[]]}}',
      '{"t":"plan","plan":{"teamSize":1,"off":[],"bots":[0,99]}}',
      `{"t":"hello","v":${PROTOCOL},"key":"short","name":"Ana","champion":"tank"}`,
      `{"t":"hello","v":${PROTOCOL},"key":"0123456789abcdef","name":"<b>loud</b>","champion":"tank"}`,
      '{"t":"pick","champion":"__proto__"}',
      '{"t":"botPick","team":2,"nth":-1,"champion":"tank"}',
      '{"t":"botPick","team":2,"nth":0,"champion":"elf"}',
      '{"t":"plan","plan":{"teamSize":2,"off":[],"bots":[["elf"],[]]}}',
      '{"t":"team","team":9}',
      '{"t":"turn","team":2}',
      '{"t":"turn","team":0,"on":true}',
      '{"t":"ready"}',
      '{"t":"hidden","on":1}',
      input([1, 'fast', 0, null, null, 0, 0]),
      input([1.5, 0, 0, null, null, 0, 0]),
      input([1, 0, 0, null, null, 0]),
      input([1, 1e400, 0, null, null, 0, 0]),
      JSON.stringify({ t: 'input', match: 1, i: [] }),
      JSON.stringify({ t: 'input', match: 1, i: Array(4).fill([1, 0, 0, null, null, 0, 0]) }),
      JSON.stringify({ t: 'input', match: 1, i: [[1, 0, 0, null, null, 0, 0]], p: 'x' }),
      `{"t":"ping","id":1,"pad":"${'x'.repeat(500)}"}`,
    ]) {
      expect(readClientMessage(text), text).toBeNull();
    }
    expect(readClientMessage(input([3, 0.5, 0, null, null, 0, 1]))).toEqual({ t: 'input', match: 1, i: [[3, 0.5, 0, null, null, 0, 1]] });
  });
  it('makes nobody faster than a full run, and every aim a direction', () => {
    const intent = readIntent([1, 30, 40, 0.3, 0.4, 7, 3]);
    expect(Math.hypot(intent.move.x, intent.move.z)).toBeCloseTo(1);
    expect(intent.aim).toEqual({ x: 0.6, z: 0.8 });
    expect(intent).toMatchObject({ reach: 1, attack: true, skill: true });
  });
  it('runs one input per step, however many come', () => {
    const queue = new InputQueue();
    const right = packIntent(5, { ...IDLE, move: { x: 1, z: 0 } });
    for (let i = 0; i < 10; i++) queue.add(right, 5);
    expect(queue.take(5).move).toEqual({ x: 1, z: 0 });
    // Then it guesses that the player keeps running, but not attacking, and stops after a while.
    queue.add(packIntent(6, { ...IDLE, move: { x: 1, z: 0 }, attack: true }), 6);
    expect(queue.take(6).attack).toBe(true);
    expect(queue.take(7)).toMatchObject({ move: { x: 1, z: 0 }, attack: false });
    for (let t = 8; t < 20; t++) queue.take(t);
    expect(queue.take(20)).toEqual(IDLE);
  });
  it('keeps a tap that comes too late, but not a step of running', () => {
    const queue = new InputQueue();
    queue.add(packIntent(3, { ...IDLE, move: { x: 0, z: 1 }, aim: { x: 1, z: 0 }, attack: true }), 5);
    expect(queue.take(5)).toMatchObject({ move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, attack: true });
    expect(queue.take(6).attack).toBe(false);
  });
});

describe('the slow line', () => {
  it('delays by half the lag each way, and never changes the order', () => {
    const pipe = new SlowPipe({ lag: 100, jitter: 80, stall: 1 });
    for (let i = 0; i < 300; i++) pipe.push(i / 100, String(i));
    const got: number[] = [];
    pipe.poll(0.049, (t) => got.push(+t));
    expect(got).toEqual([]);
    pipe.poll(100, (t) => got.push(+t));
    expect(got).toEqual([...Array(300).keys()]);
  });
});

describe('src/net', () => {
  const sources = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  it('can run on a server: no three.js, DOM or input', () => {
    for (const [file, source] of Object.entries(sources)) {
      if (file.endsWith('.test.ts')) continue;
      for (const [, path] of source.matchAll(/from '([^']+)'/g)) {
        expect(path, `${file} imports ${path}`).toMatch(/^(\.\/|\.\.\/(sim|data)\/|\.\.\/play$)/);
      }
      expect(source, file).not.toMatch(/\b(document|window|localStorage)\./);
    }
  });
});

describe('bushes', () => {
  const hidingPair = () => {
    const world = new World(parseMap(['XXXXX', 'X2BBX', 'X...X', 'X...X', 'X1..X', 'XXXXX'].join('\n')), [
      { team: 1, def: CHAMPIONS.archer },
      { team: 2, def: CHAMPIONS.archer },
    ]);
    const [me, enemy] = world.units;
    enemy.x += 2;
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += STEP) world.step(new Map());
      return canSee(me.team, enemy, world.units);
    };
    return run;
  };
  it('hide for the whole match', () => {
    expect(hidingPair()(200)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { seesTrap } from '../sim/targeting';
import type { Intent } from '../sim/unit';
import { botsPlan } from './lobby';
import { playOnline } from './testRig';

const plan = { ...botsPlan(1, 2, {}), bots: Array.from({ length: 8 }, () => ['trapper' as const]) };
const { effect } = CHAMPIONS.trapper.skill;

/** Alone with an enemy who does nothing and whom nothing hurts. */
function stage(lag = {}, plays: (step: number) => Partial<Intent> = () => ({})) {
  const rig = playOnline({ plan, champion: 'trapper', lag, seed: 3 }, plays);
  const { world } = rig.real;
  const me = world.players[rig.match.me.id];
  const enemy = world.players[1 - me.id];
  const step = rig.real.step.bind(rig.real);
  const at = { x: enemy.x, z: enemy.z };
  rig.real.step = (intents) => {
    Object.assign(enemy, { ...at, hp: enemy.def.hp, superCharge: 0 });
    me.hp = me.def.hp;
    return step(intents);
  };
  const trap = (x: number, z: number, of = enemy) => world.setTrap(of, { x, z }, effect);
  return { rig, world, me, enemy, trap };
}

describe('traps online', () => {
  it('of enemies never leave the server once they work', () => {
    const { rig, world, me, trap } = stage();
    // Towards the middle: the team may start in any corner.
    const side = -Math.sign(me.x);
    trap(me.x + 6 * side, me.z);
    trap(me.x + 2 * side, me.z);
    trap(me.x + 6 * side, me.z + 1, me);
    world.traps[1].inBush = true;
    trap(me.x + 9 * side, me.z);
    world.traps[3].inBush = true;
    const ids = () => rig.match.world.traps.map((t) => t.id);
    rig.run(0.8);
    expect(ids()).toEqual([1, 2, 3]);
    // The ring of each fills up here as on the server.
    for (const t of rig.match.world.traps) expect(t.arming).toBeCloseTo(0.2, 0);
    for (const t of rig.match.world.traps) expect(t.arming).toBeGreaterThan(0);
    rig.run(0.5);
    expect(world.traps).toHaveLength(4);
    expect(world.traps.filter((t) => seesTrap(me.team, t, world.units))).toHaveLength(1);
    expect(ids()).toEqual([3]);
    expect(rig.match.world.traps[0].arming).toBe(0);
    rig.received.length = 0;
    const room = rig.server.room as unknown as { players: object[]; enter(player: object): void };
    room.enter(room.players[0]);
    rig.run(1);
    expect(ids()).toEqual([3]);
    for (const text of rig.received) for (const [id] of JSON.parse(text).traps ?? []) expect(id).toBe(3);
  });

  it('tell their owner whom they caught, also in a bush far away', () => {
    const { rig, me, enemy, trap } = stage({ lag: 80 });
    // Until the shield of the start is over.
    rig.run(3.5);
    trap(enemy.x, enemy.z, me);
    rig.run(2);
    const blasts = rig.events.filter((e) => e.type === 'trapBlast');
    expect(blasts).toMatchObject([{ unit: me.id, caught: [enemy.id] }]);
  });

  it('slow the own unit without jumps', () => {
    for (const lag of [{ lag: 80 }, { lag: 200, jitter: 40 }]) {
      const way = { x: 0, z: 0 };
      const { rig, me, trap } = stage(lag, () => ({ move: way }));
      rig.run(3.5);
      // To the middle, where there is room.
      const far = Math.hypot(me.x, me.z);
      Object.assign(way, { x: -me.x / far, z: 0 });
      trap(me.x + way.x * 7, me.z);
      const mine = rig.match.me;
      let [last, most, slowest] = [mine.x, 0, Infinity];
      rig.run(2.4, () => {
        const moved = Math.abs(mine.x - last);
        last = mine.x;
        most = Math.max(most, moved);
        if (me.status.has('slow')) slowest = Math.min(slowest, mine.status.moveRate);
      });
      expect(slowest).toBeCloseTo(0.6);
      expect(rig.match.totals.biggest).toBeLessThan(0.75);
      // A frame never moves it by more than a normal step and a bit.
      expect(most).toBeLessThan(0.45);
    }
  });
});

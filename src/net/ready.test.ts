// Whether a special is ready is known to the own team only.
import { describe, expect, it } from 'vitest';
import type { Snapshot } from './messages';
import { botsPlan } from './lobby';
import { playOnline } from './testRig';

/** Two teams of 2 that nothing hurts and that never charge by themselves. */
function stage() {
  const plan = { ...botsPlan(2, 2, {}), bots: Array.from({ length: 4 }, () => ['healer' as const, 'healer' as const]) };
  const rig = playOnline({ plan, champion: 'healer', seed: 4 }, () => ({}));
  const { world } = rig.real;
  const me = world.players[rig.match.me.id];
  const mate = world.players.find((u) => u.team === me.team && u !== me)!;
  const enemies = world.players.filter((u) => u.team !== me.team);
  const full = new Set<number>();
  const step = rig.real.step.bind(rig.real);
  rig.real.step = (intents) => {
    for (const u of world.players) {
      if (!u.alive) continue;
      u.superCharge = full.has(u.id) ? 1 : 0;
      u.hp = u.def.hp;
    }
    return step(intents);
  };
  const shown = () => rig.match.world.units.filter((u) => u.alive && u.skillReady).map((u) => u.id);
  const snapshots = () => rig.received.map((text) => JSON.parse(text)).filter((m): m is Snapshot => m.t === 'snap');
  return { rig, world, me, mate, enemies, full, shown, snapshots };
}

describe('a special that is ready', () => {
  it('shows for a team mate, never for an enemy, whose charge does not leave the server', () => {
    const { rig, mate, enemies, full, shown, snapshots } = stage();
    rig.run(1);
    expect(shown()).toEqual([]);
    for (const e of enemies) full.add(e.id);
    rig.received.length = 0;
    rig.run(1);
    expect(shown()).toEqual([]);
    expect(snapshots().length).toBeGreaterThan(10);
    expect(rig.received.join()).not.toMatch(/"ready":\[/);
    // Nor is there any other word of it: a unit is sent with exactly these eight things.
    for (const s of snapshots()) for (const u of s.units) expect(u).toHaveLength(8);
    full.add(mate.id);
    rig.run(1);
    expect(shown()).toEqual([mate.id]);
    for (const s of snapshots()) expect(s.ready ?? [mate.id]).toEqual([mate.id]);
  });

  it('goes away when it is used, and with death', () => {
    const { rig, world, mate, full, shown } = stage();
    full.add(mate.id);
    rig.run(1);
    expect(shown()).toEqual([mate.id]);
    full.clear();
    rig.run(0.5);
    expect(shown()).toEqual([]);
    full.add(mate.id);
    rig.run(1);
    mate.status.clear();
    world.damage(mate, 1e9);
    full.clear();
    rig.run(0.5);
    expect(rig.match.world.units.find((u) => u.id === mate.id)!.alive).toBe(false);
    expect(shown()).toEqual([]);
  });

  it('is right for who comes back', () => {
    const { rig, me, mate, full, shown } = stage();
    full.add(mate.id);
    rig.run(1);
    const room = rig.server.room as unknown as { players: object[]; enter(player: object): void };
    const before = rig.match;
    room.enter(room.players[0]);
    rig.run(1);
    expect(rig.match).not.toBe(before);
    expect(rig.match.me.id).toBe(me.id);
    expect(shown()).toEqual([mate.id]);
  });
});

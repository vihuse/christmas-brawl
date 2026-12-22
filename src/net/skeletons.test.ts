import { describe, expect, it } from 'vitest';
import { canSee } from '../sim/targeting';
import type { Intent } from '../sim/unit';
import type { LobbyPlan } from './lobby';
import { botsPlan } from './lobby';
import { playOnline } from './testRig';

/** Everyone a Necromancer. */
const all = (teamSize: 1 | 2 | 3, teams?: number): LobbyPlan => {
  const plan = botsPlan(teamSize, teams, {});
  return { ...plan, bots: Array.from({ length: 8 / teamSize }, () => Array(teamSize).fill('necromancer')) };
};
const SLOW = { lag: 160, jitter: 60, stall: 2 };

const busy = (step: number): Partial<Intent> => {
  const a = Math.floor(step / 20) * 1.7;
  const dir = { x: Math.cos(a), z: Math.sin(a) };
  return { move: dir, aim: dir, attack: step % 25 === 0, skill: step % 60 === 0 };
};
type Rig = ReturnType<typeof playOnline>;
/** The specials of everyone are ready again and again, so that skeletons come and go all the time. */
const charged = (rig: Rig) => {
  const step = rig.real.step.bind(rig.real);
  let n = 0;
  rig.real.step = (intents) => {
    if (++n % 90 === 0) for (const u of rig.real.world.players) if (u.alive) u.superCharge = 1;
    return step(intents);
  };
};
const helpers = (units: readonly { id: number; alive: boolean; kind: { player: boolean } }[]) => units.filter((u) => !u.kind.player && u.alive).map((u) => u.id).sort();

describe('skeletons online', () => {
  for (const [name, lag] of [['a good line', {}], ['a slow line', SLOW]] as const) {
    it(`are the same on the page as on the server, with ${name}`, () => {
      let seen = 0;
      let rose = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const rig = playOnline({ plan: all(seed % 2 ? 1 : 2), champion: 'necromancer', lag, seed }, busy);
        const { me, world } = rig.match;
        // Nobody dies, so that the match goes on.
        for (const u of rig.real.world.players) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
        charged(rig);
        /** Those that this team sees, at every step of the server. */
        const past: number[][] = [];
        const step = rig.real.step.bind(rig.real);
        rig.real.step = (intents) => {
          const events = step(intents);
          const { units } = rig.real.world;
          past.push(helpers(units.filter((u) => canSee(me.team, u, units))));
          return events;
        };
        let wrong = 0;
        rig.run(25, () => {
          const mine = helpers(world.units.filter((u) => !u.unseen));
          seen = Math.max(seen, mine.length);
          // As at some moment of the last second. In a pause of the line it can be longer ago.
          const known = past.slice(-45).some((ids) => ids.join() === mine.join());
          wrong = known || past.length < 45 ? 0 : wrong + 1;
          expect(wrong, `frames in a row with other skeletons, seed ${seed}`).toBeLessThan(30);
        });
        rose += rig.events.filter((e) => e.type === 'appear').length;
        // Each one appears once: a rise is never shown twice.
        const real = rig.events.filter((e) => e.type === 'appear' && world.all[e.unit].owner === me.id).length;
        expect(real).toBeLessThanOrEqual(25 / 3 + 1);
      }
      expect(seen).toBeGreaterThan(4);
      expect(rose).toBeGreaterThan(20);
    });
  }

  it('are there for a player who comes back into the match', () => {
    const rig = playOnline({ plan: all(1, 4), champion: 'necromancer', lag: { lag: 100 } }, () => ({}));
    for (const u of rig.real.world.players) Object.defineProperty(u, 'hp', { get: () => 100, set: () => {} });
    rig.run(1);
    const { world } = rig.real;
    for (let i = 0; i < 3; i++) world.summon(world.players[rig.match.me.id]);
    // Nothing kills them.
    for (const u of world.units) if (!u.kind.player) Object.defineProperty(u, 'hp', { get: () => 1, set: () => {} });
    rig.run(1);
    const old = rig.match;
    const mine = () => rig.match.world.units.filter((u) => u.owner === rig.match.me.id && u.alive);
    expect(mine()).toHaveLength(3);
    // As with a new line. Alone here, going to the room screen would end the match.
    const room = rig.server.room as unknown as { players: object[]; enter(player: object): void };
    room.enter(room.players[0]);
    rig.run(1);
    expect(rig.match).not.toBe(old);
    expect(mine()).toHaveLength(3);
    for (const u of mine()) expect(Math.hypot(u.x - world.all[u.id].x, u.z - world.all[u.id].z)).toBeLessThan(1);
  });

  it('do not disturb the own unit: running through them needs no more corrections than running without', () => {
    const fixes = (count: number) => {
      const rig = playOnline({ plan: all(1, 2), champion: 'necromancer', lag: { lag: 200, jitter: 40 }, seed: 3 }, (step) => ({ ...busy(step), attack: false, skill: false }));
      const { world } = rig.real;
      const [me, enemy] = rig.match.me.id === 0 ? world.players : [...world.players].reverse();
      // The enemy stays away, and nobody hurts anyone.
      const step = rig.real.step.bind(rig.real);
      rig.real.step = (intents) => {
        Object.assign(enemy, { x: -enemy.x || 20, z: 18, superCharge: 0, hp: enemy.def.hp });
        me.hp = me.def.hp;
        return step(intents);
      };
      for (let i = 0; i < count; i++) world.summon(me);
      rig.run(20);
      return rig.match.totals.fixes;
    };
    expect(fixes(3)).toBeLessThanOrEqual(fixes(0) + 2);
  });
});

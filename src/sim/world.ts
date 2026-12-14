// The whole game state and its rules. Intents + dt go in, new state and events
// come out. Nothing in src/sim may touch three.js, the DOM, or input devices:
// the same code has to run on a server later.
import type { UnitDef } from '../data/types';
import type { Box, Vec2 } from './collision';
import { meleeHits } from './combat';
import { bushAt, mergeTiles, type ArenaMap } from './map';
import { Projectiles } from './projectiles';
import { CORPSE_TIME, IDLE, Unit, type Intent } from './unit';

const ROCK_HP = 100;

/** A destructible obstacle. Nothing damages rocks yet. */
export interface Rock extends Vec2 {
  hp: number;
}

/** Things that happened in a step, for animations and effects. */
export type SimEvent =
  | { type: 'attack'; unit: number }
  | { type: 'skill'; unit: number }
  | { type: 'hit'; unit: number; amount: number }
  | { type: 'death'; unit: number };

export class World {
  readonly rocks: Rock[];
  /** Everything that blocks units and projectiles, merged into few boxes. */
  readonly solids: readonly Box[];
  readonly player: Unit;
  units: Unit[];
  private readonly shots = new Projectiles();
  private events: SimEvent[] = [];

  constructor(
    readonly map: ArenaMap,
    champion: UnitDef,
    enemies: readonly UnitDef[],
  ) {
    this.rocks = map.rocks.map((r) => ({ ...r, hp: ROCK_HP }));
    this.solids = mergeTiles([...map.walls, ...this.rocks]);
    this.player = new Unit(0, champion, 'player', map.playerSpawn, { x: 0, z: -1 });
    this.units = [
      this.player,
      ...map.enemySpawns.map((s, i) => new Unit(i + 1, enemies[i % enemies.length], 'enemy', s, { x: 0, z: 1 })),
    ];
  }

  get projectiles() {
    return this.shots.live;
  }

  get result(): 'playing' | 'won' | 'lost' {
    if (!this.player.alive) return 'lost';
    return this.units.some((u) => u.team === 'enemy' && u.alive) ? 'playing' : 'won';
  }

  /** @param intents by unit id; units without one do nothing */
  step(intents: ReadonlyMap<number, Intent>, dt: number): SimEvent[] {
    this.events = [];
    for (const unit of this.units) {
      const others = this.units.filter((u) => u !== unit && u.alive).map((u) => u.body);
      const did = unit.step(intents.get(unit.id) ?? IDLE, this.solids, others, dt);
      unit.bush = bushAt(this.map, unit);
      if (did.attackStarted) this.events.push({ type: 'attack', unit: unit.id });
      if (did.skillUsed) this.events.push({ type: 'skill', unit: unit.id }); // effects come in M4
      if (did.attackLanded) this.strike(unit);
    }
    this.shots.step(dt, this.solids, this.units, this.damage);
    this.units = this.units.filter((u) => u.deadTime < CORPSE_TIME);
    return this.events;
  }

  private strike(attacker: Unit): void {
    const attack = attacker.def.basic;
    if (attack.kind === 'projectile') {
      this.shots.fire(attacker, attack, this.solids, this.units, this.damage);
      return;
    }
    for (const target of this.units) {
      if (target.team === attacker.team || !target.alive) continue;
      if (meleeHits(attacker, attacker.attackDir, target.body, attack, this.solids)) this.damage(target, attack.damage);
    }
  }

  private readonly damage = (target: Unit, amount: number): void => {
    if (!target.alive) return;
    target.hp = Math.max(0, target.hp - amount);
    this.events.push(
      target.alive ? { type: 'hit', unit: target.id, amount } : { type: 'death', unit: target.id },
    );
  };
}

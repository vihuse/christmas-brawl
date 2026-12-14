// The whole game state and its rules. Intents + dt go in, new state and events
// come out. Nothing in src/sim may touch three.js, the DOM, or input devices:
// the same code has to run on a server later.
import type { Shot, StatusEffect, StatusKind, UnitDef } from '../data/types';
import type { Box, Vec2 } from './collision';
import { meleeHits } from './combat';
import { bushAt, mergeTiles, type ArenaMap } from './map';
import { Projectiles } from './projectiles';
import { castSkill, type SkillApi } from './skills';
import { CORPSE_TIME, IDLE, Unit, type Intent } from './unit';

const ROCK_HP = 100;

/** A destructible obstacle. Nothing damages rocks yet. */
export interface Rock extends Vec2 {
  hp: number;
}

/** Things that happened in a step, for animations and effects. `unit` is a unit id. */
export type SimEvent =
  | { type: 'attack'; unit: number }
  /** A skill started; `skillLanded` follows after its windup. */
  | { type: 'skill'; unit: number }
  | { type: 'skillLanded'; unit: number }
  | { type: 'hit'; unit: number; amount: number }
  | { type: 'death'; unit: number }
  /** A shot touched a unit. A hit or death follows. */
  | { type: 'shotHit'; unit: number; heavy: boolean; dir: Vec2 }
  | { type: 'status'; unit: number; kind: StatusKind };

export class World implements SkillApi {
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
      if (did.attackLanded) this.strike(unit);
      if (did.skillStarted) this.events.push({ type: 'skill', unit: unit.id });
      if (did.skillLanded) {
        this.events.push({ type: 'skillLanded', unit: unit.id });
        castSkill(unit, this);
      }
      if (unit.alive) this.stepStatus(unit, dt);
    }
    this.shots.step(dt, this.solids, this.units, this.onShotHit);
    this.units = this.units.filter((u) => u.deadTime < CORPSE_TIME);
    return this.events;
  }

  fire(from: Unit, shot: Shot, dir: Vec2): void {
    this.shots.fire(from, shot, dir, this.solids, this.units, this.onShotHit);
  }

  applyStatus(target: Unit, status: StatusEffect): void {
    if (!target.alive) return;
    target.addStatus(status);
    this.events.push({ type: 'status', unit: target.id, kind: status.kind });
  }

  damage(target: Unit, amount: number): void {
    if (!target.alive) return;
    const taken = amount * target.status.damageRate;
    target.hp = Math.max(0, target.hp - taken);
    target.status.onDamaged();
    if (target.alive) {
      this.events.push({ type: 'hit', unit: target.id, amount: taken });
    } else {
      target.status.clear();
      this.events.push({ type: 'death', unit: target.id });
    }
  }

  private stepStatus(unit: Unit, dt: number): void {
    const { damage, healing } = unit.status.step(dt);
    if (healing > 0) unit.hp = Math.min(unit.def.hp, unit.hp + healing);
    if (damage > 0) this.damage(unit, damage);
  }

  private strike(attacker: Unit): void {
    const attack = attacker.def.basic;
    if (attack.kind === 'projectile') {
      this.fire(attacker, attack, attacker.attackDir);
      return;
    }
    for (const target of this.units) {
      if (target.team === attacker.team || !target.alive) continue;
      if (meleeHits(attacker, attacker.attackDir, target.body, attack, this.solids)) this.damage(target, attack.damage);
    }
  }

  private readonly onShotHit = (target: Unit, shot: Shot, dir: Vec2): void => {
    this.events.push({ type: 'shotHit', unit: target.id, heavy: shot.heavy ?? false, dir });
    this.damage(target, shot.damage);
    if (shot.onHit) this.applyStatus(target, shot.onHit);
  };
}

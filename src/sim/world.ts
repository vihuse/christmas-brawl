// The whole game state and its rules. Intents go in, new state and events come
// out, one fixed step at a time. Nothing in src/sim may touch three.js, the DOM,
// or input devices: the same code has to run on a server later.
import type { DropKind } from '../data/arena';
import { GUARD, type UnitKind } from '../data/helpers';
import type { Extras } from '../data/modes';
import { RESPAWN } from '../data/rules';
import type { Shot, StatusEffect, StatusKind, UnitDef } from '../data/types';
import { Arena, type Area, type ArenaEvent, type Field } from './arena';
import { segmentHitsBox, type Box, type Circle, type Vec2 } from './collision';
import { meleeHits } from './combat';
import { Crates } from './crates';
import { Meteors } from './meteors';
import { bushAt, TILE, type ArenaMap } from './map';
import type { PathFinder } from './path';
import { Projectiles, SHOT_CORE, type OnHit, type Projectile } from './projectiles';
import { seededRandom } from './random';
import { Scores, type Score } from './scores';
import { castSkill, type SkillApi } from './skills';
import { TICK } from './status';
import { canSee, type Locate } from './targeting';
import { catches, isShielded, Traps, trapSpot, type Trap, type TrapEffect } from './traps';
import { collide, CORPSE_TIME, IDLE, Unit, type Intent, type Team } from './unit';

/**
 * Seconds per step, always. The same intents give the same match on any screen
 * or server; src/sim/clock.ts turns frames into steps.
 */
export const STEP = 1 / 30;
/** A unit under a spawn shield does not get these. */
const HARMFUL: readonly StatusKind[] = ['stun', 'root', 'sleep', 'poison', 'slow'];

/** One place in a team. Who controls it, a person or a bot, is not the World's business. */
export interface Slot {
  team: Team;
  def: UnitDef;
}

/** A unit that nobody plays. It waits in reserve until something brings it in, so that numbers of units never change in a match. */
export interface HelperSlot extends Slot {
  kind: UnitKind;
  /** Id of the unit that it belongs to. */
  owner?: number;
}

/** Things that happened in a step. `unit` is a unit id. */
export type SimEvent = UnitEvent | ArenaEvent;

/** Something a unit did, or that happened to one. */
export type UnitEvent =
  | { type: 'attack'; unit: number }
  /** A skill started; `skillLanded` follows after its windup. */
  | { type: 'skill'; unit: number }
  | { type: 'skillLanded'; unit: number }
  /**
   * `amount` is what the attack did after shields, so 0 if all of it was blocked. The last hit can
   * be more than the unit had left; a death follows it.
   */
  | { type: 'hit'; unit: number; amount: number }
  /**
   * `by` is the unit that did it, if one did. `killer` is the player who gets the kill in the scores, also if a meteor
   * finished it, and only for the death of a player. `cause` says which circle on the floor it was, if it was one.
   */
  /** `wait`: seconds until it comes back, only for players in a team. */
  | { type: 'death'; unit: number; by?: number; killer?: number; cause?: 'meteor' | 'blast'; wait?: number }
  /** In `RESPAWN.telegraph` seconds a unit comes back here. Everyone may know, enemies too. */
  | { type: 'respawnSoon'; unit: number; team: Team; at: Vec2 }
  /** Back beside a team mate. */
  | { type: 'respawn'; unit: number }
  /** A helper came out of the reserve. */
  | { type: 'appear'; unit: number }
  /** A shot touched a unit. A hit follows. `shot` is the id of the projectile and `by` its shooter. */
  | { type: 'shotHit'; unit: number; heavy: boolean; dir: Vec2; shot: number; by: number }
  | { type: 'status'; unit: number; kind: StatusKind }
  /** The trap of `unit` went off, and hurts all in `caught`: nobody if only someone with a shield was there. */
  | { type: 'trapBlast'; unit: number; at: Vec2; radius: number; caught: number[] }
  /** It got what a box left: it took it, or a mate near it did. */
  | { type: 'got'; unit: number; kind: DropKind };

/** What is needed to draw a match and to aim in it. Offline the World itself, online a copy of the server's. */
export type WorldView = Pick<World, 'map' | 'arena' | 'solids' | 'units' | 'all' | 'projectiles' | 'traps' | 'places' | 'resultFor' | 'hasPlayer' | 'scores' | 'startsIn'> & {
  locate?: Locate;
};

/** A place near a unit: the angle from where it faces or from another direction, and how far away. */
interface Place {
  turn: number;
  distance: number;
}

/** For a team mate that comes back: behind it first, then the sides, then in front. */
const BESIDE: readonly Place[] = [4, 3, 5, 2, 6, 1, 7, 0].map((turn) => ({ turn: (turn * Math.PI) / 4, distance: RESPAWN.distance }));

/** For a helper: straight in the direction that is asked for, then all around, those nearest to that place first. */
const TOWARDS: readonly Place[] = [0, 0.5, 1.1]
  .flatMap((more) => Array.from({ length: 24 }, (_, i) => ({ turn: ((i % 2 ? i + 1 : -i) * Math.PI) / 24, distance: GUARD.riseAt + more })))
  .map((place) => ({ place, off: Math.hypot(Math.sin(place.turn) * place.distance, Math.cos(place.turn) * place.distance - GUARD.riseAt) }))
  .sort((a, b) => a.off - b.off)
  .map(({ place }) => place);

/** How many times a circle that lasts still works. The first is half a second after it came, so one can run out of it. */
const ticksLeft = (left: number) => Math.ceil(left / TICK - 1e-6);

/**
 * Seconds that a player waits who dies now.
 * @param time seconds since the count at the start
 */
export function respawnWait(teamSize: 2 | 3, time: number): number {
  // Steps do not add up to whole seconds exactly.
  const late = RESPAWN.later.filter(({ from }) => time >= from - 1e-6).at(-1);
  return RESPAWN.delay[teamSize] + (late?.more ?? 0);
}

const isIn = (p: Vec2, { x, z, radius }: Area) => Math.hypot(p.x - x, p.z - z) <= radius;

/** Whether an event is about the map and not about a unit. */
export const isArenaEvent = (e: SimEvent): e is ArenaEvent => !('unit' in e);

/** What a World is made with. Everything is off where nothing is said, for tests of one thing. */
export interface WorldExtras extends Extras {
  boxes?: boolean;
  /** Seconds in which nothing happens yet, for the count at the start. */
  countdown?: number;
  helpers?: readonly HelperSlot[];
  /** Which start of the map each team takes, counted from 1, by the order of their numbers. Without it the first team has the first one. */
  starts?: readonly number[];
}

export class World implements SkillApi {
  /** What stands on the map now. */
  readonly arena: Arena;
  /** The map without what is broken. */
  readonly map: ArenaMap;
  /** Everything that blocks units and projectiles. */
  readonly solids: readonly Box[];
  readonly paths: PathFinder;
  /** Without the dead, once their body is gone. */
  units: Unit[];
  /** Everyone by id, the dead and those in reserve too. */
  readonly all: readonly Unit[];
  /** The first of them: those with a place in a team. The rest are helpers. */
  readonly players: readonly Unit[];
  /** Dead players without a body. They may come back. */
  private readonly fallen: Unit[] = [];
  /** Where those who are about to come back will stand, by unit id. Nothing stops them any more, so their team is not out. */
  private readonly spots = new Map<number, Vec2 & { facing: number }>();
  /** Final place of each team that is out or has won. Several firsts are a draw. */
  readonly places = new Map<Team, number>();
  /** When each helper came, as a number that only grows. */
  private readonly came = new Map<Unit, number>();
  private comings = 0;
  private readonly tally: Scores;
  private readonly shots = new Projectiles();
  private readonly floor = new Traps();
  private readonly crates: Crates | null = null;
  private readonly meteors: Meteors | null = null;
  private nextArea = 1;
  /** Seconds until anything may happen, 0 once the match is on. */
  startsIn: number;
  /** Steps since the count at the start. */
  private steps = 0;
  /** Since the last step. */
  private events: SimEvent[] = [];
  /** Whom the unit that moves bumps into. Reused. */
  private readonly others: Circle[] = [];

  /**
   * Unit ids follow the order of the slots, from 0, and then that of the helpers.
   * @param seed for what happens by chance. It does not change the rest of the match
   */
  constructor(map: ArenaMap, slots: readonly Slot[], { boxes, meteors, lucky, countdown = 0, helpers = [], starts }: WorldExtras = {}, seed = 1) {
    this.startsIn = countdown;
    this.arena = new Arena(map);
    this.map = this.arena.map;
    this.solids = this.arena.solids;
    this.paths = this.arena.paths;
    const used = new Map<Team, number>();
    // The teams that are there share the first corners, whatever their numbers: two start opposite each other.
    const teams = [...new Set(slots.map((s) => s.team))].sort((a, b) => a - b);
    this.units = slots.map(({ team, def }, id) => {
      const nth = used.get(team) ?? 0;
      used.set(team, nth + 1);
      const spawn = map.spawns.get(starts?.[teams.indexOf(team)] ?? teams.indexOf(team) + 1)?.[nth];
      if (!spawn) throw new Error(`The map has no spawn tile for member ${nth + 1} of team ${team}`);
      const away = Math.hypot(spawn.x, spawn.z);
      const facing = away > 0 ? { x: -spawn.x / away, z: -spawn.z / away } : { x: 0, z: 1 };
      return new Unit(id, def, team, spawn, facing);
    });
    this.players = [...this.units];
    this.tally = new Scores(this.players);
    this.all = [
      ...this.players,
      ...helpers.map(({ team, def, kind, owner }, i) => {
        const unit = new Unit(slots.length + i, def, team, { x: 0, z: 0 }, { x: 0, z: 1 }, kind, owner);
        unit.hp = 0;
        return unit;
      }),
    ];
    if (boxes) this.crates = new Crates(this, seededRandom(seed + 1), lucky ? seededRandom(seed + 3) : null);
    if (meteors) this.meteors = new Meteors(this, seededRandom(seed + 2));
    // The first boxes are in the arena already.
    this.events = [];
  }

  get projectiles() {
    return this.shots.live;
  }

  /** All of them. Who may know which one says `seesTrap`. */
  get traps(): readonly Trap[] {
    return this.floor.live;
  }

  /** What each player did so far, by unit id. It stops with the match. */
  get scores(): readonly Score[] {
    return this.tally.list;
  }

  /** How the match went for a team so far. */
  resultFor(team: Team): 'playing' | 'won' | 'lost' | 'draw' {
    const place = this.places.get(team);
    if (!place) return 'playing';
    if (place > 1) return 'lost';
    return [...this.places.values()].filter((p) => p === 1).length > 1 ? 'draw' : 'won';
  }

  /** At most one team is left. */
  get over(): boolean {
    return [...this.places.values()].includes(1);
  }

  /** A living player, or one that comes back in a moment. Without one only the helpers of a team fight on, and nobody of it comes back. */
  hasPlayer(team: Team): boolean {
    return this.players.some((u) => u.team === team && (u.alive || this.spots.has(u.id)));
  }

  /** @param intents by unit id; units without one do nothing */
  step(intents: ReadonlyMap<number, Intent>): SimEvent[] {
    const dt = STEP;
    if (this.startsIn > 0) {
      this.startsIn = this.startsIn - dt < 1e-6 ? 0 : this.startsIn - dt;
      return [];
    }
    this.steps++;
    this.tally.step(dt);
    for (const unit of this.units) {
      this.lookAround(unit);
      const did = unit.step(intents.get(unit.id) ?? IDLE, this.solids, this.others, dt);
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
    this.shots.step(dt, this.solids, this.units, this.impacts);
    for (const p of this.shots.live) if (this.breaksCover(p)) this.breakTile('bush', p);
    this.crates?.step(dt);
    this.meteors?.step(dt);
    this.floor.step(dt, this.units, this.explode);
    this.stepAreas(dt);
    this.rankTeams();
    this.bringBack(dt);
    this.units = this.units.filter((u) => {
      if (u.deadTime < CORPSE_TIME) return true;
      if (u.kind.player) this.fallen.push(u);
      return false;
    });
    const { events } = this;
    this.events = [];
    return events;
  }

  /** Fills `others`. */
  private lookAround(unit: Unit): void {
    this.others.length = 0;
    for (const u of this.units) if (u !== unit && u.alive && collide(unit, u)) this.others.push(u.body);
  }

  /**
   * Brings a helper of a unit out of the reserve, between it and the nearest enemy, see `riseSpot`. If none is left there, the body of a dead one gets up.
   * @param most how many the unit may have. The oldest falls for the new one
   * @returns null if all of them live already
   */
  summon(owner: Unit, most = Infinity): Unit | null {
    const own = this.all.filter((u) => u.owner === owner.id);
    const helper = own.find((u) => !this.units.includes(u)) ?? own.filter((u) => !u.alive).sort((a, b) => b.deadTime - a.deadTime)[0];
    const living = own.filter((u) => u.alive).sort((a, b) => this.came.get(a)! - this.came.get(b)!);
    if (helper && living.length >= most) this.fall(living[0]);
    if (helper) {
      const enemy = this.nearestEnemy(owner);
      const facing = enemy ? Math.atan2(enemy.x - owner.x, enemy.z - owner.z) : owner.facing;
      this.bringIn(helper, this.riseSpot(owner, enemy && facing, helper.def.radius), facing);
      if (GUARD.shield > 0) helper.addStatus({ kind: 'shield', time: GUARD.shield, amount: 1 });
    }
    return helper ?? null;
  }

  /** Puts a helper from the reserve on the map. */
  bringIn(helper: Unit, at: Vec2, facing: number): void {
    helper.respawn(at, facing);
    helper.bush = bushAt(this.map, helper);
    if (!this.units.includes(helper)) this.units.push(helper);
    this.came.set(helper, this.comings++);
    this.events.push({ type: 'appear', unit: helper.id });
  }

  fire(from: Unit, shot: Shot, dir: Vec2): void {
    this.shots.fire(from, shot, dir, this.solids, this.units, this.impacts);
  }

  /** @param source who caused it, so that damage over time counts as theirs */
  applyStatus(target: Unit, status: StatusEffect, source?: Unit): void {
    if (!target.alive || (target.status.has('spawnShield') && HARMFUL.includes(status.kind))) return;
    target.addStatus(status, source);
    this.events.push({ type: 'status', unit: target.id, kind: status.kind });
  }

  /**
   * @param amount before shields
   * @param from who did it, if it was a unit
   * @param charges false for traps and poison, which charge nothing, also if they kill a skeleton
   * @param cause a meteor or an explosion
   */
  damage(target: Unit, amount: number, from?: Unit, charges = true, cause?: 'meteor' | 'blast'): void {
    if (!target.alive) return;
    const taken = amount * target.status.damageRate;
    const before = target.hp;
    target.hp = Math.max(0, before - taken);
    if (!this.over) this.tally.damaged(target, before - target.hp, from);
    target.status.onDamaged();
    if (taken > 0) {
      target.enterCombat();
      target.reveal();
    }
    this.events.push({ type: 'hit', unit: target.id, amount: taken });
    if (!target.alive) this.fall(target, from, charges, cause);
  }

  private fall(unit: Unit, by?: Unit, charges = true, cause?: 'meteor' | 'blast'): void {
    unit.die();
    const killer = this.over ? undefined : this.tally.fell(unit);
    const size = unit.kind.player ? this.players.filter((u) => u.team === unit.team).length : 1;
    const wait = size === 1 ? undefined : respawnWait(size === 2 ? 2 : 3, this.steps * STEP);
    unit.respawnDelay = wait ?? 0;
    this.events.push({ type: 'death', unit: unit.id, by: by?.id, killer, cause, wait });
    if (charges && by?.kind.player && by.team !== unit.team && unit.kind.killCharge > 0) by.charge(unit.kind.killCharge);
  }

  setTrap(owner: Unit, at: Vec2, effect: TrapEffect): void {
    const spot = trapSpot(at, owner.def.radius, this.map, this.solids);
    this.floor.put(owner, spot, bushAt(this.map, spot) !== undefined, effect);
  }

  /** Someone stepped on a trap. */
  private readonly explode = (trap: Trap): void => {
    const from = this.all[trap.owner];
    const effect = from.def.skill?.effect;
    if (effect?.kind !== 'trap') return;
    const { x, z } = trap;
    const reached = this.units.filter((u) => catches(trap, u, effect.blast));
    const caught = reached.filter((u) => !isShielded(u));
    this.events.push({ type: 'trapBlast', unit: from.id, at: { x, z }, radius: effect.blast, caught: caught.map((u) => u.id) });
    // The shield shows that it held, as with any hit.
    for (const unit of reached) if (!caught.includes(unit)) this.events.push({ type: 'hit', unit: unit.id, amount: 0 });
    for (const unit of caught) {
      this.damage(unit, effect.damage, from, false);
      for (const status of effect.statuses) this.applyStatus(unit, status, from);
    }
  };

  /** Breaks the rocks and bushes whose middle is in a circle. Walls never break. */
  breakCover(at: Vec2, radius: number): void {
    const hit = (t: Vec2) => Math.hypot(t.x - at.x, t.z - at.z) <= radius;
    for (const t of this.map.rocks.filter(hit)) this.change({ type: 'broke', what: 'rock', at: t });
    for (const t of this.map.bushes.flatMap((b) => b.tiles).filter(hit)) this.change({ type: 'broke', what: 'bush', at: t });
  }

  /** A basic shot of a unit that breaks rocks and bushes now, see `LUCKY`. */
  private breaksCover({ owner, shot }: Projectile): boolean {
    const from = this.all[owner];
    return shot === from.def.basic && from.status.has('breaker');
  }

  /** Breaks the bush or rock that a point is in, if there is one. */
  private breakTile(what: 'rock' | 'bush', at: Vec2): void {
    const isAt = (t: Vec2) => Math.abs(t.x - at.x) <= TILE / 2 && Math.abs(t.z - at.z) <= TILE / 2;
    const tile = what === 'rock' ? this.map.rocks.find(isAt) : bushAt(this.map, at)?.tiles.find(isAt);
    if (tile) this.change({ type: 'broke', what, at: tile });
  }

  /** Puts a circle on the floor where something will happen. */
  mark(area: Omit<Area, 'id'>): void {
    this.change({ type: 'mark', area: { id: this.nextArea++, ...area } });
  }

  /** Gives HP back. @param from the player whose circle or box it was */
  heal(target: Unit, hp: number, from?: Unit): void {
    const before = target.hp;
    target.hp = Math.min(target.def.hp, before + hp);
    if (!this.over) this.tally.healed(target.hp - before, from);
  }

  /** Tells that a unit got something out of a box. */
  got(unit: Unit, kind: DropKind): void {
    this.events.push({ type: 'got', unit: unit.id, kind });
  }

  hitCrates(by: Unit, at: Vec2, radius: number, hits: number): void {
    if (hits > 0 && by.kind.usesThings) this.crates?.hitAround(at, radius, by.id, hits);
  }

  private stepAreas(dt: number): void {
    this.arena.tick(dt);
    for (const area of [...this.arena.areas]) {
      if (area.field && ticksLeft(area.left + dt) > ticksLeft(area.left)) this.pulse(area, area.field);
      if (area.left <= 1e-6) this.land(area);
    }
  }

  /** A circle that lasts: every half second it heals its team and hurts all others in it. */
  private pulse(area: Area, { team, heal, damage }: Field): void {
    const from = this.all.find((u) => u.id === area.by);
    for (const u of this.units) {
      if (!u.alive || !isIn(u, area)) continue;
      if (u.team === team && this.healer(u) !== area) continue;
      if (u.team === team) this.heal(u, heal * TICK, from);
      else this.damage(u, damage * TICK, from);
    }
  }

  /** The circle that heals a unit: the strongest it stands in. Several do not add up, or a team of Healers could never be beaten. */
  private healer(unit: Unit): Area | null {
    let best: Area | null = null;
    for (const a of this.arena.areas) {
      if (a.field?.team === unit.team && isIn(unit, a) && a.field.heal > (best?.field?.heal ?? 0)) best = a;
    }
    return best;
  }

  /** It happens: everyone in the circle gets hurt, on whatever side they are. */
  private land(area: Area): void {
    const { id, kind, x, z, radius, crate, by } = area;
    const at = { x, z };
    this.change({ type: 'landed', area: id, kind, at, radius });
    if (area.field) return;
    if (crate !== undefined) this.change({ type: 'crateGone', crate, at });
    if (area.breaksCover) this.breakCover(at, radius);
    this.floor.destroy(at, radius);
    const from = this.all.find((u) => u.id === by);
    for (const u of this.units) if (Math.hypot(u.x - x, u.z - z) <= radius) this.damage(u, area.damage, from, true, kind === 'meteor' ? 'meteor' : 'blast');
    this.crates?.hitAround(at, radius, by, Infinity);
  }

  /** Where living units are, or will be in a moment. */
  get occupied(): Vec2[] {
    return [...this.units.filter((u) => u.alive), ...this.spots.values()];
  }

  /** Changes the map, here and for everyone who watches. */
  change(e: ArenaEvent): void {
    this.arena.apply(e);
    this.events.push(e);
  }

  private rankTeams(): void {
    const alive = new Set(this.all.filter((u) => (u.alive && u.kind.holds) || this.spots.has(u.id)).map((u) => u.team));
    // Only teams of players have a place, not that of a boss.
    for (const { team } of this.players) {
      // Teams that fall in the same step share a place.
      if (!alive.has(team) && !this.places.has(team)) this.places.set(team, alive.size + 1);
    }
    if (alive.size === 1) for (const team of alive) this.places.set(team, 1);
  }

  /**
   * The dead whose time has come return. They need a living mate only for their place, which is fixed
   * and known a moment before. From then on they come back whatever happens.
   */
  private bringBack(dt: number): void {
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const unit = this.fallen[i];
      unit.deadTime += dt;
      if (unit.deadTime < unit.respawnDelay - RESPAWN.telegraph) continue;
      let spot = this.spots.get(unit.id);
      if (!spot) {
        const mate = this.nearestMate(unit);
        if (!mate) continue;
        const { x, z } = this.spotBeside(mate, unit.def.radius);
        this.spots.set(unit.id, (spot = { x, z, facing: mate.facing }));
        this.events.push({ type: 'respawnSoon', unit: unit.id, team: unit.team, at: { x, z } });
      }
      if (unit.deadTime < unit.respawnDelay) continue;
      this.fallen.splice(i, 1);
      this.spots.delete(unit.id);
      // Whoever stands there is pushed aside by the next step.
      unit.respawn(spot, spot.facing);
      unit.protect();
      // Everyone saw the mark, so a bush there hides nothing for a moment.
      unit.reveal();
      unit.bush = bushAt(this.map, unit);
      this.units.push(unit);
      this.events.push({ type: 'respawn', unit: unit.id });
    }
  }

  /** The living team mate nearest to where a unit fell. Helpers bring nobody back. */
  private nearestMate(unit: Unit): Unit | null {
    let mate: Unit | null = null;
    let best = Infinity;
    for (const u of this.units) {
      const distance = Math.hypot(u.x - unit.x, u.z - unit.z);
      if (u.team !== unit.team || !u.kind.player || !u.alive || distance >= best) continue;
      best = distance;
      mate = u;
    }
    return mate;
  }

  /** A free place next to a unit, behind it if possible. Never on the other side of a wall. */
  private spotBeside(mate: Unit, radius: number): Vec2 {
    // Squeezed in: running pushes them apart.
    return this.firstFree(mate, radius, BESIDE, mate.facing) ?? { x: mate.x + 0.1, z: mate.z };
  }

  /** The nearest one that its team sees. */
  private nearestEnemy(unit: Unit): Unit | null {
    let nearest: Unit | null = null;
    let least = Infinity;
    for (const u of this.units) {
      const distance = Math.hypot(u.x - unit.x, u.z - unit.z);
      if (u.team === unit.team || !u.alive || distance >= least || !canSee(unit.team, u, this.units)) continue;
      least = distance;
      nearest = u;
    }
    return nearest;
  }

  /**
   * Where a helper rises: towards the enemy, so behind an owner who runs away. Diagonally ahead of one who runs
   * towards the enemy, and beside one who sees none. If there is no room, the nearest free place, but not in the way of the owner.
   * @param enemy the direction of the nearest enemy, null if there is none
   */
  private riseSpot(owner: Unit, enemy: number | null, radius: number): Vec2 {
    const { heading } = owner;
    const ahead = heading ?? owner.facing;
    let sides = [ahead + Math.PI / 2, ahead - Math.PI / 2];
    if (enemy !== null) {
      sides = [enemy];
      const off = heading === null ? Math.PI : Math.atan2(Math.sin(enemy - ahead), Math.cos(enemy - ahead));
      const beside = (GUARD.riseBeside * Math.PI) / 180;
      if (Math.abs(off) < beside) sides = off < 0 ? [ahead - beside, ahead + beside] : [ahead + beside, ahead - beside];
    }
    const isInWay = (a: number, distance: number) => heading !== null && Math.cos(a - heading) > 0 && Math.abs(Math.sin(a - heading)) * distance < owner.def.radius + radius;
    for (const side of sides) {
      const spot = this.firstFree(owner, radius, TOWARDS.slice(0, 1), side, isInWay);
      if (spot) return spot;
    }
    return this.firstFree(owner, radius, TOWARDS, sides[0], isInWay) ?? this.firstFree(owner, radius, TOWARDS, sides[0]) ?? { x: owner.x + 0.1, z: owner.z };
  }

  /** The first free place of a list around a unit. @param from the direction that the places are counted from */
  private firstFree(mate: Unit, radius: number, places: readonly Place[], from: number, isBad?: (angle: number, distance: number) => boolean): Vec2 | null {
    for (const { turn, distance } of places) {
      const a = from + turn;
      if (isBad?.(a, distance)) continue;
      const spot = { x: mate.x + Math.sin(a) * distance, z: mate.z + Math.cos(a) * distance };
      const free = [...this.spots.values()].every((s) => Math.hypot(s.x - spot.x, s.z - spot.z) > 2 * radius) && this.units.every((u) => u === mate || !u.alive || Math.hypot(u.x - spot.x, u.z - spot.z) > u.def.radius + radius);
      if (free && this.paths.clear(mate, spot, radius)) return spot;
    }
    return null;
  }

  private stepStatus(unit: Unit, dt: number): void {
    const { damage, healing, source } = unit.status.step(dt);
    if (healing > 0) unit.hp = Math.min(unit.def.hp, unit.hp + healing);
    if (damage > 0) this.damage(unit, damage, source, false);
  }

  private strike(attacker: Unit): void {
    const attack = attacker.def.basic;
    if (attack.kind === 'projectile') {
      this.fire(attacker, attack, attacker.attackDir);
      return;
    }
    for (const target of this.units) {
      if (target.team === attacker.team || !target.alive) continue;
      if (!meleeHits(attacker, attacker.attackDir, target.body, attack, this.solids)) continue;
      this.damage(target, attack.damage * attacker.status.power, attacker);
      if (!target.kind.charges) continue;
      attacker.charge();
      // What a helper hits is a hit of the special that brought it. A dead owner gets nothing.
      const owner = attacker.owner === null ? null : this.all[attacker.owner];
      owner?.charge(owner.def.skill?.specialHitCharge);
    }
    if (attacker.status.has('breaker')) {
      // What stands behind something is out of reach anyway.
      const isHit = ({ x, z }: Vec2) => meleeHits(attacker, attacker.attackDir, { x, z, r: TILE / 2 }, attack, []);
      for (const at of this.map.rocks.filter(isHit)) this.change({ type: 'broke', what: 'rock', at });
      for (const at of this.map.bushes.flatMap((b) => b.tiles).filter(isHit)) this.change({ type: 'broke', what: 'bush', at });
    }
    const { usesThings, helpsWithBoxes } = attacker.kind;
    if (!usesThings && !helpsWithBoxes) return;
    const begun = attacker.owner === null ? null : this.all[attacker.owner].box;
    for (const crate of [...this.arena.crates]) {
      if (!usesThings && crate.id !== begun) continue;
      const others = this.solids.filter((s) => s !== crate);
      if (!meleeHits(attacker, attacker.attackDir, { x: crate.x, z: crate.z, r: crate.hx }, attack, others)) continue;
      this.crates?.hit(crate, attacker.id);
    }
  }

  private readonly onShotHit = (target: Unit, { id, shot, dir, owner }: Projectile): void => {
    const from = this.units.find((u) => u.id === owner);
    this.events.push({ type: 'shotHit', unit: target.id, heavy: shot.heavy ?? false, dir, shot: id, by: owner });
    this.damage(target, shot.damage * (from?.status.power ?? 1), from);
    if (from && target.kind.charges) from.charge(shot === from.def.basic ? 1 : (from.def.skill?.specialHitCharge ?? 0));
    if (shot.onHit) this.applyStatus(target, shot.onHit, from);
  };

  /** The first rock on the way of a shot that something solid just stopped. Not if that was a wall: `box` can have several tiles of both. */
  private breakRock(box: Box, { x, z, dir }: Projectile): void {
    const from = { x, z };
    const to = { x: x + dir.x * TILE, z: z + dir.z * TILE };
    const when = (t: Vec2) => segmentHitsBox(from, to, { ...t, hx: TILE / 2, hz: TILE / 2 }, SHOT_CORE) ?? Infinity;
    const first = (tiles: readonly Vec2[]) => tiles.filter((t) => Math.abs(t.x - box.x) < box.hx && Math.abs(t.z - box.z) < box.hz).reduce<{ at: Vec2 | null; t: number }>((best, at) => (when(at) < best.t ? { at, t: when(at) } : best), { at: null, t: Infinity });
    const rock = first(this.map.rocks);
    if (rock.at && rock.t < first(this.map.walls).t) this.change({ type: 'broke', what: 'rock', at: rock.at });
  }

  private readonly impacts: OnHit = {
    unit: this.onShotHit,
    solid: (box, p) => {
      const { owner } = p;
      const crate = this.arena.crates.find((c) => c === box);
      if (crate && this.all[owner].kind.usesThings) this.crates?.hit(crate, owner);
      if (!crate && this.breaksCover(p)) this.breakRock(box, p);
    },
  };
}

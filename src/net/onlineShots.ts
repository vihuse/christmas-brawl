// Shots on the client. They fly straight, so it only needs to know where and when each one left.
import type { Shot } from '../data/types';
import { segmentHitsBox, type Box, type Vec2 } from '../sim/collision';
import { MUZZLE, SHOT_CORE, type Projectile } from '../sim/projectiles';
import type { Unit } from '../sim/unit';
import { STEP, type SimEvent } from '../sim/world';
import type { Snapshot } from './messages';

/** An enemy shot leaves with its shooter, who is drawn late, and gains that time back in this many steps. */
const CATCH_UP = 6;
/** My own shot leaves at once, ahead of the server, and falls back to its time in this many steps. */
const FALL_BACK = 15;
/** It falls back by at most this many steps, or it would crawl on a very slow line. */
const MOST_BACK = 10;
/** A shot of mine and one of the server this many steps apart can still be the same one. */
const SAME = 15;
/** The server has not fired my shot this many steps after I did: it never will. */
const REFUSED = 3;

interface Flight {
  projectile: Projectile;
  /** Null for my own shot until the server shows it too. */
  id: number | null;
  predicted: boolean;
  /** The step it was fired in. */
  born: number;
  /** Centre of the shooter at that moment. */
  from: Vec2;
  /** Distance to the first wall or rock, or its range. */
  reach: number;
  /** The server says that it ended in this step. */
  ends: number;
}

type ShotHit = Extract<SimEvent, { type: 'shotHit' }>;

export class OnlineShots {
  /** The shots to draw now. */
  live: Projectile[] = [];
  private flights: Flight[] = [];
  private nextId = -1;

  /** @param shooters all units of the match, by id, also the dead ones */
  constructor(private readonly me: Unit, private readonly shooters: readonly Unit[], private readonly solids: readonly Box[]) {}

  /** My unit fires, as far as the client can tell. */
  predict(shot: Shot, dir: Vec2, tick: number): void {
    this.add(this.me, shot, { x: this.me.x, z: this.me.z }, dir, tick, null);
  }

  receive({ tick, shots, events }: Snapshot): void {
    for (const [at, e] of events) if (e.type === 'shotHit') this.hit(at, e);
    const alive = new Set<number>();
    for (const [id, owner, special, x, z, dx, dz, left] of shots) {
      alive.add(id);
      if (this.flights.some((f) => f.id === id)) continue;
      const shooter = this.shooters[owner];
      const { basic, skill } = shooter.def;
      const shot = special ? skill?.effect.kind === 'shot' && skill.effect.shot : basic.kind === 'projectile' && basic;
      if (!shot) continue;
      const flown = shot.range - left;
      const born = tick + 1 - Math.round((flown - MUZZLE) / (shot.speed * STEP));
      const mine = owner === this.me.id && this.waiting(born, shot);
      if (mine) mine.id = id;
      else this.add(shooter, shot, { x: x - dx * flown, z: z - dz * flown }, { x: dx, z: dz }, born, id);
    }
    for (const f of this.flights) {
      if (f.id === null ? tick >= f.born + REFUSED : !alive.has(f.id)) f.ends = Math.min(f.ends, tick);
    }
  }

  /**
   * @param now the step my own unit is in
   * @param view the step the others are drawn in
   * @param newest the latest step the client normally knows about
   */
  step(now: number, view: number, newest: number): void {
    this.live = [];
    this.flights = this.flights.filter((f) => {
      const { projectile: p, born, from, reach } = f;
      const time = f.predicted
        ? now - Math.min(MOST_BACK, Math.max(0, now - newest)) * Math.min(1, (now - born) / FALL_BACK)
        : view + (newest - view) * Math.max(0, Math.min(1, (view - born) / CATCH_UP));
      const flown = MUZZLE + (time - born + 1) * p.shot.speed * STEP;
      if (time >= f.ends || flown >= reach) return false;
      if (flown < MUZZLE) return true;
      p.x = from.x + p.dir.x * flown;
      p.z = from.z + p.dir.z * flown;
      p.left = p.shot.range - flown;
      this.live.push(p);
      return true;
    });
  }

  private hit(tick: number, { shot: id, by, heavy }: ShotHit): void {
    let flight = this.flights.find((f) => f.id === id);
    // A hit at close range can come before any snapshot has shown the shot.
    if (!flight && by === this.me.id) {
      flight = this.flights.find((f) => f.id === null && (f.projectile.shot.heavy ?? false) === heavy && Math.abs(f.born - tick) <= SAME);
      if (flight) flight.id = id;
    }
    if (flight && !flight.projectile.shot.pierce) flight.ends = Math.min(flight.ends, tick);
  }

  private waiting(born: number, shot: Shot): Flight | undefined {
    return this.flights.find((f) => f.id === null && f.projectile.shot === shot && Math.abs(f.born - born) <= SAME);
  }

  private add(shooter: Unit, shot: Shot, from: Vec2, dir: Vec2, born: number, id: number | null): void {
    const { range } = shot;
    const end = { x: from.x + dir.x * range, z: from.z + dir.z * range };
    const open = Math.min(1, ...this.solids.map((s) => segmentHitsBox(from, end, s, SHOT_CORE) ?? 1));
    const projectile: Projectile = {
      id: this.nextId--,
      owner: shooter.id,
      team: shooter.team,
      shot,
      ...from,
      dir,
      left: range,
      scale: shooter.def.scale,
      hit: new Set(),
    };
    this.flights.push({ projectile, id, predicted: id === null, born, from, reach: range * open, ends: Infinity });
  }
}

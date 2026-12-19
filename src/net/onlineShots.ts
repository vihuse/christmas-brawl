// Shots on the client. They fly straight, so it only needs to know where and when each one left.
import type { Shot } from '../data/types';
import { segmentHitsBox, type Box, type Vec2 } from '../sim/collision';
import { MUZZLE, SHOT_CORE, type Projectile } from '../sim/projectiles';
import type { Unit } from '../sim/unit';
import { STEP, type SimEvent } from '../sim/world';
import type { Snapshot } from './messages';

/** An enemy shot leaves with its shooter, who is drawn late, and gains that time back in this many steps. */
const CATCH_UP = 6;
/**
 * An enemy shot that comes at my unit goes on to the time of my unit, in this many steps. Both are
 * then where they will be on the server, so one that I dodge on the screen does not hurt later.
 */
const TO_ME = 6;
/** It comes at me if its path is at most this far from my unit. */
const THREAT = 1.6;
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
  /** 0 to 1, how far an enemy shot has gone from the time of the others to that of my unit. */
  lead: number;
  /** An enemy shot that reached my unit. It is not drawn any more. */
  touched: boolean;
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
      if (this.threatens(p) || f.lead > 0) f.lead = Math.min(1, f.lead + 1 / TO_ME);
      const behind = Math.max(0, now - newest);
      const time = f.predicted
        ? now - Math.min(MOST_BACK, behind) * Math.min(1, (now - born) / FALL_BACK)
        : view + (newest - view) * Math.max(0, Math.min(1, (view - born) / CATCH_UP)) + f.lead * Math.min(MOST_BACK, behind);
      const flown = MUZZLE + (time - born + 1) * p.shot.speed * STEP;
      if (time >= f.ends || flown >= reach) return false;
      if (flown < MUZZLE) return true;
      p.x = from.x + p.dir.x * flown;
      p.z = from.z + p.dir.z * flown;
      p.left = p.shot.range - flown;
      // It hit my unit: the server will say so in a moment.
      f.touched ||= f.lead > 0 && !p.shot.pierce && this.me.alive && Math.hypot(p.x - this.me.x, p.z - this.me.z) < this.me.def.radius + p.shot.radius;
      if (!f.touched) this.live.push(p);
      return true;
    });
  }

  /** An enemy shot whose way leads past my unit, with my unit still ahead of it. */
  private threatens({ team, x, z, dir, left }: Projectile): boolean {
    const { me } = this;
    if (team === me.team || !me.alive) return false;
    const along = (me.x - x) * dir.x + (me.z - z) * dir.z;
    const aside = Math.abs((me.x - x) * dir.z - (me.z - z) * dir.x);
    return along > 0 && along < left + THREAT && aside < THREAT;
  }

  /** Something on the map broke or appeared: shots may fly further now, or less far. */
  solidsChanged(): void {
    for (const f of this.flights) if (f.ends === Infinity) f.reach = this.reach(f.from, f.projectile.dir, f.projectile.shot.range);
  }

  /** How far a shot gets before something stops it. */
  private reach(from: Vec2, dir: Vec2, range: number): number {
    const end = { x: from.x + dir.x * range, z: from.z + dir.z * range };
    return range * Math.min(1, ...this.solids.map((s) => segmentHitsBox(from, end, s, SHOT_CORE) ?? 1));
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
    this.flights.push({ projectile, id, predicted: id === null, born, from, reach: this.reach(from, dir, range), ends: Infinity, lead: 0, touched: false });
  }
}

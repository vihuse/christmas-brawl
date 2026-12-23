// A match that runs on a server, as one player's client shows it:
//  - my own unit is predicted: it runs the same Unit.step here, at once, and every snapshot
//    corrects it. Hits, damage, charge and death only ever come from the server
//  - everyone else is drawn a moment late, on the way between two snapshots
import { CHAMPIONS } from '../data/champions';
import { REGEN } from '../data/rules';
import type { Play, PlayHooks } from '../play';
import type { ArenaEvent } from '../sim/arena';
import type { Circle, Vec2 } from '../sim/collision';
import { bushAt, type ArenaMap } from '../sim/map';
import { reserve } from '../sim/match';
import { damp } from '../sim/movement';
import type { Trap } from '../sim/traps';
import { collide, CORPSE_TIME, type Intent, type Team, type Unit, type UnitActions } from '../sim/unit';
import { isArenaEvent, STEP, World, type SimEvent, type WorldView } from '../sim/world';
import { guessIntent } from './inputQueue';
import { INPUTS_PER_MESSAGE, packIntent, readIntent, SNAPSHOT_EVERY, type WireIntent, type ClientMessage, type Snapshot, type StartMessage, type WireUnit } from './messages';
import { OnlineShots } from './onlineShots';
import { Timeline } from './timeline';

/** The others are drawn this many steps (0.1 s) behind the newest snapshot, so that the next one is there in time. */
const VIEW_DELAY = SNAPSHOT_EVERY + 1;
/** Without news a unit runs on for this many steps, then it waits. */
const RUN_ON = 3;
/** Inputs arrive at the server this many steps before they are needed. */
const EARLY = 0.5;
/** After a longer break than this many steps the client jumps to the present. */
const MOST_STEPS = 10;
/** Corrections of my unit fade out at this rate per second, so they do not look like jumps. */
const FIX_RATE = 12;
/** A bigger one than this, in world units, jumps. */
const FIX_JUMP = 2.5;
/** Smaller ones do not count in the numbers: nobody can see them. */
const FIX_COUNTS = 0.05;
/**
 * Snapshots are drawn in time if they are no later than the latest twentieth of the last 5 s. The
 * old server was 33 ms later every 3 s, and a wrong guess then made the others jump.
 */
const LATE_SHARE = 0.05;
const LATE_WINDOW = 5;
/** After a wrong guess a unit slides back to where it is by this share per step, at least by the second number. */
const SLIDE = 0.06;
const LEAST_SLIDE = 0.02;
/** Further than this, in world units, it jumps. */
const FAR_OFF = 3;
/** Nobody runs this far in a step, not even in a frenzy with the speed of a box: the picture skipped some time, after a hiccup. */
const SKIPPED = 0.4;
/** Someone who is out and watches their team says so every this many steps (1 s). */
const WATCHING = 30;
/** Own events this many steps apart can still be the same one. */
const SAME = 15;
/** A trap that is put stays so here until the server says that it works. */
const ALMOST_SET = 1e-3;
/** Seconds of corrections that the numbers look back on. */
const STATS_TIME = 10;

/** How one of the others was drawn in the last step. */
interface Drawn {
  /** Where the snapshots put it, and how it moved. */
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Beyond the newest snapshot: a guess. */
  guessed: boolean;
  /** How far it is drawn from there, to hide a wrong guess. */
  offX: number;
  offZ: number;
}

interface Known {
  snapshot: Snapshot;
  units: Map<number, WireUnit>;
}

type OwnEvent = 'attack' | 'skill' | 'skillLanded';
/** While the match counts down. */
const NOTHING_DONE: UnitActions = { attackStarted: false, attackLanded: false, skillStarted: false, skillLanded: false };
const OWN_EVENTS: readonly string[] = ['attack', 'skill', 'skillLanded'] satisfies OwnEvent[];

export class OnlineMatch implements Play {
  readonly online = true;
  readonly world: WorldView;
  readonly me: Unit;
  readonly slots: readonly Team[];
  readonly names: readonly string[];
  /** Counts up in a room. */
  readonly id: number;
  /** All units by id. `world.units` loses the dead ones. */
  private readonly units: readonly Unit[];
  /** Those of others. */
  private readonly others: readonly Unit[];
  private readonly shots: OnlineShots;
  /** Those that the server tells this team about. */
  private readonly traps: Trap[] = [];
  /** The step my unit is in: early enough for its inputs to reach the server in time. */
  private readonly commands = new Timeline(0.8, EARLY);
  /** The step the others are drawn in. */
  private readonly playback = new Timeline(LATE_SHARE, -VIEW_DELAY, LATE_WINDOW);
  private readonly drawn = new Map<number, Drawn>();
  /** The step in which each helper last died, by id: an older snapshot does not bring it back. */
  private readonly diedAt = new Map<number, number>();
  private tick = 0;
  private view = 0;
  private readonly snapshots: Known[] = [];
  private newest: Known | null = null;
  private fresh = false;
  /** My inputs that the newest snapshot does not know yet. */
  private readonly inputs = new Map<number, Intent>();
  private readonly sentAt = new Map<number, number>();
  /** Inputs not sent yet. */
  private readonly unsent: WireIntent[] = [];
  /** My unit has been where the server says. Who comes back starts somewhere else. */
  private placed: boolean;
  /** Whose mark is on the ground: they come back whatever happens. By unit id. */
  private readonly coming = new Set<number>();
  /** My unit just came back from the dead, and the picture does not know yet. */
  private back = false;
  /** Steps since something was sent. */
  private quiet = 0;
  /** A ping for the next message, set by the client. */
  ping: number | null = null;
  /** The last input that the newest snapshot does know. */
  private settled: Intent | null = null;
  /** The others as my unit bumps into them. */
  private bodies: Circle[] = [];
  /** How far my unit is drawn from where it should be. */
  private readonly fix = { x: 0, z: 0 };
  private fixes: { at: number; size: number }[] = [];
  /**
   * The newest step that came in this frame. After a pause all that came meanwhile arrives at
   * once; only the newest of them says how late snapshots are.
   */
  private arrived: number | null = null;
  /** All corrections of this match, and the biggest. */
  private fixCount = 0;
  private fixBiggest = 0;
  private pending: Snapshot['events'] = [];
  /** What my unit already did here, until the server says so too. */
  private expected: { type: OwnEvent; tick: number }[] = [];

  /** @param ping seconds for a round trip, so that the first inputs are in time too */
  constructor(
    map: ArenaMap,
    private readonly start: StartMessage,
    private now: number,
    ping: number,
    private readonly send: (message: ClientMessage) => void,
    private readonly hooks: PlayHooks,
  ) {
    const base = new World(map, start.slots.map(({ team, champion }) => ({ team, def: CHAMPIONS[champion] })), { helpers: reserve(start.slots), starts: start.starts });
    this.units = base.all;
    this.me = base.all[start.you];
    this.others = base.all.filter((u) => u !== this.me);
    this.slots = start.slots.map((s) => s.team);
    this.names = start.slots.map((s) => s.name);
    this.id = start.match;
    this.placed = start.tick === 0;
    // Nobody knows about helpers until a snapshot shows them.
    for (const unit of base.all) if (!unit.kind.player) unit.unseen = true;
    const startsIn = () => Math.max(0, start.begins - this.tick) * STEP;
    const shots = (this.shots = new OnlineShots(this.me, base.players, base.solids));
    this.world = {
      map: base.map,
      arena: base.arena,
      solids: base.solids,
      units: base.units,
      all: base.all,
      places: base.places,
      scores: base.scores,
      resultFor: (team) => base.resultFor(team),
      traps: this.traps,
      hasPlayer: (team) => base.players.some((u) => u.team === team && (u.alive || this.coming.has(u.id))),
      locate: (unit) => this.locate(unit),
      get startsIn() {
        return startsIn();
      },
      get projectiles() {
        return shots.live;
      },
    };
    // Someone who comes back into the match: without those who are out already.
    for (const [id, deadTime, respawnDelay] of start.gone) Object.assign(this.units[id], { hp: 0, deadTime, respawnDelay });
    this.world.units = base.units.filter((u) => u.alive);
    // By now the server is a few steps in. Inputs for those would come too late.
    this.commands.begin(now, start.tick + ping / STEP + 2);
    this.playback.begin(now, start.tick - VIEW_DELAY);
    this.tick = Math.floor(this.commands.at(now)) - 1;
    this.view = start.tick ? start.tick - VIEW_DELAY : 0;
    for (const e of start.arena) this.arrive(start.tick, e);
  }

  receive(snapshot: Snapshot): void {
    if (snapshot.match !== this.start.match) return;
    this.arrived = Math.max(this.arrived ?? -Infinity, snapshot.tick);
    for (const [tick, next] of snapshot.got) {
      const at = this.sentAt.get(tick);
      if (at !== undefined) this.commands.sample(at, next);
    }
    this.newest = { snapshot, units: new Map(snapshot.units.map((u) => [u[0], u])) };
    this.snapshots.push(this.newest);
    this.bodies = snapshot.units.filter((u) => u[5] > 0 && collide(this.me, this.units[u[0]])).map(([id, x, z]) => ({ x, z, r: this.units[id].def.radius }));
    for (const [id, kills, deaths, assists, damage, healing] of snapshot.scores ?? []) Object.assign(this.world.scores[id], { kills, deaths, assists, damage, healing });
    if (snapshot.traps) this.traps.splice(0, Infinity, ...snapshot.traps.flatMap(([id, owner, x, z, arming]): Trap[] => {
      const { team, def } = this.units[owner];
      const effect = def.skill?.effect;
      // The server says when it is gone, and only names those that this team sees.
      return effect?.kind === 'trap' ? [{ id, owner, team, x, z, radius: effect.radius, arm: effect.arm, arming, left: effect.lasts, inBush: false }] : [];
    }));
    this.pending.push(...snapshot.events);
    this.shots.receive(snapshot);
    // At once, because my unit is ahead of the server: it must not bump into what is gone.
    for (const [tick, e] of snapshot.events) {
      if (isArenaEvent(e)) this.arrive(tick, e);
      // Also at once: my unit is dead as soon as the snapshot says so, before the event is shown.
      else if (e.type === 'death') this.units[e.unit].respawnDelay = e.wait ?? 0;
    }
    this.fresh = true;
  }

  /** The map changed in this step of the server. */
  private arrive(tick: number, e: ArenaEvent): void {
    // A circle has to run out in the same step of my unit in which the server looks who is in it.
    const late = (this.tick - tick) * STEP;
    this.world.arena.apply(e.type === 'mark' ? { ...e, area: { ...e.area, left: e.area.left - late } } : e);
    this.shots.solidsChanged();
  }

  /** Call before messages are handed over. @param now seconds, the local clock */
  setNow(now: number): void {
    this.now = now;
  }

  advance(_dt: number, events: SimEvent[]): number {
    const { now } = this;
    if (this.arrived !== null) this.playback.sample(now, this.arrived);
    this.arrived = null;
    if (this.fresh) this.correct();
    if (this.back) {
      this.back = false;
      this.coming.delete(this.me.id);
      this.join(this.me);
      events.push({ type: 'respawn', unit: this.me.id });
    }
    const command = this.commands.at(now);
    const view = this.playback.at(now);
    // Far behind after a pause, or far ahead after a wrong first guess, which would stand still.
    if (Math.abs(command - this.tick) > MOST_STEPS) this.tick = Math.floor(command) - 1;
    while (this.tick + 1 <= command) {
      this.tick++;
      this.step(Math.max(this.view, view - (command - this.tick)), events);
    }
    return Math.max(0, Math.min(1, command - this.tick));
  }

  /** For the report of the whole match. */
  get totals(): { others: number; fixes: number; biggest: number } {
    return { others: (this.tick - this.view) * STEP * 1000, fixes: this.fixCount, biggest: this.fixBiggest };
  }

  /** For the perf panel. */
  get stats(): [name: string, value: string][] {
    const recent = this.fixes.filter((f) => f.at > this.now - STATS_TIME);
    const ms = (steps: number) => `${(steps * STEP * 1000).toFixed(0)} ms`;
    return [
      ['others', `-${ms(this.tick - this.view)}`],
      ['fixes 10 s', String(recent.length)],
      ['biggest', Math.max(0, ...recent.map((f) => f.size)).toFixed(2)],
    ];
  }

  private step(view: number, events: SimEvent[]): void {
    const { me, fix, tick } = this;
    this.view = view;
    const wire = packIntent(tick, this.hooks.intent());
    const intent = readIntent(wire);
    this.unsent.push(wire);
    this.quiet++;
    // A tap goes at once: waiting a step for the next input would make it 33 ms later. Who is out
    // only shows that they still watch, and after the result nothing goes: messages are counted.
    const over = this.world.resultFor(me.team) !== 'playing';
    const now = me.alive ? this.unsent.length >= INPUTS_PER_MESSAGE || intent.attack || intent.skill : this.quiet >= WATCHING;
    if (over || (!me.alive && !now)) this.unsent.length = 0;
    else if (now) {
      this.quiet = 0;
      const ping = this.ping === null ? {} : { p: this.ping };
      this.send({ t: 'input', match: this.start.match, i: this.unsent.splice(0), ...ping });
      this.ping = null;
    }
    this.inputs.set(tick, intent);
    this.sentAt.set(tick, this.now);
    this.sentAt.delete(tick - 120);

    me.x -= fix.x;
    me.z -= fix.z;
    const did = this.predict(tick, intent);
    const left = 1 - damp(FIX_RATE, STEP);
    fix.x *= left;
    fix.z *= left;
    me.x += fix.x;
    me.z += fix.z;
    this.act(did, events);

    this.world.arena.tick(STEP);
    for (const t of this.traps) if (t.arming > 0) t.arming = Math.max(ALMOST_SET, t.arming - STEP);
    this.showOthers();
    this.shots.step(tick, view, view + VIEW_DELAY);
    this.playEvents(events);
    if (this.world.units.some((u) => u.deadTime >= CORPSE_TIME)) {
      this.world.units = this.world.units.filter((u) => u.deadTime < CORPSE_TIME);
    }
    this.hooks.stepped();
  }

  /** One step of my unit: what the World does with it, except everything others do to it. */
  private predict(tick: number, intent: Intent): UnitActions {
    const { me, world } = this;
    if (tick <= this.start.begins) return NOTHING_DONE;
    const did = me.step(intent, world.solids, this.bodies, STEP);
    me.bush = bushAt(world.map, me);
    if (me.alive) me.hp = Math.min(me.def.hp, me.hp + me.status.step(STEP).healing);
    return did;
  }

  /** Takes the server's word for my unit, then repeats the inputs it has not seen yet. */
  private correct(): void {
    this.fresh = false;
    const { me, fix, inputs } = this;
    const { tick, me: saved } = this.newest!.snapshot;
    for (const [at, intent] of inputs) {
      if (at > tick) break;
      this.settled = intent;
      inputs.delete(at);
    }
    if (!saved) return;
    const { x, z, alive } = me;
    me.load(saved);
    // Back from the dead, somewhere else. That is no correction.
    if (!alive && me.alive) {
      this.placed = false;
      this.back = true;
    }
    let last = this.settled;
    let missing = 0;
    for (let at = tick + 1; at <= this.tick; at++) {
      const known = inputs.get(at);
      missing = known ? 0 : missing + 1;
      last = known ?? last;
      if (last) this.predict(at, known ?? guessIntent(last, missing));
    }
    const off = { x: x - me.x, z: z - me.z };
    const size = Math.hypot(off.x - fix.x, off.z - fix.z);
    const { placed } = this;
    this.placed = true;
    if (placed && size > FIX_COUNTS) {
      this.fixes = this.fixes.filter((f) => f.at > this.now - STATS_TIME);
      this.fixes.push({ at: this.now, size });
      this.fixCount++;
      this.fixBiggest = Math.max(this.fixBiggest, size);
    }
    const jump = !placed || Math.hypot(off.x, off.z) > FIX_JUMP;
    fix.x = jump ? 0 : off.x;
    fix.z = jump ? 0 : off.z;
    me.x += fix.x;
    me.z += fix.z;
  }

  /** Shows at once what my unit started, instead of one round trip later. */
  private act(did: UnitActions, events: SimEvent[]): void {
    const { me, tick } = this;
    const { basic, skill } = me.def;
    const own = (type: OwnEvent) => {
      events.push({ type, unit: me.id });
      this.expected.push({ type, tick });
    };
    if (did.attackStarted) own('attack');
    if (did.attackLanded && basic.kind === 'projectile') this.shots.predict(basic, me.attackDir, tick);
    if (did.skillStarted) own('skill');
    if (!did.skillLanded) return;
    own('skillLanded');
    if (skill?.effect.kind === 'shot') this.shots.predict(skill.effect.shot, me.skillDir, tick);
  }

  private showOthers(): void {
    const { view, snapshots, world } = this;
    while (snapshots.length > 2 && snapshots[2].snapshot.tick <= view) snapshots.shift();
    // HP and statuses are shown as early as hits are.
    const latest = snapshots.filter((s) => s.snapshot.tick <= view + VIEW_DELAY).at(-1);
    if (!latest) return;
    for (const [team, place] of latest.snapshot.places) world.places.set(team, place);
    for (const unit of this.others) {
      if (!unit.alive) {
        unit.deadTime += STEP;
        if (unit.kind.player || !this.hasRisen(unit)) continue;
        this.bringIn(unit);
      }
      this.place(unit);
      const wire = latest.units.get(unit.id);
      if (!wire) continue;
      const [, , , , , hp, calm, statuses] = wire;
      unit.hp = hp;
      // The server only says it of team mates, and only whether it is full.
      unit.superCharge = latest.snapshot.ready?.includes(unit.id) ? 1 : 0;
      unit.calmFor = calm ? REGEN.delay : 0;
      unit.status.load(statuses.map(([kind, left, amount, low]) => [kind, left, amount, 0, low]));
    }
  }

  /** A helper that is dead or in reserve here lives at the time that is drawn: it rose, or came out of a bush. */
  private hasRisen({ id }: Unit): boolean {
    const known = this.snapshots.filter((s) => s.snapshot.tick <= this.view).at(-1);
    return (known?.units.get(id)?.[5] ?? 0) > 0 && known!.snapshot.tick > (this.diedAt.get(id) ?? -1);
  }

  /** Into the picture, where the snapshots have it. */
  private bringIn(unit: Unit): void {
    Object.assign(unit, { hp: unit.def.hp, deadTime: 0, unseen: true });
    this.join(unit);
    this.place(unit);
  }

  /** Puts a unit where it was at the time that is drawn, or hides it. */
  private place(unit: Unit): void {
    const { view, snapshots } = this;
    const next = snapshots.findIndex((s) => s.snapshot.tick > view);
    const before = snapshots[next < 0 ? snapshots.length - 1 : next - 1];
    const a = before?.units.get(unit.id);
    const b = snapshots[next]?.units.get(unit.id);
    const at = a ?? b;
    const wasUnseen = unit.unseen;
    unit.unseen = !at;
    // Seen is what the server says. The bush must not hide it a second time.
    unit.revealed = at ? 1 : 0;
    if (!at) return;
    let [, x, z, facing, gait] = at;
    const guessed = next < 0;
    if (a && b) {
      const share = (view - before.snapshot.tick) / (snapshots[next].snapshot.tick - before.snapshot.tick);
      x += (b[1] - x) * share;
      z += (b[2] - z) * share;
      facing += Math.atan2(Math.sin(b[3] - facing), Math.cos(b[3] - facing)) * share;
      gait = b[4];
    } else if (a && guessed) {
      const speed = this.velocity(unit.id);
      const more = Math.min(RUN_ON, view - before.snapshot.tick);
      x += speed.x * more;
      z += speed.z * more;
    }
    const { offX, offZ } = this.slide(unit.id, x, z, guessed, wasUnseen);
    unit.x = x + offX;
    unit.z = z + offZ;
    unit.facing = facing;
    unit.gait = gait;
    unit.bush = bushAt(this.world.map, unit);
  }

  /** Where a unit is drawn, next to where the snapshots put it: a wrong guess fades away instead of jumping. */
  private slide(id: number, x: number, z: number, guessed: boolean, appeared: boolean): Drawn {
    const old = this.drawn.get(id);
    if (!old || appeared) {
      const drawn = { x, z, vx: 0, vz: 0, guessed, offX: 0, offZ: 0 };
      this.drawn.set(id, drawn);
      return drawn;
    }
    const offX = old.x + old.vx - x;
    const offZ = old.z + old.vz - z;
    if (old.guessed || Math.hypot(x - old.x, z - old.z) > SKIPPED) {
      old.offX += offX;
      old.offZ += offZ;
    }
    const off = Math.hypot(old.offX, old.offZ);
    const left = off > FAR_OFF || off <= LEAST_SLIDE ? 0 : 1 - Math.max(SLIDE, LEAST_SLIDE / off);
    old.offX *= left;
    old.offZ *= left;
    old.vx = x - old.x;
    old.vz = z - old.z;
    // After a skip the speed of this step means nothing.
    if (Math.hypot(old.vx, old.vz) > SKIPPED) old.vx = old.vz = 0;
    old.x = x;
    old.z = z;
    old.guessed = guessed;
    return old;
  }

  /** Per step, from the two newest snapshots. */
  private velocity(id: number): Vec2 {
    const [old, last] = this.snapshots.slice(-2);
    const a = old?.units.get(id);
    const b = last?.units.get(id);
    if (!a || !b) return { x: 0, z: 0 };
    const steps = last.snapshot.tick - old.snapshot.tick;
    return { x: (b[1] - a[1]) / steps, z: (b[2] - a[2]) / steps };
  }

  /** Where a unit probably is in the step my unit is in. Auto-aim uses it, or it would aim at the past. */
  private locate(unit: Unit): Vec2 {
    const known = this.newest?.units.get(unit.id);
    if (!known || unit === this.me) return unit;
    const { x, z } = this.velocity(unit.id);
    const steps = Math.max(0, Math.min(MOST_STEPS, this.tick - this.newest!.snapshot.tick));
    return { x: known[1] + x * steps, z: known[2] + z * steps };
  }

  /** Back into the world after its death. */
  private join(unit: Unit): void {
    if (!this.world.units.includes(unit)) this.world.units = [...this.world.units, unit];
  }

  private playEvents(events: SimEvent[]): void {
    const { me, view } = this;
    this.expected = this.expected.filter((e) => e.tick > this.tick - 2 * SAME);
    this.pending = this.pending.filter(([tick, e]) => {
      if (isArenaEvent(e)) {
        if (tick <= view + VIEW_DELAY) events.push(e);
        return tick > view + VIEW_DELAY;
      }
      const unit = this.units[e.unit];
      const action = OWN_EVENTS.includes(e.type);
      if (unit === me && action) {
        const known = this.expected.findIndex((own) => own.type === e.type && Math.abs(own.tick - tick) <= SAME);
        if (known < 0) events.push(e);
        else this.expected.splice(known, 1);
        return false;
      }
      // Movements belong to the late picture of a unit. Hits are shown as soon as it can be seen.
      // My own respawn is shown as soon as my unit can move again.
      if (e.type === 'respawn' && unit === me) return false;
      const comes = e.type === 'respawn' || e.type === 'appear';
      const blast = e.type === 'trapBlast';
      const due = action || (unit.unseen && !blast) || comes ? view : view + VIEW_DELAY;
      if (tick > due) return true;
      // The body of a helper that nobody here had seen.
      if (e.type === 'death' && !unit.kind.player && !this.world.units.includes(unit)) this.bringIn(unit);
      if (e.type === 'death' && unit !== me) {
        unit.hp = 0;
        this.diedAt.set(unit.id, tick);
      }
      if (comes) this.bringIn(unit);
      if (e.type === 'respawnSoon') this.coming.add(unit.id);
      else if (e.type === 'respawn') this.coming.delete(unit.id);
      if (!unit.unseen || blast || e.type === 'death' || e.type === 'respawn' || e.type === 'respawnSoon') events.push(e);
      return false;
    });
  }
}

import type * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import { LUCKY, type DropKind } from '../data/arena';
import { aimReach } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { crateState } from '../sim/crates';
import { canSee, seesTrap } from '../sim/targeting';
import { trapSpot, type Trap } from '../sim/traps';
import type { Team, Unit } from '../sim/unit';
import { isArenaEvent, STEP, type SimEvent, type WorldView } from '../sim/world';
import type { ArenaEvent } from '../sim/arena';
import { AimHold, type SkillShot } from './aimHold';
import { AimIndicator, type AimPreview } from './aimIndicator';
import { ArenaView } from './arena';
import { AreaMarks } from './areaMarks';
import { TopDownCamera, type ScreenPoint } from './camera';
import { CAMERA, HIT_STOP, IMPACT_RANGE } from './config';
import { CrateViews } from './crateViews';
import { MeteorView } from './meteor';
import { ProjectileViews, weaponHeight } from './projectileViews';
import { SpawnMarks } from './spawnMarks';
import { teamColor } from './teamColors';
import { TrapViews } from './trapViews';
import { UnitView } from './unitView';
import { isWatchable, killerToWatch, nearestToWatch, nextToWatch, winnerToShow } from './watch';
import { Vfx } from './vfx';

/** A unit as drawn this frame, for the HP bars. */
export interface ShownUnit {
  unit: Unit;
  /** Smoothed position on the ground. */
  at: Vec2;
  color: number;
  own: boolean;
}

/** A team mate of the player, alive or waiting for the respawn. */
export interface ShownMate {
  unit: Unit;
  /** Where it is drawn. */
  at: Vec2;
}

/** Seconds that the picture of what a unit got from a box stays over it. */
const GIFT_TIME = 1.4;

/** At the end the camera goes to the last one who fell, if that was not longer ago than this, in seconds. */
const LAST_KILL = 0.5;

/** Damage that the player can see. */
export interface ShownHit {
  /** Where the unit was, on the ground. */
  at: Vec2;
  scale: number;
  /** 0 if a shield blocked all of it. */
  amount: number;
  own: boolean;
}

/**
 * Draws a match as one player sees it. Reads its state and events, and never
 * changes either. Call step() after each sim step and update() once per frame.
 */
export class MatchView {
  private readonly arena: ArenaView;
  private readonly view: TopDownCamera;
  private readonly vfx: Vfx;
  private readonly marks: SpawnMarks;
  private readonly areas = new AreaMarks();
  private readonly traps = new TrapViews();
  private readonly meteor = new MeteorView();
  private readonly crates: CrateViews;
  private readonly projectiles: ProjectileViews;
  private readonly indicator = new AimIndicator();
  private readonly hold = new AimHold();
  private readonly units: UnitView[] = [];
  private readonly bars: ShownUnit[] = [];
  /** The units on screen that get an HP bar. The same array every frame. */
  readonly shown: ShownUnit[] = [];
  /** The player's team mates. The same array and entries every frame. */
  readonly mates: ShownMate[] = [];
  /** Damage numbers to show for this frame's events. The same array every frame. */
  readonly hits: ShownHit[] = [];
  /** Who just got something from a box, and for how long that has been shown. */
  private readonly gifts: { view: UnitView; kind: DropKind; age: number }[] = [];
  /** Seconds that the picture should stand still from now on, for a heavy hit. */
  hitStop = 0;
  /** Where the camera leans to with the mouse. It stands still while a circle is aimed. */
  private readonly look: ScreenPoint = { x: 0, y: 0 };
  private me!: Unit;
  /** The unit the camera follows: the player's, or a team mate after its death. */
  private followed!: UnitView;
  /** Seconds since the followed unit died. */
  private atBody = 0;
  private mine!: UnitView;
  /** The player is out and watches the others. */
  private watching = false;
  /** Nothing goes on any more, so the camera goes to nobody else. */
  still = false;
  /** Who got the credit for the last death of each unit, by id. */
  private readonly killers = new Map<number, number | undefined>();
  /** Who fell last, and how many seconds ago. */
  private fallen: { view: UnitView; age: number } | null = null;
  /** After the end: the last one who fell, if the camera had to go there to show it. */
  private finale: UnitView | null = null;
  /** Seconds since the end, and whether the camera has gone to the winners. */
  private overFor = 0;
  private atWinner = false;
  /** They want to see the next one. */
  private skip = false;
  /** Seconds since the followed unit went out of sight, while watching. */
  private lostFor = 0;
  /** Where it was seen last. The camera must not give away where someone hides. */
  private readonly lastSeen: Vec2 = { x: 0, z: 0 };

  /** @param me the player's unit */
  constructor(
    private readonly lib: AssetLibrary,
    private readonly scene: THREE.Scene,
    private world: WorldView,
    me: Unit,
  ) {
    const { map } = world;
    this.arena = new ArenaView(lib, map);
    this.vfx = new Vfx();
    this.crates = new CrateViews(map.boxes.length);
    this.marks = new SpawnMarks(this.vfx);
    this.projectiles = new ProjectileViews(lib, this.vfx);
    this.view = new TopDownCamera(map.halfWidth, map.halfDepth);
    scene.add(this.arena.group, this.projectiles.group, this.marks.group, this.areas.group, this.traps.group, this.crates.group, this.meteor.mesh, this.indicator.group, this.vfx.group);
    this.show(world, me);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  /** Whether the sticks are on screen. */
  set touch(on: boolean) {
    this.view.touch = on;
  }

  /** Switches to a new match on the same map. */
  show(world: WorldView, me: Unit): void {
    this.world = world;
    this.me = me;
    for (const view of this.units) view.dispose();
    this.units.length = this.bars.length = this.shown.length = this.gifts.length = 0;
    this.projectiles.clear();
    this.vfx.clear();
    this.marks.clear();
    this.crates.clear();
    this.traps.clear();
    this.hold.clear();
    // Helpers in reserve too: making a view during the match would stutter.
    for (const unit of world.all) if (!unit.kind.player || world.units.includes(unit)) this.add(unit);
    this.mates.length = 0;
    for (const unit of world.all) if (unit.team === me.team && unit !== me && unit.kind.player) this.mates.push({ unit, at: unit });
    // Who comes back into a match may still wait for their respawn.
    this.mine = this.units.find((v) => v.unit === me) ?? this.add(me);
    this.followed = this.mine;
    this.watching = this.still = false;
    this.killers.clear();
    this.fallen = this.finale = null;
    this.overFor = 0;
    this.atWinner = false;
    this.lostFor = 0;
    this.view.follow(this.followed.pose, { x: 0, y: 0 }, null, Infinity);
  }

  private add(unit: Unit): UnitView {
    const color = teamColor(unit.team, this.team);
    const own = unit === this.me;
    const view = new UnitView(this.lib, unit, color, own, !own && unit.kind.player && unit.team === this.team);
    this.units.push(view);
    this.bars.push({ unit, at: view.pose, color, own });
    this.scene.add(view.root);
    return view;
  }

  /** Call after every sim step. */
  step(): void {
    for (const view of this.units) view.step();
    this.projectiles.step(this.world.projectiles, this.team);
  }

  /** @param alpha how far the screen is between the last two sim steps */
  update(events: readonly SimEvent[], look: ScreenPoint, aiming: AimPreview | null, dt: number, alpha: number): void {
    const { world, vfx, me, isOver } = this;
    vfx.begin(dt);
    this.hits.length = 0;
    this.hitStop = 0;
    for (const unit of world.units) if (!this.units.some((v) => v.unit === unit)) this.add(unit);
    for (const e of events) this.onEvent(e);
    this.marks.update(dt, this.isOut);
    this.shown.length = 0;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const view = this.units[i];
      const { unit } = view;
      if (!world.units.includes(unit)) {
        view.hide();
        continue;
      }
      // After the end nobody hides: the camera may go to a winner in a bush.
      const seen = isOver || canSee(this.team, unit, world.units);
      view.update(dt, alpha, seen, world.arena.bigHeads > 0 ? LUCKY.bigHeads.size : 1);
      if (!seen) continue;
      const healed = unit.alive && unit.hp < unit.def.hp && world.arena.areas.some((a) => a.field?.team === unit.team && Math.hypot(a.x - unit.x, a.z - unit.z) <= a.radius);
      vfx.status(unit, view.pose, healed);
      if (unit.alive && unit.kind.player) this.shown.push(this.bars[i]);
    }
    this.projectiles.update(alpha);
    const { arena } = world;
    this.crates.update(arena.crates, dt);
    this.areas.update(arena.areas, this.team);
    this.traps.update(world.traps, this.team, this.isTrapSeen, dt);
    for (const area of arena.areas) if (area.field) vfx.field(area, area.field.team === this.team);
    const falling = this.meteor.update(arena.areas);
    if (falling) vfx.burn(falling);
    for (const c of arena.crates) {
      if (c.lit) vfx.ember(c);
      else if (c.lucky) vfx.lucky(c);
      else if (c.explosive && crateState(c) === 'breaking') vfx.smoulder(c);
    }
    for (const drop of arena.drops) vfx.drop(drop, drop.kind);
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const gift = this.gifts[i];
      const { unit, pose } = gift.view;
      gift.age += dt;
      if (gift.age >= GIFT_TIME || !unit.alive) this.gifts.splice(i, 1);
      else if (canSee(this.team, unit, world.units)) vfx.gift(pose, unit.def.scale, gift.kind, gift.age / GIFT_TIME);
    }
    for (const mate of this.mates) mate.at = this.units.find((v) => v.unit === mate.unit)?.pose ?? mate.unit;

    // A body stays in view for a moment before the camera moves on to a team mate.
    this.atBody = this.followed.unit.alive ? 0 : this.atBody + dt;
    if (this.fallen) this.fallen.age += dt;
    if (isOver) this.showEnd(dt);
    else if (this.watching) this.watchOthers(dt);
    else if (me.alive) this.watch(this.mine);
    else if (this.atBody >= CAMERA.stayAtBody) {
      const mate = this.units.find((v) => v.unit.team === this.team && v.unit.alive && v.unit.kind.player);
      if (mate) this.watch(mate);
    }
    const { unit } = this.followed;
    const isSeen = this.lostFor === 0 || !unit.alive;
    const pose = isSeen ? this.followed.pose : this.lastSeen;
    if (isSeen) Object.assign(this.lastSeen, { x: pose.x, z: pose.z });
    this.arena.update(world.arena, isSeen && unit.bush && unit.alive ? pose : null, dt);

    const aim = me.alive && !world.startsIn ? aiming : null;
    this.indicator.update(pose, aim, world.solids, aim && this.trapPlace(pose, aim));
    // Aiming a circle moves nothing: the camera sees all of its places anyway, see camera.test.ts.
    const still = aim?.shape.kind === 'circle';
    if (!still) {
      this.look.x = look.x;
      this.look.y = look.y;
    }
    const wanted = aim && !still ? { slot: aim.slot, from: { x: pose.x, z: pose.z }, dir: aim.dir, range: aimReach(aim.shape) } : null;
    // As smooth as the frames, not as the steps.
    this.view.open(world.startsIn && world.startsIn + (1 - alpha) * STEP);
    this.view.follow(this.finale?.pose ?? pose, this.look, this.hold.update(wanted, this.skillShot(), pose, dt), dt);
    vfx.draw(this.camera);
  }

  /** Follows other players from now on, for someone who is out, or not any more. It starts from where the camera is. */
  spectate(on: boolean): void {
    this.watching = on;
    this.skip = this.still = false;
    this.lostFor = 0;
  }

  private get isOver(): boolean {
    for (const place of this.world.places.values()) if (place === 1) return true;
    return false;
  }

  /** The end of the match: everyone has to see the last kill, then the winners. */
  private showEnd(dt: number): void {
    const { fallen, world } = this;
    if (!this.overFor && fallen && fallen.age <= LAST_KILL && !this.view.shows(fallen.view.pose)) {
      this.finale = fallen.view;
      this.view.change(CAMERA.changeTime);
    }
    this.overFor += Math.max(dt, 1e-6);
    if (this.atWinner || this.overFor < CAMERA.finale.lastKill) return;
    this.atWinner = true;
    const at = (fallen?.view ?? this.followed).pose;
    const winner = winnerToShow(this.me, (team) => world.places.get(team) === 1, at, fallen ? this.killers.get(fallen.view.unit.id) : undefined, world.all);
    const view = this.units.find((v) => v.unit === winner);
    if (!view || (view === this.followed && !this.finale)) return;
    this.finale = null;
    this.lostFor = 0;
    this.followed = view;
    this.view.change(CAMERA.finale.glide);
  }

  /** The next player, while watching. */
  watchNext(): void {
    this.skip = true;
  }

  /** Stays with a player while they live and can be seen, and a moment longer. From a body it goes to who did it. */
  private watchOthers(dt: number): void {
    if (this.still) return;
    const { units, all } = this.world;
    const { unit } = this.followed;
    if (!unit.alive) {
      this.lostFor = 0;
      if (!this.skip && this.atBody < CAMERA.stayWhenOut) return;
      const next = killerToWatch(this.team, unit, this.killers.get(unit.id), all, units) ?? nearestToWatch(this.team, this.followed.pose, units);
      this.skip = false;
      if (next) this.watch(this.units.find((v) => v.unit === next)!, CAMERA.glideTime);
      return;
    }
    const isThere = isWatchable(this.team, unit, units);
    // Seen again, maybe somewhere else.
    if (isThere && this.lostFor > 0) this.view.change();
    this.lostFor = isThere ? 0 : this.lostFor + Math.max(dt, 1e-6);
    if (!this.skip && this.lostFor < CAMERA.stayAtBush) return;
    this.skip = false;
    const next = nextToWatch(this.team, unit.id, units);
    if (!next) return;
    this.watch(this.units.find((v) => v.unit === next)!);
    this.lostFor = 0;
  }

  /** Who is out sees no traps, so that they cannot tell anyone. */
  private readonly isTrapSeen = (trap: Trap) => !this.isOut(this.team) && seesTrap(this.team, trap, this.world.units);

  private readonly isOut = (team: Team) => this.world.resultFor(team) !== 'playing';

  /** Moves the camera to a unit, quickly if nothing else is said, if it is not there yet. */
  private watch(view: UnitView, time?: number): void {
    if (view === this.followed) return;
    this.followed = view;
    this.atBody = 0;
    this.view.change(time);
  }

  /** Where the trap would really go that is aimed now: beside a rock, not into it. Null if it is none. */
  private trapPlace(from: Vec2, { slot, shape, dir, reach }: AimPreview): Vec2 | null {
    const { def } = this.me;
    if (slot !== 'skill' || shape.kind !== 'circle' || def.skill?.effect.kind !== 'trap') return null;
    const far = shape.castRange * reach;
    return trapSpot({ x: from.x + dir.x * far, z: from.z + dir.z * far }, def.radius, this.world.map, this.world.solids);
  }

  /** World point under the cursor at weapon height, so shots go to what is under it. */
  aimPoint(cursor: ScreenPoint): Vec2 | null {
    return this.view.pointUnder(cursor, weaponHeight(this.me.def.scale));
  }

  private get team(): Team {
    return this.me.team;
  }

  /** What the player's skill shot is doing, if their skill is one. */
  private skillShot(): SkillShot {
    const { me, world } = this;
    const effect = me.def.skill?.effect;
    if (effect?.kind !== 'shot') return 'none';
    if (me.casting) return 'casting';
    return world.projectiles.some((p) => p.owner === me.id && p.shot === effect.shot) ? 'flying' : 'none';
  }

  /** What breaks or lands on the map. The things themselves are drawn from the Arena. */
  private onArenaEvent(e: ArenaEvent): void {
    const { vfx } = this;
    switch (e.type) {
      case 'broke':
        return vfx.crumble(e.at, e.what);
      case 'crateHit':
        this.crates.hit(e.crate);
        return vfx.chips(e.at);
      case 'crateGone':
        return vfx.crumble(e.at, 'box');
      case 'taken':
        return vfx.taken(e.at, e.kind);
      case 'landed': {
        // One that heals just runs out.
        if (e.kind === 'heal') return;
        vfx.blast(e.at, e.radius);
        this.shakeAt(e.at);
      }
    }
  }

  private shakeAt(at: Vec2): void {
    const { x, z } = this.followed.pose;
    if (Math.hypot(at.x - x, at.z - z) <= IMPACT_RANGE) this.view.shake();
  }

  private onTrap({ unit, at, radius }: Extract<SimEvent, { type: 'trapBlast' }>): void {
    const own = this.world.all[unit].team === this.team;
    this.traps.explode(at, radius, own);
    this.vfx.venom(at, radius, own);
    this.shakeAt(at);
  }

  private onEvent(e: SimEvent): void {
    if (isArenaEvent(e)) return this.onArenaEvent(e);
    if (e.type === 'trapBlast') return this.onTrap(e);
    // Who comes back into a match may not have seen that unit yet.
    if (e.type === 'respawnSoon') this.marks.show(e.unit, e.team, e.at, teamColor(e.team, this.team));
    else if (e.type === 'respawn') this.marks.hide(e.unit);
    const view = this.units.find((v) => v.unit.id === e.unit);
    if (!view) return;
    if (e.type === 'death') {
      this.killers.set(e.unit, e.by);
      this.fallen = { view, age: 0 };
    }
    view.onEvent(e);
    const { unit, pose } = view;
    const { scale } = unit.def;
    const own = unit === this.me;
    if (e.type === 'shotHit') {
      this.vfx.impact(pose, weaponHeight(scale), e.heavy);
      const { x, z } = this.followed.pose;
      if (!e.heavy || Math.hypot(pose.x - x, pose.z - z) > IMPACT_RANGE) return;
      this.view.shake();
      this.hitStop = HIT_STOP;
    } else if (e.type === 'hit' && unit.kind.player && canSee(this.team, unit, this.world.units)) {
      this.hits.push({ at: { x: pose.x, z: pose.z }, scale, amount: e.amount, own });
    } else if (e.type === 'got') {
      this.gifts.push({ view, kind: e.kind, age: 0 });
      this.vfx.taken(pose, e.kind);
    } else if (e.type === 'death') {
      this.vfx.death(pose, scale, teamColor(unit.team, this.team));
    } else if ((e.type === 'respawn' || e.type === 'appear') && !unit.unseen && canSee(this.team, unit, this.world.units)) {
      this.vfx.spawn(unit, scale, teamColor(unit.team, this.team));
    }
  }
}

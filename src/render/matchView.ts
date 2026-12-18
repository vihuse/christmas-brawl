import type * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import { aimReach } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { canSee } from '../sim/targeting';
import type { Team, Unit } from '../sim/unit';
import type { SimEvent, WorldView } from '../sim/world';
import { AimHold, type SkillShot } from './aimHold';
import { AimIndicator, type AimPreview } from './aimIndicator';
import { ArenaView } from './arena';
import { TopDownCamera, type ScreenPoint } from './camera';
import { HIT_STOP, IMPACT_RANGE } from './config';
import { ProjectileViews, weaponHeight } from './projectileViews';
import { teamColor } from './teamColors';
import { UnitView } from './unitView';
import { Vfx } from './vfx';

/** A unit as drawn this frame, for the HP bars. */
export interface ShownUnit {
  unit: Unit;
  /** Smoothed position on the ground. */
  at: Vec2;
  color: number;
  own: boolean;
}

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
  private readonly projectiles: ProjectileViews;
  private readonly indicator = new AimIndicator();
  private readonly hold = new AimHold();
  private readonly units: UnitView[] = [];
  private readonly bars: ShownUnit[] = [];
  /** The units on screen that get an HP bar. The same array every frame. */
  readonly shown: ShownUnit[] = [];
  /** Damage numbers to show for this frame's events. The same array every frame. */
  readonly hits: ShownHit[] = [];
  /** Seconds that the picture should stand still from now on, for a heavy hit. */
  hitStop = 0;
  private me!: Unit;
  /** The unit the camera follows: the player's, or a team mate after its death. */
  private followed!: UnitView;
  private mine!: UnitView;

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
    this.projectiles = new ProjectileViews(lib, this.vfx);
    this.view = new TopDownCamera(map.halfWidth, map.halfDepth);
    scene.add(this.arena.group, this.projectiles.group, this.indicator.group, this.vfx.group);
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
    this.units.length = this.bars.length = this.shown.length = 0;
    this.projectiles.clear();
    this.vfx.clear();
    this.hold.clear();
    for (const unit of world.units) this.add(unit);
    // Who comes back into a match may still wait for their respawn.
    this.mine = this.units.find((v) => v.unit === me) ?? this.add(me);
    this.followed = this.mine;
    this.view.follow(this.followed.pose, { x: 0, y: 0 }, null, Infinity);
  }

  private add(unit: Unit): UnitView {
    const color = teamColor(unit.team, this.team);
    const own = unit === this.me;
    const view = new UnitView(this.lib, unit, color, own);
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
    const { world, vfx, me } = this;
    vfx.begin(dt);
    this.hits.length = 0;
    this.hitStop = 0;
    for (const unit of world.units) if (!this.units.some((v) => v.unit === unit)) this.add(unit);
    for (const e of events) this.onEvent(e);
    this.shown.length = 0;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const view = this.units[i];
      const { unit } = view;
      if (!world.units.includes(unit)) {
        view.hide();
        continue;
      }
      const seen = canSee(this.team, unit, world.units);
      view.update(dt, alpha, seen);
      if (!seen) continue;
      vfx.status(unit, view.pose);
      if (unit.alive) this.shown.push(this.bars[i]);
    }
    this.projectiles.update(alpha);

    // A body stays in view for a moment before the camera moves on to a team mate.
    if (me.alive) this.followed = this.mine;
    else if (!world.units.includes(this.followed.unit)) {
      const mate = this.units.find((v) => v.unit.team === this.team && v.unit.alive);
      if (mate) this.followed = mate;
    }
    const { pose, unit } = this.followed;
    this.arena.update(unit.bush && unit.alive ? pose : null, dt);

    const aim = me.alive ? aiming : null;
    this.indicator.update(pose, aim, world.solids);
    const wanted = aim && { slot: aim.slot, from: { x: pose.x, z: pose.z }, dir: aim.dir, range: aimReach(aim.shape) };
    this.view.follow(pose, look, this.hold.update(wanted, this.skillShot(), pose, dt), dt);
    vfx.draw(this.camera);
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

  private onEvent(e: SimEvent): void {
    const view = this.units.find((v) => v.unit.id === e.unit);
    if (!view) return;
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
    } else if (e.type === 'hit' && canSee(this.team, unit, this.world.units)) {
      this.hits.push({ at: { x: pose.x, z: pose.z }, scale, amount: e.amount, own });
    } else if (e.type === 'death') {
      this.vfx.death(pose, scale, teamColor(unit.team, this.team));
    } else if (e.type === 'respawn' && !unit.unseen && canSee(this.team, unit, this.world.units)) {
      this.vfx.spawn(unit, scale);
    }
  }
}

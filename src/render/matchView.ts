import type * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import { aimReach } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { canSee } from '../sim/targeting';
import type { Team, Unit } from '../sim/unit';
import type { SimEvent, World } from '../sim/world';
import { AimHold, type SkillShot } from './aimHold';
import { AimIndicator, type AimPreview } from './aimIndicator';
import { ArenaView } from './arena';
import { TopDownCamera, type ScreenPoint } from './camera';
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

/**
 * Draws a World as one player sees it. Reads its state and events, and never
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
  private me!: Unit;
  /** The unit the camera follows: the player's, or a team mate after its death. */
  private followed!: UnitView;

  /** @param meId the player's unit */
  constructor(
    private readonly lib: AssetLibrary,
    private readonly scene: THREE.Scene,
    private world: World,
    meId: number,
  ) {
    const { map } = world;
    this.arena = new ArenaView(lib, map);
    this.vfx = new Vfx();
    this.projectiles = new ProjectileViews(lib, this.vfx);
    this.view = new TopDownCamera(map.halfWidth, map.halfDepth);
    scene.add(this.arena.group, this.projectiles.group, this.indicator.group, this.vfx.group);
    this.show(world, meId);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  /** Switches to a new match on the same map. */
  show(world: World, meId: number): void {
    this.world = world;
    this.me = world.units.find((u) => u.id === meId)!;
    for (const view of this.units) view.dispose();
    this.units.length = this.bars.length = this.shown.length = 0;
    this.projectiles.clear();
    this.vfx.clear();
    this.hold.clear();
    for (const unit of world.units) {
      const color = teamColor(unit.team, this.team);
      const own = unit === this.me;
      const view = new UnitView(this.lib, unit, color, own);
      this.units.push(view);
      this.bars.push({ unit, at: view.pose, color, own });
      this.scene.add(view.root);
    }
    this.followed = this.units.find((v) => v.unit === this.me)!;
    this.view.follow(this.me, { x: 0, y: 0 }, null, Infinity);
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
    for (const e of events) this.onEvent(e);
    this.shown.length = 0;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const view = this.units[i];
      const { unit } = view;
      if (!world.units.includes(unit)) {
        view.dispose();
        this.units.splice(i, 1);
        this.bars.splice(i, 1);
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
    if (!world.units.includes(this.followed.unit)) {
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
    if (e.type === 'shotHit') {
      this.vfx.impact(view.pose, weaponHeight(view.unit.def.scale), e.heavy);
      if (e.heavy) this.view.shake();
    }
  }
}

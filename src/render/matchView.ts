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
  private readonly units = new Map<number, UnitView>();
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

  /** The units on screen that get an HP bar. */
  get shown(): ShownUnit[] {
    return [...this.units.values()]
      .filter((v) => v.unit.alive && v.root.visible)
      .map(({ unit, pose }) => ({ unit, at: pose, color: teamColor(unit.team, this.team), own: unit === this.me }));
  }

  /** Switches to a new match on the same map. */
  show(world: World, meId: number): void {
    this.world = world;
    this.me = world.units.find((u) => u.id === meId)!;
    for (const view of this.units.values()) view.dispose();
    this.units.clear();
    this.projectiles.clear();
    this.vfx.clear();
    this.hold.clear();
    for (const unit of world.units) {
      const view = new UnitView(this.lib, unit, teamColor(unit.team, this.team), unit === this.me);
      this.units.set(unit.id, view);
      this.scene.add(view.root);
    }
    this.followed = this.units.get(meId)!;
    this.view.follow(this.me, { x: 0, y: 0 }, null, Infinity);
  }

  /** Call after every sim step. */
  step(): void {
    for (const view of this.units.values()) view.step();
    this.projectiles.step(this.world.projectiles, this.team);
  }

  /** @param alpha how far the screen is between the last two sim steps */
  update(events: readonly SimEvent[], look: ScreenPoint, aiming: AimPreview | null, dt: number, alpha: number): void {
    const { world, vfx, me } = this;
    vfx.begin(dt);
    for (const e of events) this.onEvent(e);
    for (const [id, view] of this.units) {
      if (world.units.includes(view.unit)) {
        const seen = canSee(this.team, view.unit, world.units);
        view.update(dt, alpha, seen);
        if (seen) vfx.status(view.unit, view.pose);
      } else {
        view.dispose();
        this.units.delete(id);
      }
    }
    this.projectiles.update(alpha);

    // A body stays in view for a moment before the camera moves on to a team mate.
    if (!world.units.includes(this.followed.unit)) {
      const mate = [...this.units.values()].find((v) => v.unit.team === this.team && v.unit.alive);
      if (mate) this.followed = mate;
    }
    const { pose, unit } = this.followed;
    this.arena.update(unit.bush && unit.alive ? pose : null, dt);

    const aim = me.alive ? aiming : null;
    this.indicator.update(pose, aim, world.solids);
    const wanted = aim && { slot: aim.slot, from: pose, dir: aim.dir, range: aimReach(aim.shape) };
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
    const view = this.units.get(e.unit);
    if (!view) return;
    view.onEvent(e);
    if (e.type === 'shotHit') {
      this.vfx.impact(view.pose, weaponHeight(view.unit.def.scale), e.heavy);
      if (e.heavy) this.view.shake();
    }
  }
}

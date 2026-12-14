import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Vec2 } from '../sim/collision';
import type { SimEvent, World } from '../sim/world';
import { AimIndicator, type AimPreview } from './aimIndicator';
import { ArenaView } from './arena';
import { TopDownCamera, type ScreenPoint } from './camera';
import { ProjectileViews, weaponHeight } from './projectileViews';
import { UnitView } from './unitView';

/** Draws a World. Reads its state and events, and never changes either. */
export class MatchView {
  private readonly arena: ArenaView;
  private readonly view: TopDownCamera;
  private readonly projectiles: ProjectileViews;
  private readonly indicator = new AimIndicator();
  private readonly units = new Map<number, UnitView>();

  constructor(
    private readonly lib: AssetLibrary,
    private readonly scene: THREE.Scene,
    private world: World,
  ) {
    const { map } = world;
    this.arena = new ArenaView(lib, map);
    this.projectiles = new ProjectileViews(lib);
    this.view = new TopDownCamera(map.playerSpawn, map.halfWidth, map.halfDepth);
    scene.add(this.arena.group, this.projectiles.group, this.indicator.group);
    this.show(world);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.view.camera;
  }

  /** Switches to a new match on the same map. */
  show(world: World): void {
    this.world = world;
    for (const view of this.units.values()) view.dispose();
    this.units.clear();
    this.projectiles.update([]);
    for (const unit of world.units) {
      const view = new UnitView(this.lib, unit);
      this.units.set(unit.id, view);
      this.scene.add(view.root);
    }
  }

  update(events: readonly SimEvent[], look: ScreenPoint, aiming: AimPreview | null, dt: number): void {
    const { world } = this;
    for (const e of events) this.units.get(e.unit)?.onEvent(e);
    for (const [id, view] of this.units) {
      if (world.units.includes(view.unit)) {
        view.update(dt);
      } else {
        view.dispose();
        this.units.delete(id);
      }
    }
    this.projectiles.update(world.projectiles);
    this.arena.update(world.player.bush, dt);
    this.indicator.update(world.player, world.player.alive ? aiming : null, world.solids);
    this.view.follow(world.player, look, dt);
  }

  /** World point under the cursor at weapon height, so shots go to what is under it. */
  aimPoint(cursor: ScreenPoint): Vec2 | null {
    return this.view.pointUnder(cursor, weaponHeight(this.world.player.def.scale));
  }
}

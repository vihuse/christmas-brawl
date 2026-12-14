import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Projectile } from '../sim/projectiles';
import type { Team } from '../sim/unit';

const BOLT_SCALE = 1.9;
const COLORS: Record<Team, number> = { player: 0x1c62f2, enemy: 0xff4a2e };

/** Height of the crossbow in the shooting pose, for a unit of the given scale. */
export const weaponHeight = (scale: number) => 0.98 * scale;

/** One mesh per flying bolt. Meshes are reused, never thrown away. */
export class ProjectileViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, { mesh: THREE.Object3D; team: Team }>();
  private readonly pools: Record<Team, THREE.Object3D[]> = { player: [], enemy: [] };
  private readonly materials: Record<Team, THREE.Material> = {
    player: new THREE.MeshBasicMaterial({ color: COLORS.player }),
    enemy: new THREE.MeshBasicMaterial({ color: COLORS.enemy }),
  };

  constructor(private readonly lib: AssetLibrary) {
    // One of each from the start, so their shaders compile while loading.
    for (const team of ['player', 'enemy'] as const) {
      const mesh = this.create(team);
      mesh.visible = false;
      this.pools[team].push(mesh);
    }
  }

  update(projectiles: readonly Projectile[]): void {
    const live = new Set(projectiles.map((p) => p.id));
    for (const [id, { mesh, team }] of this.active) {
      if (live.has(id)) continue;
      mesh.visible = false;
      this.pools[team].push(mesh);
      this.active.delete(id);
    }
    for (const p of projectiles) {
      let view = this.active.get(p.id);
      if (!view) {
        view = { mesh: this.pools[p.team].pop() ?? this.create(p.team), team: p.team };
        view.mesh.visible = true;
        view.mesh.rotation.y = Math.atan2(p.dir.x, p.dir.z);
        this.active.set(p.id, view);
      }
      view.mesh.position.set(p.x, weaponHeight(p.scale), p.z);
    }
  }

  private create(team: Team): THREE.Object3D {
    const mesh = this.lib.weapons.get(team === 'player' ? 'crossbowBolt' : 'skeletonArrow')!.clone();
    mesh.scale.setScalar(BOLT_SCALE);
    mesh.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      (o as THREE.Mesh).material = this.materials[team];
      o.castShadow = true;
    });
    this.group.add(mesh);
    return mesh;
  }
}

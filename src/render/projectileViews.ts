import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Projectile } from '../sim/projectiles';
import type { Team } from '../sim/unit';
import type { Vfx } from './vfx';

const BOLT_SCALE = 1.9;
const HEAVY_SCALE = 3.6;
/** A heavy shot leaves one puff per this distance, so the trail does not depend on the frame rate. */
const TRAIL_STEP = 0.3;

type Look = Team | 'heavy';
const COLORS: Record<Look, number> = { player: 0x1c62f2, enemy: 0xff4a2e, heavy: 0xf4fbff };
const LOOKS = Object.keys(COLORS) as Look[];

/** Height of the crossbow in the shooting pose, for a unit of the given scale. */
export const weaponHeight = (scale: number) => 0.98 * scale;

interface View {
  mesh: THREE.Object3D;
  look: Look;
  /** The projectile's `left` at the last trail puff. */
  trailedAt: number;
}

/** One mesh per flying shot. Meshes are reused, never thrown away. */
export class ProjectileViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, View>();
  private readonly pools: Record<Look, THREE.Object3D[]> = { player: [], enemy: [], heavy: [] };
  private readonly materials: Record<Look, THREE.Material> = {
    player: new THREE.MeshBasicMaterial({ color: COLORS.player }),
    enemy: new THREE.MeshBasicMaterial({ color: COLORS.enemy }),
    heavy: new THREE.MeshBasicMaterial({ color: COLORS.heavy }),
  };

  constructor(private readonly lib: AssetLibrary, private readonly vfx: Vfx) {
    // One of each from the start, so their shaders compile while loading.
    for (const look of LOOKS) {
      const mesh = this.create(look);
      mesh.visible = false;
      this.pools[look].push(mesh);
    }
  }

  update(projectiles: readonly Projectile[]): void {
    const live = new Set(projectiles.map((p) => p.id));
    for (const [id, { mesh, look }] of this.active) {
      if (live.has(id)) continue;
      mesh.visible = false;
      this.pools[look].push(mesh);
      this.active.delete(id);
    }
    for (const p of projectiles) {
      const view = this.active.get(p.id) ?? this.start(p);
      const y = weaponHeight(p.scale);
      view.mesh.position.set(p.x, y, p.z);
      if (!p.shot.heavy) continue;
      this.vfx.heavyGlow(p.x, y, p.z);
      for (; view.trailedAt - p.left >= TRAIL_STEP; view.trailedAt -= TRAIL_STEP) {
        const behind = view.trailedAt - p.left;
        this.vfx.trail(p.x - p.dir.x * behind, y, p.z - p.dir.z * behind);
      }
    }
  }

  private start(p: Projectile): View {
    const look: Look = p.shot.heavy ? 'heavy' : p.team;
    const view: View = { mesh: this.pools[look].pop() ?? this.create(look), look, trailedAt: p.left };
    view.mesh.visible = true;
    view.mesh.rotation.y = Math.atan2(p.dir.x, p.dir.z);
    this.active.set(p.id, view);
    return view;
  }

  private create(look: Look): THREE.Object3D {
    const mesh = this.lib.weapons.get(look === 'enemy' ? 'skeletonArrow' : 'crossbowBolt')!.clone();
    mesh.scale.setScalar(look === 'heavy' ? HEAVY_SCALE : BOLT_SCALE);
    mesh.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      (o as THREE.Mesh).material = this.materials[look];
      o.castShadow = true;
    });
    this.group.add(mesh);
    return mesh;
  }
}

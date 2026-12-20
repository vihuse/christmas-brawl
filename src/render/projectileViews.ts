import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Vec2 } from '../sim/collision';
import type { Projectile } from '../sim/projectiles';
import type { Team } from '../sim/unit';
import { STEP } from '../sim/world';
import { SmoothPose } from './pose';
import type { Side, Vfx } from './vfx';

const BOLT_SCALE = 1.9;
const HEAVY_SCALE = 3.6;
/** A heavy shot leaves one puff per this distance, so the trail does not depend on the frame rate. */
const TRAIL_STEP = 0.3;

type Look = Side | 'heavy' | 'friendLight' | 'enemyLight';
const COLORS: Record<Look, number> = { friend: 0x1c62f2, enemy: 0xff4a2e, heavy: 0xf4fbff, friendLight: 0xe9f4ff, enemyLight: 0xffeee6 };
const LOOKS = Object.keys(COLORS) as Look[];

/** Height of the crossbow in the shooting pose, for a unit of the given scale. */
export const weaponHeight = (scale: number) => 0.98 * scale;

/** Turn around y that points a bolt, modelled along +z, where it flies. */
export const flightAngle = (dir: Vec2) => Math.atan2(dir.x, dir.z);

/** A ball of light, a bit longer than wide. */
const BALL = new THREE.SphereGeometry(0.24, 12, 8).scale(1, 1, 1.5);

interface View {
  projectile: Projectile;
  smooth: SmoothPose;
  mesh: THREE.Object3D;
  look: Look;
  side: Side;
  /** Where the last trail puff was. */
  trailed: Vec2;
}

/** One mesh per flying shot. Meshes are reused, never thrown away. */
export class ProjectileViews {
  readonly group = new THREE.Group();
  private readonly active = new Map<number, View>();
  private readonly pools: Record<Look, THREE.Object3D[]> = { friend: [], enemy: [], heavy: [], friendLight: [], enemyLight: [] };
  private readonly materials: Record<Look, THREE.Material> = {
    friend: new THREE.MeshBasicMaterial({ color: COLORS.friend }),
    enemy: new THREE.MeshBasicMaterial({ color: COLORS.enemy }),
    heavy: new THREE.MeshBasicMaterial({ color: COLORS.heavy }),
    friendLight: new THREE.MeshBasicMaterial({ color: COLORS.friendLight }),
    enemyLight: new THREE.MeshBasicMaterial({ color: COLORS.enemyLight }),
  };

  constructor(private readonly lib: AssetLibrary, private readonly vfx: Vfx) {
    // One of each from the start, so their shaders compile while loading.
    for (const look of LOOKS) {
      const mesh = this.create(look);
      mesh.visible = false;
      this.pools[look].push(mesh);
    }
  }

  /** Call after every sim step. */
  step(projectiles: readonly Projectile[], mine: Team): void {
    if (!projectiles.length && !this.active.size) return;
    for (const [id, { mesh, look }] of this.active) {
      if (projectiles.some((p) => p.id === id)) continue;
      mesh.visible = false;
      this.pools[look].push(mesh);
      this.active.delete(id);
    }
    for (const p of projectiles) {
      const view = this.active.get(p.id) ?? this.start(p, mine);
      view.smooth.step({ x: p.x, z: p.z, facing: 0 });
    }
  }

  update(alpha: number): void {
    if (!this.active.size) return;
    for (const { projectile, side, mesh, smooth, trailed } of this.active.values()) {
      const { x, z } = smooth.at(alpha);
      const y = weaponHeight(projectile.scale);
      mesh.position.set(x, y, z);
      if (projectile.shot.light) this.vfx.halo(x, y, z, side);
      if (!projectile.shot.heavy) continue;
      this.vfx.heavyGlow(x, y, z, side);
      const { dir } = projectile;
      while (Math.hypot(x - trailed.x, z - trailed.z) >= TRAIL_STEP) {
        trailed.x += dir.x * TRAIL_STEP;
        trailed.z += dir.z * TRAIL_STEP;
        this.vfx.trail(trailed.x, y, trailed.z, side);
      }
    }
  }

  clear(): void {
    this.step([], 0);
  }

  private start(p: Projectile, mine: Team): View {
    const side: Side = p.team === mine ? 'friend' : 'enemy';
    const look: Look = p.shot.heavy ? 'heavy' : p.shot.light ? `${side}Light` : side;
    // The sim has already moved it for one step; begin where it left the weapon.
    const back = p.shot.speed * STEP;
    const from = { x: p.x - p.dir.x * back, z: p.z - p.dir.z * back };
    const mesh = this.pools[look].pop() ?? this.create(look);
    const view: View = { projectile: p, smooth: new SmoothPose({ ...from, facing: 0 }), mesh, look, side, trailed: from };
    mesh.visible = true;
    mesh.rotation.y = flightAngle(p.dir);
    this.active.set(p.id, view);
    return view;
  }

  private create(look: Look): THREE.Object3D {
    if (look === 'friendLight' || look === 'enemyLight') {
      const ball = new THREE.Mesh(BALL, this.materials[look]);
      this.group.add(ball);
      return ball;
    }
    const mesh = this.lib.weapons.get('crossbowBolt')!.clone();
    mesh.scale.setScalar(look === 'heavy' ? HEAVY_SCALE : BOLT_SCALE);
    mesh.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      (o as THREE.Mesh).material = this.materials[look];
    });
    this.group.add(mesh);
    return mesh;
  }
}

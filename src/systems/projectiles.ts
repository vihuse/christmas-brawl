import * as THREE from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { ProjectileAttack } from '../data/types';
import type { Team, Unit } from '../entities/unit';
import { segmentHitsBox, segmentHitsCircle, type Box, type Vec2 } from './collision';

const BOLT_SCALE = 1.7;
const COLORS: Record<Team, number> = { player: 0xffe38a, enemy: 0xff6a4d };
/** Shots appear at the weapon tip, this far in front of the shooter. */
const MUZZLE = 1;

interface Projectile {
  mesh: THREE.Object3D;
  team: Team;
  attack: ProjectileAttack;
  pos: Vec2;
  dir: Vec2;
  left: number;
}

/** Height of the crossbow in the shooting pose. */
export function shotHeight(u: Unit): number {
  return 0.98 * u.def.scale;
}

/** Flies, collides and recycles all bolts. Meshes are pooled per team. */
export class Projectiles {
  readonly group = new THREE.Group();
  private readonly pools: Record<Team, THREE.Object3D[]> = { player: [], enemy: [] };
  private readonly materials: Record<Team, THREE.Material> = {
    player: new THREE.MeshBasicMaterial({ color: COLORS.player }),
    enemy: new THREE.MeshBasicMaterial({ color: COLORS.enemy }),
  };
  private live: Projectile[] = [];

  constructor(
    private readonly lib: AssetLibrary,
    private readonly onHit: (target: Unit, damage: number) => void,
  ) {}

  fire(from: Unit, attack: ProjectileAttack, walls: readonly Box[], units: readonly Unit[]): void {
    const mesh = this.pools[from.team].pop() ?? this.createMesh(from.team);
    mesh.position.y = shotHeight(from);
    mesh.rotation.y = Math.atan2(from.aim.x, from.aim.z);
    mesh.visible = true;
    const p: Projectile = {
      mesh,
      team: from.team,
      attack,
      pos: { x: from.position.x, z: from.position.z },
      dir: from.aim,
      left: attack.range,
    };
    // Sweep from the shooter's centre to the weapon tip first, so a shot cannot
    // start inside or behind a rock the shooter is hugging.
    if (this.advance(p, MUZZLE, walls, units)) this.live.push(p);
    else this.recycle(p);
  }

  update(dt: number, walls: readonly Box[], units: readonly Unit[]): void {
    this.live = this.live.filter((p) => {
      const flying = this.advance(p, p.attack.speed * dt, walls, units);
      if (!flying) this.recycle(p);
      return flying;
    });
  }

  clear(): void {
    this.live.forEach((p) => this.recycle(p));
    this.live = [];
  }

  /** Moves one projectile. Returns false once it hit something or ran out of range. */
  private advance(p: Projectile, distance: number, walls: readonly Box[], units: readonly Unit[]): boolean {
    const step = Math.min(distance, p.left);
    const to = { x: p.pos.x + p.dir.x * step, z: p.pos.z + p.dir.z * step };
    let first = Infinity;
    let target: Unit | undefined;
    for (const w of walls) first = Math.min(first, segmentHitsBox(p.pos, to, w, p.attack.radius) ?? Infinity);
    for (const u of units) {
      if (!u.alive || u.team === p.team) continue;
      const t = segmentHitsCircle(p.pos, to, u.body, p.attack.radius);
      if (t !== null && t < first) {
        first = t;
        target = u;
      }
    }
    if (target) this.onHit(target, p.attack.damage);
    if (first <= 1) return false;
    p.pos = to;
    p.left -= step;
    p.mesh.position.x = to.x;
    p.mesh.position.z = to.z;
    return p.left > 1e-6;
  }

  private recycle(p: Projectile): void {
    p.mesh.visible = false;
    this.pools[p.team].push(p.mesh);
  }

  private createMesh(team: Team): THREE.Object3D {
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

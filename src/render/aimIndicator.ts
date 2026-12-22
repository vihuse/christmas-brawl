import * as THREE from 'three';
import type { AimShape } from '../data/types';
import { segmentHitsBox, type Box, type Vec2 } from '../sim/collision';
import { SHOT_CORE } from '../sim/projectiles';

/** What the player is about to do, shown on the ground until released. */
export interface AimPreview {
  slot: 'attack' | 'skill';
  shape: AimShape;
  dir: Vec2;
  /** 0 to 1 of the cast range. Only 'circle' uses it. */
  reach: number;
}

/** Just above the floor, so the two never flicker. */
const HEIGHT = 0.06;

/** Draws the aim shapes: line, cone, circle and self. All point along +z. */
export class AimIndicator {
  readonly group = new THREE.Group();
  private readonly fill = new THREE.MeshBasicMaterial({
    color: 0x3b82ff,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly main = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), this.fill);
  /** How far a 'circle' can be cast. */
  private readonly rangeRing = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), this.fill);
  private shape?: AimShape;

  constructor() {
    this.group.add(this.main, this.rangeRing);
    this.group.position.y = HEIGHT;
    this.group.visible = false;
  }

  /** @param at where a 'circle' really goes, if not where it is aimed */
  update(from: Vec2, aim: AimPreview | null, solids: readonly Box[], at: Vec2 | null = null): void {
    this.group.visible = aim !== null;
    if (!aim) return;
    if (aim.shape !== this.shape) this.build(aim.shape);
    this.group.position.x = from.x;
    this.group.position.z = from.z;
    this.group.rotation.y = Math.atan2(aim.dir.x, aim.dir.z);
    if (aim.shape.kind === 'line') {
      this.main.scale.z = aim.shape.length * openShare(from, aim.dir, aim.shape.length, solids);
    } else if (aim.shape.kind === 'circle') {
      const far = aim.reach * aim.shape.castRange;
      // It is round, so nothing needs to turn.
      this.group.rotation.y = 0;
      this.main.position.x = at ? at.x - from.x : aim.dir.x * far;
      this.main.position.z = at ? at.z - from.z : aim.dir.z * far;
    }
  }

  private build(shape: AimShape): void {
    this.shape = shape;
    this.main.geometry.dispose();
    this.main.position.set(0, 0, 0);
    this.main.scale.set(1, 1, 1);
    this.rangeRing.visible = shape.kind === 'circle';
    switch (shape.kind) {
      case 'line':
        // Unit length from the player forwards; update() stretches it.
        this.main.geometry = new THREE.PlaneGeometry(shape.width, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
        break;
      case 'cone': {
        const arc = THREE.MathUtils.degToRad(shape.arc);
        this.main.geometry = new THREE.CircleGeometry(shape.range, 32, Math.PI / 2 - arc / 2, arc).rotateX(Math.PI / 2);
        break;
      }
      case 'circle':
        this.main.geometry = new THREE.CircleGeometry(shape.radius, 40).rotateX(Math.PI / 2);
        this.rangeRing.geometry.dispose();
        this.rangeRing.geometry = new THREE.RingGeometry(shape.castRange - 0.12, shape.castRange, 64).rotateX(Math.PI / 2);
        break;
      case 'self':
        this.main.geometry = new THREE.CircleGeometry(shape.radius, 40).rotateX(Math.PI / 2);
        break;
    }
  }
}

/** Share of the line before the first rock or wall, so it shows where a shot stops. */
function openShare(from: Vec2, dir: Vec2, length: number, solids: readonly Box[]): number {
  const to = { x: from.x + dir.x * length, z: from.z + dir.z * length };
  return Math.min(1, ...solids.map((s) => segmentHitsBox(from, to, s, SHOT_CORE) ?? 1));
}

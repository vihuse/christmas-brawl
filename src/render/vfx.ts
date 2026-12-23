import * as THREE from 'three';
import type { DropKind } from '../data/arena';
import type { StatusKind } from '../data/types';
import type { Area } from '../sim/arena';
import type { Vec2 } from '../sim/collision';
import type { Unit } from '../sim/unit';
import { ParticlePool } from './particles';
import { DROP_ICONS, EDGE as EDGE_COLOR } from './dropIcons';
import { plusGeometry, starGeometry } from './shapes';

/** The pictures that can stand over a unit. */

const color = (hex: number) => new THREE.Color(hex);
/** Glow of a heavy shot: yours or an enemy's. */
const GLOW = { friend: color(0x1e9bff), enemy: color(0xff3a1c) };
export type Side = keyof typeof GLOW;
const CORE = color(0xffffff);
const SPARK = color(0x2fa8ff);
/** Around a ball of light. */
const HALO = { friend: color(0x3d8bff), enemy: color(0xff5a3c) };
/** What rises from a circle that hurts. */
const HARM = color(0xe0122c);
const DUST = color(0xf3ecff);
const ROCK = color(0x9a9da8);
const LEAF = color(0x58b22c);
const PLANK = color(0xb5793c);
const FIRE = color(0xff6a1a);
/** Around a skeleton that nothing can hurt yet, in the colour of the bubble after a spawn. */
const FRESH = color(0xffb400);
const EMBER = color(0xff1e08);
const SMOKE = color(0x3d3640);
const POWER = color(DROP_ICONS.damage.color);
const FURY = color(0xff2210);
/** Size of the red light around a frenzied unit: normal, and at its second level. */
const FURY_SIZE = { normal: 3, low: 5.2 };
const EDGE = color(EDGE_COLOR);
const STAR = color(0xffc21a);
const STAR_EDGE = color(0x6b3200);
/** The explosion of a trap: of the own team, and of an enemy. */
const BLAST_OWN = { light: color(0x2f7dff), dark: color(0x1746b8) };
const BLAST_ENEMY = { light: color(0xff2b2b), dark: color(0xa80f1c) };
const MIRE = color(0x2f8fe8);
/** Size of a puff, for those that have to be seen in a fight. */
const PUFF_SIZE: Partial<Record<StatusKind, number>> = { poison: 1.5, slow: 1.2 };

/** The lucky box, and who breaks rocks because of it. */
const LUCK = color(0xff5fb0);
/** Colour of the small puffs a status gives off. Stun and shield have their own effects. */
const PUFFS: Partial<Record<StatusKind, THREE.Color>> = {
  root: color(0x6b4a24),
  sleep: color(0x8a5cff),
  poison: color(0x3f9b1f),
  frenzy: color(0xff3b1f),
  haste: color(0xff9d1f),
  strength: POWER,
  reload: color(DROP_ICONS.ammo.color),
  slow: color(0x3fb4e6),
  breaker: LUCK,
  heal: color(0x2fd05f),
};
const PUFF_EVERY = 0.15;
const HEAL = color(DROP_ICONS.heal.color);
/** Time between two plus signs over a unit that heals outside combat. */
const PLUS_EVERY = 0.25;

/** A soft white disc. The Kenney glow has grey rings in it, which look dirty on the light sand. */
function softDisc(): THREE.Texture {
  const size = 64;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5;
    const y = (Math.floor(i / size) + 0.5) / size - 0.5;
    const edge = Math.max(0, 1 - Math.hypot(x, y) * 2);
    data[i * 4 + 3] = 255 * edge * edge * (3 - 2 * edge);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** All particle effects. Pooled: nothing is created during play. */
export class Vfx {
  readonly group = new THREE.Group();
  private readonly glow: ParticlePool;
  private readonly stars: ParticlePool;
  private readonly pluses: ParticlePool;
  /** The picture of each drop. */
  private readonly icons: Record<DropKind, { pool: ParticlePool; color: THREE.Color }>;
  private readonly pools: ParticlePool[];
  private time = 0;
  private puffTimer = 0;
  private puffNow = false;
  private plusTimer = 0;
  private plusNow = false;

  constructor() {
    const flat = { transparent: true, depthWrite: false };
    this.glow = new ParticlePool(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ ...flat, map: softDisc() }),
      384,
    );
    this.stars = new ParticlePool(starGeometry(), new THREE.MeshBasicMaterial({ ...flat, depthTest: false }), 96);
    this.pluses = new ParticlePool(plusGeometry(), new THREE.MeshBasicMaterial({ ...flat, depthTest: false }), 64);
    const signs = (shape: THREE.BufferGeometry) => new ParticlePool(shape, new THREE.MeshBasicMaterial({ ...flat, depthTest: false }), 32);
    const icon = (kind: DropKind, pool?: ParticlePool) => {
      const { shape, color: hex } = DROP_ICONS[kind];
      return { pool: pool ?? signs(shape()), color: color(hex) };
    };
    // The plus and the star have other uses too.
    this.icons = { heal: icon('heal', this.pluses), speed: icon('speed'), damage: icon('damage'), ammo: icon('ammo'), special: icon('special', this.stars) };
    this.pools = [...new Set([this.glow, this.stars, this.pluses, ...Object.values(this.icons).map((i) => i.pool)])];
    this.group.add(...this.pools.map((p) => p.mesh));
  }

  /** Call first in a frame, then add effects, then draw(). */
  begin(dt: number): void {
    this.time += dt;
    this.puffTimer += dt;
    this.puffNow = this.puffTimer >= PUFF_EVERY;
    if (this.puffNow) this.puffTimer = 0;
    this.plusTimer += dt;
    this.plusNow = this.plusTimer >= PLUS_EVERY;
    if (this.plusNow) this.plusTimer = 0;
    for (const pool of this.pools) pool.age(dt);
  }

  draw(camera: THREE.Camera): void {
    for (const pool of this.pools) pool.draw(camera.quaternion);
  }

  clear(): void {
    for (const pool of this.pools) pool.clear();
  }

  /** One puff of a heavy shot's trail. */
  trail(x: number, y: number, z: number, side: Side): void {
    const wobble = () => (Math.random() - 0.5) * 0.25;
    this.glow.add({ x: x + wobble(), y: y + wobble(), z: z + wobble(), size: 2, color: GLOW[side], life: 0.45 });
  }

  /** The light around a heavy shot itself. */
  heavyGlow(x: number, y: number, z: number, side: Side): void {
    const pulse = 1 + Math.sin(this.time * 30) * 0.08;
    this.glow.add({ x, y, z, size: 3.4 * pulse, color: GLOW[side] });
    this.glow.add({ x, y, z, size: 1.7 * pulse, color: CORE });
  }

  /** The light around a ball of light. */
  halo(x: number, y: number, z: number, side: Side): void {
    this.glow.add({ x, y, z, size: 1.7 + 0.15 * Math.sin(this.time * 35), color: HALO[side] });
  }

  /** What rises from a circle that heals: pluses for a friend, red smoke for an enemy. A little each frame. */
  field({ x, z, radius }: Area, friend: boolean): void {
    if (!this.puffNow) return;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius * 0.9;
    const at = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
    if (friend) this.pluses.add({ ...at, y: 0.3, vy: 1.5, size: 0.6, color: HEAL, life: 0.9 });
    else this.glow.add({ ...at, y: 0.4, vy: 1.8, size: 1.3, color: HARM, life: 0.7 });
  }

  impact(at: Vec2, y: number, heavy: boolean): void {
    const count = heavy ? 16 : 5;
    const speed = heavy ? 7 : 3.5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const s = speed * (0.6 + Math.random() * 0.6);
      this.glow.add({
        x: at.x,
        y,
        z: at.z,
        vx: Math.cos(a) * s,
        vy: Math.random() * s * 0.5,
        vz: Math.sin(a) * s,
        size: heavy ? 1.2 : 0.7,
        color: SPARK,
        life: heavy ? 0.4 : 0.25,
      });
    }
    if (heavy) this.glow.add({ x: at.x, y, z: at.z, size: 5, color: CORE, life: 0.18 });
  }

  /** Something to pick up, for one frame. */
  drop(at: Vec2, kind: DropKind): void {
    const { pool, color } = this.icons[kind];
    const y = 0.95 + 0.14 * Math.sin(this.time * 4 + at.x);
    this.glow.add({ x: at.x, y: 0.35, z: at.z, size: 2.6 + 0.3 * Math.sin(this.time * 4), color });
    // A bigger dark one behind makes an edge that reads on the sand.
    pool.add({ x: at.x, y, z: at.z, size: 1.42, color: EDGE });
    pool.add({ x: at.x, y, z: at.z, size: 1.1, color });
  }

  /** Someone took it. */
  taken(at: Vec2, kind: DropKind): void {
    const { pool, color } = this.icons[kind];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pool.add({ x: at.x + Math.cos(a) * 0.6, y: 0.8, z: at.z + Math.sin(a) * 0.6, vx: Math.cos(a), vy: 2.4, vz: Math.sin(a), size: 0.7, color, life: 0.6 });
    }
    this.glow.add({ x: at.x, y: 0.8, z: at.z, size: 4, color, life: 0.25 });
  }

  /** What a unit just got, big over it, for one frame. It follows the unit. @param age from 0 to 1 */
  gift(at: Vec2, scale: number, kind: DropKind, age: number): void {
    const { pool, color } = this.icons[kind];
    // Pops in too big, settles, and shrinks away at the end.
    const size = scale * 1.1 * (1 + 0.6 * Math.max(0, 1 - age * 6)) * Math.min(1, (1 - age) * 5);
    const y = (1.3 + 0.7 * Math.min(1, age * 2)) * scale;
    this.glow.add({ x: at.x, y: 0.4, z: at.z, size: 4.5 * scale * (1 - age * 0.5), color });
    pool.add({ x: at.x, y, z: at.z, size: size * 1.3, color: EDGE });
    pool.add({ x: at.x, y, z: at.z, size, color });
  }

  /** The tail of something that falls, a little each frame. */
  burn({ x, y, z }: { x: number; y: number; z: number }): void {
    this.glow.add({ x, y: y + 0.5, z, vy: 3, size: 3, color: Math.random() < 0.5 ? FIRE : STAR, life: 0.3 });
  }

  /** A box about to explode, for one frame. */
  ember(at: Vec2): void {
    this.glow.add({ x: at.x, y: 1.2, z: at.z, size: 3.4 + Math.sin(this.time * 45), color: FIRE });
  }

  /** The light around a lucky box, for one frame. */
  lucky(at: Vec2): void {
    this.glow.add({ x: at.x, y: 0.6, z: at.z, size: 4.2 + 0.5 * Math.sin(this.time * 4), color: LUCK });
  }

  /** A barrel that the next hit sets off: a red glow and smoke, a little each frame. */
  smoulder(at: Vec2): void {
    this.glow.add({ x: at.x, y: 0.7, z: at.z, size: 3 + 0.5 * Math.sin(this.time * 9), color: EMBER });
    if (!this.puffNow) return;
    const side = () => (Math.random() - 0.5) * 0.5;
    this.glow.add({ x: at.x + side(), y: 1.6, z: at.z + side(), vx: 0.5, vy: 2.2, size: 1.9, color: SMOKE, life: 1 });
  }

  /** A hit on a box. */
  chips(at: Vec2): void {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.add({ x: at.x, y: 0.8, z: at.z, vx: Math.cos(a) * 4, vy: 2 + Math.random() * 2, vz: Math.sin(a) * 4, size: 0.7, color: PLANK, life: 0.35 });
    }
  }

  /** Something went off in a circle on the floor. */
  blast(at: Vec2, radius: number): void {
    for (let i = 0; i < 30; i++) {
      const dust = i % 3 === 0;
      const a = (i / 30) * Math.PI * 2 + Math.random() * 0.3;
      const s = (radius / 0.4) * (0.35 + Math.random() * 0.65);
      this.glow.add({
        x: at.x,
        y: 0.4,
        z: at.z,
        vx: Math.cos(a) * s,
        vy: 1 + Math.random() * 4,
        vz: Math.sin(a) * s,
        size: dust ? 2.4 : 1.6,
        color: dust ? DUST : i % 2 ? FIRE : STAR,
        life: 0.4 + Math.random() * 0.2,
      });
    }
    this.glow.add({ x: at.x, y: 0.6, z: at.z, size: radius * 3, color: FIRE, life: 0.3 });
    this.glow.add({ x: at.x, y: 0.8, z: at.z, size: radius * 2.2, color: CORE, life: 0.2 });
  }

  /** A trap goes off: clouds in blue or red that fly to the edge of its circle and stop there. The circle itself is in TrapViews. */
  venom(at: Vec2, radius: number, own: boolean): void {
    const { light, dark } = own ? BLAST_OWN : BLAST_ENEMY;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 + Math.random() * 0.2;
      const life = 0.35 + Math.random() * 0.2;
      // The outer half gets as far as the edge, no further.
      const s = ((i % 2 ? 0.95 : 0.3 + Math.random() * 0.5) * radius) / life;
      this.glow.add({ x: at.x, y: 0.4, z: at.z, vx: Math.cos(a) * s, vy: i % 2 ? 0.6 : 2 + Math.random() * 3, vz: Math.sin(a) * s, size: i % 2 ? 1.6 : 2.2, color: i % 3 ? light : dark, life });
    }
    this.glow.add({ x: at.x, y: 0.7, z: at.z, size: radius * 2.4, color: light, life: 0.3 });
    this.glow.add({ x: at.x, y: 0.9, z: at.z, size: radius * 1.2, color: CORE, life: 0.15 });
  }

  /** A rock, a bush or a box goes to pieces. */
  crumble(at: Vec2, what: 'rock' | 'bush' | 'box'): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.5;
      const s = 2 + Math.random() * 3;
      const piece = i % 3 > 0;
      this.glow.add({
        x: at.x + Math.cos(a) * 0.5,
        y: 0.4 + Math.random() * 0.8,
        z: at.z + Math.sin(a) * 0.5,
        vx: Math.cos(a) * s,
        vy: 1 + Math.random() * 3,
        vz: Math.sin(a) * s,
        size: piece ? 1.1 : 2.2,
        color: what === 'bush' ? LEAF : what === 'box' ? PLANK : piece ? ROCK : DUST,
        life: 0.4 + Math.random() * 0.3,
      });
    }
  }

  /** A cloud of dust with sparks in the team's colour. */
  death(at: Vec2, scale: number, team: number): void {
    const spark = new THREE.Color(team);
    for (let i = 0; i < 22; i++) {
      const dust = i < 12;
      const a = (i / (dust ? 12 : 10)) * Math.PI * 2 + Math.random() * 0.4;
      const s = (dust ? 2.2 : 5) * (0.7 + Math.random() * 0.6) * scale;
      this.glow.add({
        x: at.x + Math.cos(a) * 0.3,
        y: 0.5 + Math.random() * scale,
        z: at.z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * s,
        vy: 0.8 + Math.random() * (dust ? 1 : 3),
        vz: Math.sin(a) * s,
        size: (dust ? 2.6 : 0.8) * scale,
        color: dust ? DUST : spark,
        life: dust ? 0.7 : 0.5,
      });
    }
    this.glow.add({ x: at.x, y: scale, z: at.z, size: 4 * scale, color: CORE, life: 0.16 });
  }

  /** The light over that circle, for one frame. @param full from 0 to 1 as the moment comes nearer */
  beacon(at: Vec2, full: number, team: THREE.Color): void {
    const size = (1.2 + 1.6 * full) * (1 + 0.12 * Math.sin(this.time * 14));
    this.glow.add({ x: at.x, y: 0.5, z: at.z, size: size * 1.3, color: team });
    this.glow.add({ x: at.x, y: 1.3, z: at.z, size, color: team });
    this.glow.add({ x: at.x, y: 0.5, z: at.z, size: size * 0.6, color: CORE });
  }

  /** One spark from the edge of the circle where someone will come back. */
  rise(at: Vec2, radius: number, team: THREE.Color): void {
    const a = Math.random() * Math.PI * 2;
    const spot = { x: at.x + Math.cos(a) * radius, z: at.z + Math.sin(a) * radius };
    this.glow.add({ ...spot, y: 0.2, vy: 2.6, size: 1, color: team, life: 0.7 });
  }

  /** Someone is back: a pillar of light in the colour of the team, and a ring of gold. */
  spawn(at: Vec2, scale: number, team: number): void {
    const light = new THREE.Color(team);
    for (let i = 0; i < 9; i++) {
      this.glow.add({ x: at.x, y: 0.3 + i * 0.55, z: at.z, vy: 3, size: 3 * scale, color: light, life: 0.35 + i * 0.04 });
      this.glow.add({ x: at.x, y: 0.3 + i * 0.55, z: at.z, vy: 3, size: 1.5 * scale, color: CORE, life: 0.3 + i * 0.03 });
    }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const s = 5.5 * scale;
      this.glow.add({
        x: at.x + Math.cos(a) * 0.4,
        y: 0.3,
        z: at.z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * s,
        vy: 1 + Math.random() * 2.5,
        vz: Math.sin(a) * s,
        size: 1.1 * scale,
        color: STAR,
        life: 0.6,
      });
    }
    this.glow.add({ x: at.x, y: scale, z: at.z, size: 6 * scale, color: CORE, life: 0.22 });
  }

  /** One small flame that rises from a unit at the second level of its frenzy. */
  private flame(at: Vec2, scale: number): void {
    if (!this.puffNow) return;
    const a = Math.random() * Math.PI * 2;
    this.glow.add({ x: at.x + Math.cos(a) * 0.9 * scale, y: 0.4, z: at.z + Math.sin(a) * 0.9 * scale, vy: 3.2, size: 1.5, color: FIRE, life: 0.5 });
  }

  /**
   * What a unit's statuses look like this frame. The shield bubble is in UnitView.
   * @param healed it stands in a circle that heals it
   */
  status(unit: Unit, at: Vec2, healed: boolean): void {
    const height = 2.5 * unit.def.scale;
    if (unit.status.has('stun')) {
      for (let i = 0; i < 3; i++) {
        const a = this.time * 5 + (i / 3) * Math.PI * 2;
        const star = { x: at.x + Math.cos(a) * 0.7, y: height, z: at.z + Math.sin(a) * 0.7, spin: this.time * 3 };
        // A darker, bigger star behind makes an outline that reads on the sand.
        this.stars.add({ ...star, size: 0.78, color: STAR_EDGE });
        this.stars.add({ ...star, size: 0.55, color: STAR });
      }
    }
    if (!unit.kind.player && unit.status.has('shield')) {
      // Behind the skeleton, as the camera sees it, so that it does not hide it. It shrinks away at the end.
      this.glow.add({ x: at.x, y: 1, z: at.z - 0.3, size: 3 * Math.min(1, unit.status.left('shield') / 0.3), color: FRESH });
    }
    if (unit.status.has('strength')) {
      this.glow.add({ x: at.x, y: 0.3, z: at.z, size: 3.6 * unit.def.scale * (1 + 0.1 * Math.sin(this.time * 10)), color: POWER });
    }
    if (unit.status.has('frenzy')) {
      const low = unit.status.isLow('frenzy');
      const size = FURY_SIZE[low ? 'low' : 'normal'] * unit.def.scale * (1 + (low ? 0.12 : 0.06) * Math.sin(this.time * (low ? 20 : 12)));
      // High enough for its lower edge not to go into the floor.
      this.glow.add({ x: at.x, y: size * 0.3, z: at.z, size, color: FURY });
      if (low) this.flame(at, unit.def.scale);
    }
    // Around its feet, as if the floor held it.
    if (unit.status.has('slow')) this.glow.add({ x: at.x, y: 0.25, z: at.z, size: 3.4 * unit.def.scale * (1 + 0.08 * Math.sin(this.time * 8)), color: MIRE });
    if ((unit.regenerating || healed) && this.plusNow) {
      const side = () => (Math.random() - 0.5) * 1.3;
      this.pluses.add({ x: at.x + side(), y: 0.9, z: at.z + side(), vy: 1.7, size: 0.75, color: HEAL, life: 1.1 });
    }
    if (!this.puffNow) return;
    for (const kind of unit.status.kinds) {
      const puff = PUFFS[kind];
      if (!puff) continue;
      const side = () => (Math.random() - 0.5) * 1.2;
      this.glow.add({ x: at.x + side(), y: 0.6, z: at.z + side(), vy: 1.8, size: PUFF_SIZE[kind] ?? 0.8, color: puff, life: 0.7 });
    }
  }
}

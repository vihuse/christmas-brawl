import * as THREE from 'three';

export interface ParticleOptions {
  x: number;
  y: number;
  z: number;
  size: number;
  color: THREE.Color;
  /** Seconds. It shrinks to nothing over its life. Leave out to show it for one frame. */
  life?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  spin?: number;
}

interface Particle extends Required<ParticleOptions> {
  left: number;
}

/**
 * Many flat shapes facing the camera in one draw call. The camera never turns,
 * so they all share one rotation. Each frame: age(), add what is new, draw().
 */
export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private live: Particle[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly max: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.setColorAt(0, new THREE.Color()); // creates the colour buffer before shaders compile
    this.mesh.count = 0;
  }

  add(options: ParticleOptions): void {
    if (this.live.length >= this.max) return;
    const life = options.life ?? 1e-6;
    this.live.push({ vx: 0, vy: 0, vz: 0, spin: 0, ...options, life, left: life });
  }

  age(dt: number): void {
    this.live = this.live.filter((p) => {
      p.left -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      return p.left > 0;
    });
  }

  draw(facing: THREE.Quaternion): void {
    this.live.forEach((p, i) => {
      this.turn.setFromAxisAngle(Z_AXIS, p.spin).premultiply(facing);
      this.position.set(p.x, p.y, p.z);
      this.scale.setScalar(p.size * (p.left / p.life));
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.turn, this.scale));
      this.mesh.setColorAt(i, p.color);
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  clear(): void {
    this.live = [];
  }
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);

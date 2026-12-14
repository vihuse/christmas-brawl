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
  /** The first `count` are alive, oldest first. The others wait to be used again. */
  private readonly particles: Particle[] = [];
  private count = 0;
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
    if (this.count >= this.max) return;
    const { x, y, z, size, color, life = 1e-6, vx = 0, vy = 0, vz = 0, spin = 0 } = options;
    const p = this.particles[this.count];
    if (!p) this.particles.push({ x, y, z, size, color, life, vx, vy, vz, spin, left: life });
    else {
      p.x = x;
      p.y = y;
      p.z = z;
      p.size = size;
      p.color = color;
      p.life = p.left = life;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.spin = spin;
    }
    this.count++;
  }

  age(dt: number): void {
    const { particles } = this;
    let alive = 0;
    for (let i = 0; i < this.count; i++) {
      const p = particles[i];
      p.left -= dt;
      if (p.left <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // Swapping keeps the order and the dead ones, which are used again.
      particles[i] = particles[alive];
      particles[alive++] = p;
    }
    this.count = alive;
  }

  draw(facing: THREE.Quaternion): void {
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      this.turn.setFromAxisAngle(Z_AXIS, p.spin).premultiply(facing);
      this.position.set(p.x, p.y, p.z);
      this.scale.setScalar(p.size * (p.left / p.life));
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.turn, this.scale));
      this.mesh.setColorAt(i, p.color);
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
  }
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);

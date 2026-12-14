import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../assets/manifest';
import { flightAngle } from './projectileViews';

interface Gltf {
  nodes: { rotation?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number } }[] }[];
  accessors: { min: number[]; max: number[] }[];
}
const files = import.meta.glob('/public/assets/weapons/*.gltf', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('bolts', () => {
  it('use a model that lies along z, so turning it around y is enough', () => {
    const gltf = JSON.parse(files[`/public${WEAPONS.crossbowBolt}`]) as Gltf;
    expect(gltf.nodes.every((n) => !n.rotation)).toBe(true);
    const { min, max } = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
    const [x, y, z] = max.map((m, i) => m - min[i]);
    expect(z).toBeGreaterThan(4 * Math.max(x, y));
  });
  it('point where they fly, in every direction', () => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const dir = { x: Math.cos(a), z: Math.sin(a) };
      const tip = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, flightAngle(dir), 0));
      expect(tip.x).toBeCloseTo(dir.x);
      expect(tip.z).toBeCloseTo(dir.z);
    }
  });
});

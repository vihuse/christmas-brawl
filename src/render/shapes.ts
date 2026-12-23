// Flat signs, drawn from their corners.
import * as THREE from 'three';

/** A plus sign, 1 unit wide. */
export function plusGeometry(): THREE.BufferGeometry {
  const [a, b] = [0.17, 0.5];
  const corners = [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]];
  return new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y))));
}

/** A chunky five-pointed star, 1 unit wide. */
export function starGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.25 : 0.5;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(shape);
}

/** A flat ring of teeth that point outwards, like the rays of a sun, on the floor. @param edge how wide a line around each tooth is: then it is only that line */
export function raysGeometry(teeth: number, inner: number, outer: number, edge = 0): THREE.BufferGeometry {
  const at = (angle: number, r: number) => new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
  const shapes = Array.from({ length: teeth }, (_, i) => {
    const middle = (i / teeth) * Math.PI * 2;
    const tooth = (grow: number) => {
      const half = (Math.PI / teeth) * 0.62 + grow / inner;
      return [at(middle - half, inner - grow), at(middle, outer + grow * 1.8), at(middle + half, inner - grow)];
    };
    const shape = new THREE.Shape(tooth(edge));
    if (edge) shape.holes.push(new THREE.Path(tooth(0)));
    return shape;
  });
  return new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2);
}

/** A lightning bolt, 1 unit high. */
export function boltGeometry(): THREE.BufferGeometry {
  const corners = [[0.12, 0.5], [-0.3, -0.06], [-0.04, -0.06], [-0.14, -0.5], [0.3, 0.1], [0.04, 0.1]];
  return new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y))));
}

/** A sword that points up, 1 unit high. */
export function swordGeometry(): THREE.BufferGeometry {
  const right = [[0.1, 0.36], [0.1, -0.12], [0.28, -0.12], [0.28, -0.25], [0.07, -0.25], [0.07, -0.5]];
  const corners = [[0, 0.5], ...right, ...right.map(([x, y]) => [-x, y]).reverse()];
  return new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y))));
}

/** Three bullets side by side that point up, 1 unit wide. */
export function bulletsGeometry(): THREE.BufferGeometry {
  const bullet = [[-0.13, -0.46], [0.13, -0.46], [0.13, 0.14], [0.08, 0.34], [0, 0.46], [-0.08, 0.34], [-0.13, 0.14]];
  return new THREE.ShapeGeometry([-0.34, 0, 0.34].map((at) => new THREE.Shape(bullet.map(([x, y]) => new THREE.Vector2(x + at, y)))));
}

// Flat signs, drawn from their corners.
import * as THREE from 'three';

/** A plus sign, 1 unit wide. */
export function plusGeometry(): THREE.BufferGeometry {
  const [a, b] = [0.17, 0.5];
  const corners = [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]];
  return new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y))));
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A weapon, already turned the right way, and the bone that holds it. */
export interface HeldWeapon {
  model: THREE.Object3D;
  bone: THREE.Object3D;
}

/** Animation moves limbs out of the bind pose; culling needs a sphere that still fits. */
const SPHERE_MARGIN = 1.5;

/**
 * Makes one skinned mesh out of a character's body parts and weapons, so that a
 * unit is one draw call instead of about ten. Weapons follow a single bone.
 * Works because all parts and weapons of a character use the same texture.
 */
export function mergeCharacter(root: THREE.Object3D, weapons: readonly HeldWeapon[]): void {
  root.updateMatrixWorld(true);
  const parts: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh);
  });
  const [first] = parts;
  const { skeleton } = first;
  const geometries = parts.map((p) => p.geometry);
  for (const { model, bone } of weapons) {
    const index = skeleton.bones.indexOf(bone as THREE.Bone);
    if (index < 0) throw new Error(`"${bone.name}" does not move the body, so it cannot hold a weapon`);
    const hand = skeleton.boneInverses[index].clone().invert();
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) geometries.push(heldBy(index, hand, o as THREE.Mesh, first.geometry));
    });
  }

  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`The parts of "${root.name}" do not fit together`);
  const merged = new THREE.SkinnedMesh(geometry, first.material);
  merged.bind(skeleton, first.bindMatrix);
  geometry.computeBoundingSphere();
  // Otherwise three.js measures every vertex of every unit when a match starts.
  merged.boundingSphere = geometry.boundingSphere!.clone();
  merged.boundingSphere.radius *= SPHERE_MARGIN;
  first.parent!.add(merged);
  for (const part of parts) part.removeFromParent();
}

/** A weapon's geometry in the body's space, moved by one bone only. */
function heldBy(bone: number, hand: THREE.Matrix4, mesh: THREE.Mesh, body: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = mesh.geometry.clone().applyMatrix4(hand.clone().multiply(mesh.matrixWorld));
  const { count } = geometry.attributes.position;
  for (const [name, value] of [['skinIndex', bone], ['skinWeight', 1]] as const) {
    // The same number type as the body has, or the two cannot be merged.
    const like = body.getAttribute(name) as THREE.BufferAttribute;
    const Numbers = like.array.constructor as new (length: number) => THREE.TypedArray;
    const attribute = new THREE.BufferAttribute(new Numbers(count * 4), 4, like.normalized);
    for (let i = 0; i < count; i++) attribute.setX(i, value);
    geometry.setAttribute(name, attribute);
  }
  return geometry;
}

// The cartoon look: light in a few flat steps, and a dark line around things.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Brightness from the side away from the sun to the side that faces it. */
const STEPS = [0.12, 0.12, 0.12, 0.12, 0.6, 0.6, 1, 1];

export const TOON_STEPS = new THREE.DataTexture(
  new Uint8Array(STEPS.map((s) => Math.round(s * 255))),
  STEPS.length,
  1,
  THREE.RedFormat,
);
TOON_STEPS.needsUpdate = true;

export const OUTLINE_COLOR = 0x241f30;
/**
 * The camera only draws outlines while this layer is on. Switching a layer needs
 * no new shaders, so the quality setting can do it during play.
 */
export const OUTLINE_LAYER = 1;

const hulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/**
 * The same shape with one smooth normal per corner. Models have several normals
 * at a hard edge; pushed out along those, the outline would tear open there.
 */
export function hullOf(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const known = hulls.get(source);
  if (known) return known;
  const { position, normal } = source.attributes;
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1e4)).join();
  const sums = new Map<string, THREE.Vector3>();
  const own = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const sum = sums.get(key(i)) ?? new THREE.Vector3();
    sums.set(key(i), sum.add(own.fromBufferAttribute(normal, i)));
  }
  const smooth = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) own.copy(sums.get(key(i))!).normalize().toArray(smooth, i * 3);

  const hull = new THREE.BufferGeometry();
  hull.setIndex(source.index);
  for (const name of ['position', 'skinIndex', 'skinWeight']) {
    if (source.hasAttribute(name)) hull.setAttribute(name, source.getAttribute(name));
  }
  hull.setAttribute('normal', new THREE.BufferAttribute(smooth, 3));
  const merged = mergeVertices(hull);
  merged.boundingSphere = source.boundingSphere;
  hulls.set(source, merged);
  return merged;
}

/**
 * Draws the back of a slightly bigger copy, so only its edge shows.
 * @param width in the model's own units
 * @param uHidden 0 for the dark line, 1 for the pale one of a unit in a bush
 */
/**
 * GLSL that drops a share of the pixels in a fine even pattern: a fade that needs no
 * transparency, so the material keeps its shader. Needs `uniform float uShow`, 1 = all shown.
 */
export const DITHER = 'if (uShow < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uShow) discard;';

export function outlineMaterial(width: number, uHidden = { value: 0 }, uShow = { value: 1 }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  const uWidth = { value: width };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uHidden, uWidth, uShow });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWidth;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * uWidth;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHidden;\nuniform float uShow;')
      .replace('#include <opaque_fragment>', DITHER + '\noutgoingLight = mix(outgoingLight, vec3(0.42, 0.62, 0.34), uHidden);\n#include <opaque_fragment>');
  };
  return material;
}

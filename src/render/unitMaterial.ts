import * as THREE from 'three';

/** In a bush a friend keeps this share of its colour... */
const COLOR_LEFT = 0.7;
/** ...and gets a soft pale edge, so it reads as "hidden" without turning see-through. */
const EDGE_COLOR = 'vec3(0.80, 1.0, 0.78)';
const EDGE_STRENGTH = 0.6;

/**
 * Lambert copy of a model's material. Much cheaper on phones than the original.
 * @param uHidden 0 in the open, 1 in a bush; one uniform for the whole unit
 */
export function unitMaterial(source: THREE.MeshStandardMaterial, uHidden: { value: number }): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map: source.map, color: source.color, side: source.side });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHidden = uHidden;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHidden;')
      .replace(
        '#include <opaque_fragment>',
        `float grey = dot(outgoingLight, vec3(0.30, 0.59, 0.11));
        float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);
        outgoingLight = mix(outgoingLight, mix(vec3(grey), outgoingLight, ${COLOR_LEFT.toFixed(2)}), uHidden);
        outgoingLight = mix(outgoingLight, ${EDGE_COLOR}, uHidden * rim * ${EDGE_STRENGTH.toFixed(2)});
        #include <opaque_fragment>`,
      );
  };
  return material;
}

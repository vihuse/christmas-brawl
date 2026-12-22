import * as THREE from 'three';
import { DITHER, hullOf, OUTLINE_LAYER, outlineMaterial, TOON_STEPS } from './toon';

/** In a bush a friend keeps this share of its colour... */
const COLOR_LEFT = 0.7;
/** ...and gets a soft pale edge, so it reads as "hidden" without turning see-through. */
const EDGE_COLOR = 'vec3(0.80, 1.0, 0.78)';
const EDGE_STRENGTH = 0.6;

const POISON_COLOR = 'vec3(0.28, 0.95, 0.12)';

/** Line around a unit, in units of its model. */
const OUTLINE_WIDTH = 0.035;

/** What changes on a unit's look during play. Shared by all its materials. */
export interface UnitLook {
  /** 0 in the open, 1 in a bush. */
  uHidden: { value: number };
  /** 1 right after a hit, when the unit is all white. */
  uFlash: { value: number };
  /** From 0 to 1 while the unit fades in, after it came out of hiding. */
  uShow: { value: number };
  /** How green it is while it is poisoned, from 0 to 1. */
  uPoison: { value: number };
}
export const plainLook = (): UnitLook => ({ uHidden: { value: 0 }, uFlash: { value: 0 }, uShow: { value: 1 }, uPoison: { value: 0 } });

/** Gives a character from the loader the cartoon look: flat light and an outline. */
export function dressUnit(root: THREE.Object3D, look: UnitLook): void {
  const bodies: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) bodies.push(o as THREE.SkinnedMesh);
  });
  for (const body of bodies) {
    body.material = unitMaterial(body.material as THREE.MeshStandardMaterial, look);
    const outline = new THREE.SkinnedMesh(hullOf(body.geometry), outlineMaterial(OUTLINE_WIDTH, look.uHidden, look.uShow));
    outline.bind(body.skeleton, body.bindMatrix);
    outline.boundingSphere = body.boundingSphere;
    outline.layers.set(OUTLINE_LAYER);
    body.parent!.add(outline);
  }
}

/** Toon copy of a model's material. Much cheaper on phones than the original. */
function unitMaterial(source: THREE.MeshStandardMaterial, look: UnitLook): THREE.MeshToonMaterial {
  const material = new THREE.MeshToonMaterial({ map: source.map, color: source.color, side: source.side, gradientMap: TOON_STEPS });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHidden;\nuniform float uFlash;\nuniform float uShow;\nuniform float uPoison;')
      .replace(
        '#include <opaque_fragment>',
        `${DITHER}
        float grey = dot(outgoingLight, vec3(0.30, 0.59, 0.11));
        float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);
        outgoingLight = mix(outgoingLight, mix(vec3(grey), outgoingLight, ${COLOR_LEFT.toFixed(2)}), uHidden);
        outgoingLight = mix(outgoingLight, ${EDGE_COLOR}, uHidden * rim * ${EDGE_STRENGTH.toFixed(2)});
        outgoingLight = mix(outgoingLight, ${POISON_COLOR} * (0.35 + grey), uPoison);
        outgoingLight = mix(outgoingLight, vec3(1.0), uFlash);
        #include <opaque_fragment>`,
      );
  };
  return material;
}

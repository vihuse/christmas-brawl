import * as THREE from 'three';
import type { Vec2 } from '../sim/collision';
import { TILE } from '../sim/map';
import { damp } from '../sim/movement';

const BUSH_COLOR = 0x5cb82e;
/** How much of the bush stays visible right around the player's unit. */
const FADED_OPACITY = 0.24;
/** Fully faded up to the first distance, solid from the second one on. */
const FADE_FROM = TILE * 1.1;
const FADE_TO = TILE * 2;
const FADE_RATE = 10;
/** One short squash around the unit when it enters. Bushes are still otherwise. */
const RUSTLE_TIME = 0.3;
const RUSTLE_SIZE = 0.14;

/**
 * Draws all bushes, with a see-through hole around the player's unit.
 *
 * Neighbouring bushes overlap, so plain transparency would add up where they do.
 * Instead they are drawn twice: first only into the depth buffer, then in
 * colour. The second time only the front-most surface passes the depth test, so
 * every pixel is blended exactly once and the order of the bushes does not matter.
 * Without a hole nothing is see-through, and the second pass alone is enough.
 */
export class BushView {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    uCentre: { value: new THREE.Vector2() },
    uFade: { value: 0 },
    uRustle: { value: 0 },
  };
  /** Where the bushes are, for their shadows. */
  readonly mesh: THREE.InstancedMesh;
  private readonly depth: THREE.InstancedMesh;
  private inside = false;
  private rustle = 0;

  /** @param build makes the instanced mesh of all bush tiles with a material */
  constructor(build: (material: THREE.Material) => THREE.InstancedMesh) {
    const depth = build(this.material());
    (depth.material as THREE.Material).colorWrite = false;
    const color = build(this.material());
    // After the units, so the one in the bush shows through it.
    depth.renderOrder = 1;
    color.renderOrder = 2;
    this.depth = depth;
    this.mesh = color;
    this.group.add(depth, color);
  }

  /** @param unit the player's unit if it is in a bush */
  update(unit: Vec2 | null, dt: number): void {
    if (unit && !this.inside) this.rustle = RUSTLE_TIME;
    this.inside = unit !== null;
    if (unit) this.uniforms.uCentre.value.set(unit.x, unit.z);
    const { uFade, uRustle } = this.uniforms;
    uFade.value += ((unit ? 1 : 0) - uFade.value) * damp(FADE_RATE, dt);
    if (!unit && uFade.value < 0.01) uFade.value = 0;
    this.depth.visible = uFade.value > 0;
    this.rustle = Math.max(0, this.rustle - dt);
    uRustle.value = RUSTLE_SIZE * Math.sin((this.rustle / RUSTLE_TIME) * Math.PI);
  }

  /** Puts every bush where its matrix says, in both passes. */
  place(i: number, matrix: THREE.Matrix4): void {
    for (const mesh of [this.depth, this.mesh]) {
      mesh.setMatrixAt(i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Both passes use the same shader, so they get exactly the same depth. */
  private material(): THREE.Material {
    const material = new THREE.MeshLambertMaterial({ color: BUSH_COLOR, transparent: true });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uCentre;\nuniform float uRustle;\nvarying float vToUnit;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vToUnit = distance((modelMatrix * instanceMatrix * vec4(position, 1.0)).xz, uCentre);
          transformed.y *= 1.0 - uRustle * (1.0 - smoothstep(0.0, ${FADE_TO.toFixed(2)}, vToUnit));`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFade;\nvarying float vToUnit;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float hole = uFade * (1.0 - smoothstep(${FADE_FROM.toFixed(2)}, ${FADE_TO.toFixed(2)}, vToUnit));
          diffuseColor.a *= mix(1.0, ${FADED_OPACITY.toFixed(2)}, hole);`,
        );
    };
    return material;
  }
}

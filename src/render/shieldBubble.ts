import * as THREE from 'three';
import { damp } from '../sim/movement';

/** Clear in the middle and bright at the rim, like glass. */
const MATERIAL = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { color: { value: new THREE.Color(0x2f8bff) } },
  vertexShader: `
    varying float vRim;
    void main() {
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: `
    uniform vec3 color;
    varying float vRim;
    void main() {
      float rim = pow(vRim, 2.0);
      gl_FragColor = vec4(mix(color, vec3(0.85, 0.96, 1.0), rim * 0.6), 0.16 + rim * 0.8);
      #include <colorspace_fragment>
    }`,
});
const GEOMETRY = new THREE.SphereGeometry(1.5, 28, 18);

const POP_RATE = 16;
/** It blinks for this long before it ends. */
const WARN_TIME = 0.6;

/** The bubble around a shielded unit. Add it to the unit's root. */
export class ShieldBubble {
  readonly mesh = new THREE.Mesh(GEOMETRY, MATERIAL);
  private size = 0;
  private time = 0;

  constructor() {
    // A bit forward, because the unit leans over its shield while running.
    this.mesh.position.set(0, 0.95, 0.2);
    this.mesh.renderOrder = 2.5; // after the bushes
    this.mesh.visible = false;
  }

  /** @param left seconds of shield left, 0 for none */
  update(left: number, dt: number): void {
    this.time += dt;
    this.size += ((left > 0 ? 1 : 0) - this.size) * damp(POP_RATE, dt);
    const blinkedOff = left > 0 && left < WARN_TIME && Math.sin(this.time * 35) < -0.2;
    this.mesh.visible = this.size > 0.05 && !blinkedOff;
    this.mesh.scale.setScalar(this.size * (1 + Math.sin(this.time * 6) * 0.02));
  }
}

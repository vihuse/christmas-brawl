// The circles on the floor where something is about to happen. They fill up until it does.
import * as THREE from 'three';
import type { Area } from '../sim/arena';

/** More at once are not drawn. */
const MOST = 16;
/** Over the rings of the units, under the aim. */
const HEIGHT = 0.05;
const RING = new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(0.93, 48).rotateX(-Math.PI / 2);
const COLOR = 0xff4a12;

/** Made once: nothing is created during play. */
export class AreaMarks {
  readonly group = new THREE.Group();
  private readonly marks = Array.from({ length: MOST }, () => {
    const look = { color: COLOR, transparent: true, depthWrite: false };
    const floor = new THREE.Mesh(DISC, new THREE.MeshBasicMaterial({ ...look, opacity: 0.22 }));
    const full = new THREE.Mesh(DISC, new THREE.MeshBasicMaterial({ ...look, opacity: 0.4 }));
    const group = new THREE.Group();
    group.add(new THREE.Mesh(RING, new THREE.MeshBasicMaterial(look)), floor, full);
    group.position.y = HEIGHT;
    group.visible = false;
    this.group.add(group);
    return { group, full, id: 0, time: 1 };
  });

  update(areas: readonly Area[]): void {
    this.marks.forEach((mark, i) => {
      const area = areas[i];
      mark.group.visible = area !== undefined;
      if (!area) return;
      if (mark.id !== area.id) {
        mark.id = area.id;
        mark.time = Math.max(0.01, area.left);
      }
      mark.group.position.x = area.x;
      mark.group.position.z = area.z;
      mark.group.scale.setScalar(area.radius);
      mark.full.scale.setScalar(Math.max(0.01, Math.min(1, 1 - area.left / mark.time)));
    });
  }
}

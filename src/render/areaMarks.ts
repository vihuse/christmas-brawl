// The circles on the floor. Where something is about to happen they are orange and fill up until it
// does. One that heals stays and runs empty: green with a plus for the player's team, which it heals,
// and red with a cross for everyone else, whom it hurts. So the shape tells them apart too.
import * as THREE from 'three';
import type { Area } from '../sim/arena';
import type { Team } from '../sim/unit';
import { plusGeometry } from './shapes';

/** More at once are not drawn. */
const MOST = 16;
/** Over the rings of the units, under the aim. */
const HEIGHT = 0.05;
const RING = new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(0.93, 48).rotateX(-Math.PI / 2);
const SIGN = plusGeometry().rotateX(-Math.PI / 2);
/** Share of the circle's radius. */
const SIGN_SIZE = 1.1;
const LOOKS = {
  danger: { ring: 0xff4a12, floor: 0xff4a12, sign: null },
  friend: { ring: 0x0c9a43, floor: 0x1fcf63, sign: { color: 0xf2fff5, turn: 0 } },
  enemy: { ring: 0xb3001e, floor: 0xe8132f, sign: { color: 0x5c0010, turn: Math.PI / 4 } },
};
/** One that heals opens and closes in this many seconds. */
const OPENS = 0.18;

/** Made once: nothing is created during play. */
export class AreaMarks {
  readonly group = new THREE.Group();
  private readonly marks = Array.from({ length: MOST }, () => {
    const add = (geometry: THREE.BufferGeometry, opacity: number) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity }));
      group.add(mesh);
      return mesh;
    };
    const group = new THREE.Group();
    const floor = add(DISC, 0.22);
    const full = add(DISC, 0.4);
    const sign = add(SIGN, 0.6);
    const ring = add(RING, 1);
    sign.scale.setScalar(SIGN_SIZE);
    group.position.y = HEIGHT;
    group.visible = false;
    this.group.add(group);
    return { group, ring, floor, full, sign, id: 0, time: 1 };
  });

  /** @param mine the player's team */
  update(areas: readonly Area[], mine: Team): void {
    this.marks.forEach((mark, i) => {
      const area = areas[i];
      mark.group.visible = area !== undefined;
      if (!area) {
        // The next match counts its circles from 1 again.
        mark.id = 0;
        return;
      }
      const { group, full } = mark;
      if (mark.id !== area.id) {
        mark.id = area.id;
        mark.time = Math.max(0.01, area.left);
        const look = LOOKS[!area.field ? 'danger' : area.field.team === mine ? 'friend' : 'enemy'];
        mark.ring.material.color.set(look.ring);
        mark.floor.material.color.set(look.floor);
        full.material.color.set(look.floor);
        mark.sign.visible = look.sign !== null;
        if (look.sign) {
          mark.sign.material.color.set(look.sign.color);
          mark.sign.rotation.y = look.sign.turn;
        }
      }
      group.position.x = area.x;
      group.position.z = area.z;
      const open = area.field ? Math.min(1, (mark.time - area.left + 0.03) / OPENS, area.left / OPENS) : 1;
      group.scale.setScalar(area.radius * Math.max(0.01, open));
      const share = area.left / mark.time;
      full.scale.setScalar(Math.max(0.01, Math.min(1, area.field ? share : 1 - share)));
    });
  }
}

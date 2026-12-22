import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { arena01 } from '../data/maps/arena01';
import type { UnitDef } from '../data/types';
import { parseMap, TILE } from '../sim/map';
import { TopDownCamera } from './camera';

const map = parseMap(arena01);
const CENTRE = { x: 0, y: 0 };
const DT = 1 / 60;
const circles = Object.values<UnitDef>(CHAMPIONS).flatMap((def) => {
  const aim = def.skill?.aim;
  return aim?.kind === 'circle' ? [{ def, castRange: aim.castRange }] : [];
});

/** The furthest from the middle of the screen, 1 at its edge, that a circle's middle gets while its champion runs into a direction. */
function furthest(def: UnitDef, castRange: number, aspect: number): number {
  const view = new TopDownCamera(map.halfWidth, map.halfDepth);
  view.touch = true;
  view.camera.aspect = aspect;
  view.camera.updateProjectionMatrix();
  // How far a unit gets: the border is one tile of wall.
  const most = { x: map.halfWidth - TILE - def.radius, z: map.halfDepth - TILE - def.radius };
  const clamp = THREE.MathUtils.clamp;
  const point = new THREE.Vector3();
  let worst = 0;
  for (let a = 0; a < 8; a++) {
    const run = { x: Math.cos((a * Math.PI) / 4) * def.speed * DT, z: Math.sin((a * Math.PI) / 4) * def.speed * DT };
    for (const startX of [-1, 0, 1]) {
      for (const startZ of [-1, 0, 1]) {
        const me = { x: startX * most.x, z: startZ * most.z };
        view.follow(me, CENTRE, null, Infinity);
        for (let i = 0; i < 9 / DT; i++) {
          me.x = clamp(me.x + run.x, -most.x, most.x);
          me.z = clamp(me.z + run.z, -most.z, most.z);
          view.follow(me, CENTRE, null, DT);
          if (i % 6) continue;
          for (let d = 0; d < 24; d++) {
            const dir = (d * Math.PI) / 12;
            point.set(me.x + Math.cos(dir) * castRange, 0, me.z + Math.sin(dir) * castRange).project(view.camera);
            worst = Math.max(worst, Math.abs(point.x), Math.abs(point.y));
          }
        }
      }
    }
  }
  return worst;
}

describe('the camera while a circle is aimed', () => {
  it('has every place for its middle on the screen without moving, from 4:3 to 20:9', () => {
    expect(circles.length).toBeGreaterThan(0);
    for (const { def, castRange } of circles) {
      for (const aspect of [4 / 3, 16 / 9, 20 / 9]) expect(furthest(def, castRange, aspect), `${def.name} ${aspect.toFixed(2)}`).toBeLessThan(1);
    }
  });
  it('would not with a range that is too long', () => {
    expect(furthest(CHAMPIONS.healer, 10, 20 / 9)).toBeGreaterThan(1);
  });
});

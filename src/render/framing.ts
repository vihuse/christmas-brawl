// What part of the ground the camera sees, and where to move it so that a whole
// attack range is on screen. Plain maths, so it is unit-testable.
import { aimReach, basicAim, type UnitDef } from '../data/types';
import type { Vec2 } from '../sim/collision';
import { AIM_CAMERA, CAMERA } from './config';

const rad = (deg: number) => (deg * Math.PI) / 180;
const TILT = rad(CAMERA.tiltDeg);
const HALF_FOV = rad(CAMERA.fov / 2);
const HEIGHT = CAMERA.distance * Math.sin(TILT);
const BACK = CAMERA.distance * Math.cos(TILT);

/** Ground seen above (far) and below (near) the point the camera looks at. */
export const SEEN = {
  far: HEIGHT / Math.tan(TILT - HALF_FOV) - BACK,
  near: BACK - HEIGHT / Math.tan(TILT + HALF_FOV),
};

/** Half the ground width seen at `dz` nearer than the looked-at point. Near rows are narrower. */
export function halfWidthAt(dz: number, aspect: number): number {
  return (CAMERA.distance - dz * Math.cos(TILT)) * Math.tan(HALF_FOV) * aspect;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * The closest place to `focus` from which both `target` and the player are on
 * screen. If both cannot fit, the player wins.
 */
export function frameAim(focus: Vec2, player: Vec2, target: Vec2, aspect: number): Vec2 {
  const { top, bottom, side } = AIM_CAMERA.playerSpace;
  let z = clamp(focus.z, target.z - SEEN.near, target.z + SEEN.far);
  z = clamp(z, player.z + bottom - SEEN.near, player.z - top + SEEN.far);
  const atTarget = Math.max(0, halfWidthAt(target.z - z, aspect));
  const atPlayer = Math.max(0, halfWidthAt(player.z - z, aspect) - side);
  let x = clamp(focus.x, target.x - atTarget, target.x + atTarget);
  x = clamp(x, player.x - atPlayer, player.x + atPlayer);
  return { x, z };
}

/** Whether a range, plus the margin, fits on screen in every direction. */
export function rangeFits(range: number, aspect: number): boolean {
  const player = { x: 0, z: 0 };
  const reach = range + AIM_CAMERA.margin;
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    const target = { x: Math.sin(angle) * reach, z: Math.cos(angle) * reach };
    const focus = frameAim(player, player, target, aspect);
    const dz = target.z - focus.z;
    const seen =
      dz <= SEEN.near + 1e-6 && dz >= -SEEN.far - 1e-6 && Math.abs(target.x - focus.x) <= halfWidthAt(dz, aspect) + 1e-6;
    if (!seen) return false;
  }
  return true;
}

/** One message for every range that a phone screen cannot show. */
export function rangeProblems(units: readonly UnitDef[]): string[] {
  const { checkAspect } = AIM_CAMERA;
  return units.flatMap((unit) => {
    const shapes = [{ name: 'basic attack', shape: basicAim(unit.basic) }];
    if (unit.skill) shapes.push({ name: unit.skill.name, shape: unit.skill.aim });
    return shapes
      .filter(({ shape }) => !rangeFits(aimReach(shape), checkAspect))
      .map(
        ({ name, shape }) =>
          `${unit.name}: the range of "${name}" (${aimReach(shape)}) does not fit on a 20:9 phone. ` +
          `Shorten it in champions.ts or raise CAMERA.distance in render/config.ts.`,
      );
  });
}

import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import type { Box, Vec2 } from './collision';
import { meleeAssist } from './targeting';
import { Unit } from './unit';

const RANGE = 3;
const UP = { x: 0, z: -1 };
const R = CHAMPIONS.archer.radius;
/** A direction this many degrees away from up, to the right. */
const off = (deg: number): Vec2 => ({ x: Math.sin((deg * Math.PI) / 180), z: -Math.cos((deg * Math.PI) / 180) });

let nextId = 0;
const unit = (team: number, dir: Vec2, distance: number) =>
  new Unit(nextId++, CHAMPIONS.archer, team, { x: dir.x * distance, z: dir.z * distance }, UP);
const assist = (others: Unit[], solids: Box[] = []) => {
  const me = unit(1, UP, 0);
  return meleeAssist(me, UP, RANGE, [me, ...others], solids);
};
const expectDir = (actual: Vec2 | null, dir: Vec2) => {
  expect(actual?.x).toBeCloseTo(dir.x);
  expect(actual?.z).toBeCloseTo(dir.z);
};

describe('meleeAssist', () => {
  it('turns the swing to an enemy up to 45 degrees off the click', () => {
    expectDir(assist([unit(2, off(40), 2)]), off(40));
    expectDir(assist([unit(2, off(-40), 2)]), off(-40));
    expect(assist([unit(2, off(50), 2)])).toBeNull();
    expect(assist([unit(2, off(180), 2)])).toBeNull();
  });
  it('reaches one unit past the attack range, to the edge of the enemy', () => {
    expectDir(assist([unit(2, off(20), RANGE + R + 0.95)]), off(20));
    expect(assist([unit(2, off(20), RANGE + R + 1.05)])).toBeNull();
  });
  it('takes the enemy nearest to the click, not the nearest one', () => {
    expectDir(assist([unit(2, off(40), 1.5), unit(3, off(-10), 3)]), off(-10));
  });
  it('ignores friends and the dead', () => {
    const dead = unit(2, off(20), 2);
    dead.die();
    expect(assist([unit(1, off(10), 2), dead])).toBeNull();
  });
  it('does not give away an enemy hidden in a bush', () => {
    const hidden = unit(2, off(20), 3);
    hidden.bush = {} as Unit['bush'];
    expect(assist([hidden])).toBeNull();
    hidden.reveal();
    expectDir(assist([hidden]), off(20));
  });
  it('ignores enemies behind a rock', () => {
    expect(assist([unit(2, UP, 3)], [{ x: 0, z: -1.5, hx: 1, hz: 0.3 }])).toBeNull();
  });
});

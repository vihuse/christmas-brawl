import { expect, it } from 'vitest';
import { CHAMPIONS } from '../data/champions';
import { SKELETON, SKELETON_DEF } from '../data/helpers';
import { parseMap } from '../sim/map';
import { World } from '../sim/world';
import { killLine } from './killFeed';

const map = parseMap(['XXXXX', 'X1.2X', 'X1.3X', 'XXXXX'].join('\n'));
const slots = [1, 1, 2, 3].map((team) => ({ team, def: CHAMPIONS.archer }));
const { all } = new World(map, slots, { helpers: [{ team: 2, owner: 2, def: SKELETON_DEF, kind: SKELETON }] });
const [me, mate, enemy, other, skeleton] = all;

it('shows who gets the kill, and marks the lines about the own team', () => {
  expect(killLine({ type: 'death', unit: other.id, by: enemy.id, killer: enemy.id }, all, me)).toEqual({ killer: enemy, victim: other, symbol: 'swords', mine: false });
  expect(killLine({ type: 'death', unit: enemy.id, by: mate.id, killer: mate.id }, all, me)).toMatchObject({ killer: mate, mine: true });
  expect(killLine({ type: 'death', unit: mate.id, killer: enemy.id, cause: 'meteor' }, all, me)).toMatchObject({ killer: enemy, symbol: 'meteor', mine: true });
});

it('shows the owner of a skeleton, also once the match is over, and never a dead skeleton', () => {
  expect(killLine({ type: 'death', unit: other.id, by: skeleton.id }, all, me)).toMatchObject({ killer: enemy, symbol: 'swords' });
  expect(killLine({ type: 'death', unit: skeleton.id, by: me.id }, all, me)).toBeNull();
});

it('names no killer for a meteor, nor for the own barrel', () => {
  expect(killLine({ type: 'death', unit: other.id, cause: 'meteor' }, all, me)).toMatchObject({ killer: null, symbol: 'meteor' });
  expect(killLine({ type: 'death', unit: mate.id, by: me.id, cause: 'blast' }, all, me)).toMatchObject({ killer: null, symbol: 'blast' });
});

import { expect, it } from 'vitest';
import { victims } from './trapNote';

it('names whom a trap caught, and skeletons once', () => {
  const names = ['Ana', 'Bo', 'Cy'];
  expect(victims([1], names)).toBe('Bo');
  expect(victims([1, 5, 2, 7], names)).toBe('Bo, Skeleton, Cy');
});

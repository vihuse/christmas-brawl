import { expect, it } from 'vitest';
import { START } from '../data/rules';
import { startText } from './startCount';

it('counts whole seconds, then shows the words for a moment', () => {
  expect([3, 2.97, 2, 1.01, 1, 0.03].map((t) => startText(t, 0))).toEqual(['3', '3', '2', '2', '1', '1']);
  expect(startText(0, 0)).toBe(START.text);
  expect(startText(0, START.textTime)).toBe('');
  // Who comes back into a match.
  expect(startText(0, Infinity)).toBe('');
});

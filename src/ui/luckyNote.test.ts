import { expect, it } from 'vitest';
import { LUCKY, type LuckyKind } from '../data/arena';
import { luckyText } from './luckyNote';

it('has words for everything a lucky box does, also for teams', () => {
  for (const kind of Object.keys(LUCKY.chances) as LuckyKind[]) for (const teams of [false, true]) expect(luckyText(kind, teams)).toMatch(/!$/);
  expect(luckyText('slow', false)).not.toBe(luckyText('slow', true));
});

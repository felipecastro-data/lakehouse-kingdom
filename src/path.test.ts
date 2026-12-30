import { expect, it } from 'vitest';
import { GRID } from './iso';
import { LEVELS, UPCOMING } from './levels';
import { LEVEL_STOPS, roadPath } from './path';

it('has a stop on the island for every level, built or not', () => {
  expect(LEVEL_STOPS).toHaveLength(LEVELS.length + UPCOMING.length);
  for (const { col, row } of LEVEL_STOPS) {
    expect(Math.min(col, row)).toBeGreaterThanOrEqual(0);
    expect(Math.max(col, row)).toBeLessThanOrEqual(GRID - 1);
  }
});

it('leads the road through every stop, in order', () => {
  const ends = [...roadPath().matchAll(/([\d.]+) ([\d.]+)(?=C|$)/g)].map(([, col, row]) => ({ col: Number(col), row: Number(row) }));
  expect(ends.filter((_, i) => i !== 4)).toEqual(LEVEL_STOPS);
});

import { expect, it } from 'vitest';
import { GRID } from './iso';
import { REGIONS } from './levels';
import { levelStops, roadPath } from './path';

it('has a different stop on the island for every level', () => {
  for (const { levels } of REGIONS) {
    const stops = levelStops(levels.length);
    expect(new Set(stops).size).toBe(levels.length);
    for (const { col, row } of stops) {
      expect(Math.min(col, row)).toBeGreaterThanOrEqual(0);
      expect(Math.max(col, row)).toBeLessThanOrEqual(GRID - 1);
    }
  }
});

it('leads the road through every stop, in order', () => {
  const ends = (stops: ReturnType<typeof levelStops>) => [...roadPath(stops).matchAll(/([\d.]+) ([\d.]+)(?=C|$)/g)].map(([, col, row]) => ({ col: Number(col), row: Number(row) }));
  // The road of a region also passes the turn, which has no level.
  for (const count of [3, 5, 6, 8]) expect(ends(levelStops(count)).filter(({ col, row }) => col !== 8 || row !== 1.3)).toEqual(levelStops(count));
  const regions = REGIONS.map(({ at }) => at);
  expect(ends(regions)).toEqual(regions);
});

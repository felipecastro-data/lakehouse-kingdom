import { expect, it } from 'vitest';
import { GRID } from './iso';
import { REGIONS } from './levels';
import { levelStops, roadLine } from './path';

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
  for (const stops of [...[3, 5, 6, 8].map(levelStops), REGIONS.map(({ at }) => at)]) {
    expect(roadLine(stops).filter((point) => stops.some(({ col, row }) => col === point.col && row === point.row))).toEqual(stops);
  }
});

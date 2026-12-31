import { describe, expect, it } from 'vitest';
import life from './assets/life.json';
import { SPOTS, routeTiles } from './case';
import { REGIONS, isCase } from './levels';
import { levelStops } from './path';
import { CLEARANCE, villagersAt, villagersFor } from './villagers';

const boards = REGIONS.flatMap(({ levels }) => levels).filter(isCase);

describe.each(boards.map((level) => [level.id, level] as const))('%s', (_, level) => {
  const roads = level.days.flatMap(({ events }) => events).filter(({ route }) => route.length > 1).map(({ route }) => routeTiles(level, route).tiles);
  const places = level.places.map(({ at }) => SPOTS[at]);
  const villagers = villagersFor(level.region, roads, places);

  it('has people or animals, and they never stand on a road or in a building', () => {
    expect(villagers.length).toBeGreaterThan(0);
    // Small steps along every road, so that this does not repeat the sum that it checks.
    const spots = [...places, ...roads.flatMap((road) => road.slice(1).flatMap((to, i) => Array.from({ length: 41 }, (_, step) => ({ col: road[i].col + ((to.col - road[i].col) * step) / 40, row: road[i].row + ((to.row - road[i].row) * step) / 40 }))))];
    for (let seconds = 0; seconds < 40; seconds += 0.5) {
      for (const { art, at } of villagersAt(villagers, seconds)) {
        expect(life.frames).toHaveProperty(art);
        expect(Math.min(...spots.map((spot) => Math.hypot(spot.col - at.col, spot.row - at.row))), art).toBeGreaterThanOrEqual(CLEARANCE - 0.01);
      }
    }
  });
});

it('has people or animals on the island, and on the path of every region', () => {
  const island = REGIONS.map(({ at }) => at);
  expect(villagersFor('world', [island], island).length).toBeGreaterThan(5);
  for (const { id, levels } of REGIONS) {
    const stops = levelStops(levels.length);
    expect(villagersFor('path', [stops], stops).length, id).toBeGreaterThan(5);
  }
});

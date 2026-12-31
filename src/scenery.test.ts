import { describe, expect, it } from 'vitest';
import { SPOTS, routeTiles } from './case';
import { type Tile, roadStops, sideStart } from './iso';
import { REGIONS, isCase } from './levels';
import { levelStops, roadLine } from './path';
import { sceneryFor } from './scenery';
import { spotsOf, villagersFor } from './villagers';

const regionStops = REGIONS.map(({ at }) => at);
const cases = REGIONS.flatMap(({ id, levels }) => levels.filter(isCase).map((level) => ({ name: level.id, region: id, people: id, roads: level.days.flatMap(({ events }) => events).filter(({ route }) => route.length > 1).map(({ route }) => routeTiles(level, route).tiles), places: level.places.map(({ at }): Tile => SPOTS[at]) })));
const pipelines = [1, 2, 3, 4, 5, 6, 7].map((plots) => {
  const stops = roadStops(plots);
  const side = [sideStart(stops, 0), stops[1]];
  return { name: `marketplace with ${plots} plots`, region: 'marketplace', people: 'marketplace', roads: [stops, side], places: [...stops, side[0]] };
});
const maps = REGIONS.map(({ id, levels }) => ({ name: `map of ${id}`, region: id, people: 'path', roads: [roadLine(levelStops(levels.length))], places: levelStops(levels.length) }));
const island = { name: 'island', region: 'world', people: 'world', roads: [roadLine(regionStops)], places: regionStops };

describe.each([...cases, ...pipelines, ...maps, island].map((board) => [board.name, board] as const))('%s', (_, { region, people, roads, places }) => {
  const villagers = villagersFor(people, roads, places).flatMap(spotsOf);
  const things = sceneryFor(region, roads, places, villagers);

  it('is full of trees, mountains and rocks', () => {
    expect(things.length).toBeGreaterThan(20);
    expect(things.some(({ art }) => art.includes('peak'))).toBe(true);
  });

  it('keeps every road, building and villager free', () => {
    // Small steps along every road, so that this does not repeat the sum that it checks.
    const spots = [...places, ...roads.flatMap((road) => road.slice(1).flatMap((to, i) => Array.from({ length: 21 }, (_, step) => ({ col: road[i].col + ((to.col - road[i].col) * step) / 20, row: road[i].row + ((to.row - road[i].row) * step) / 20 }))))];
    for (const { art, at } of things) {
      expect(Math.min(...spots.map((spot) => Math.hypot(spot.col - at.col, spot.row - at.row))), art).toBeGreaterThan(0.55);
      expect(Math.min(...villagers.map((spot) => Math.hypot(spot.col - at.col, spot.row - at.row))), art).toBeGreaterThan(0.25);
    }
  });

  it('is the same every time', () => {
    expect(sceneryFor(region, roads, places, villagers)).toEqual(things);
  });
});

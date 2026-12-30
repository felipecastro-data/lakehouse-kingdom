// The winding roads on the maps: where the levels of a region are on its island, and the road between them.
import type { Tile } from './iso';

/** Room for seven levels and a boss, from the front of the island to the back. */
const LEVEL_STOPS: Tile[] = [
  { col: 3.95, row: 8.95 },
  { col: 5.5, row: 7.2 },
  { col: 6.75, row: 5.15 },
  { col: 8.45, row: 3.65 },
  { col: 5.4, row: 0.6 },
  { col: 3.35, row: 2.35 },
  { col: 2.1, row: 4 },
  { col: 0.7, row: 5.7 },
];

/** Where the road turns back, between the fourth stop and the fifth. */
const TURN: Tile = { col: 8, row: 1.3 };

/** Where the levels of a region stand. A region with fewer levels skips some of the stops, but always uses both ends. */
export function levelStops(count: number): Tile[] {
  return Array.from({ length: count }, (_, i) => LEVEL_STOPS[Math.round((i * (LEVEL_STOPS.length - 1)) / Math.max(1, count - 1))]);
}

/** The road as an SVG path in tiles. It bends smoothly through every stop (a Catmull-Rom curve). */
export function roadPath(stops: Tile[]): string {
  const isBeforeTurn = (stop: Tile) => LEVEL_STOPS.indexOf(stop) < 4;
  const turn = LEVEL_STOPS.includes(stops[0]) ? stops.findIndex((stop, i) => i > 0 && isBeforeTurn(stops[i - 1]) && !isBeforeTurn(stop)) : -1;
  const points = turn < 0 ? stops : stops.toSpliced(turn, 0, TURN);
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)];
  const bend = (from: Tile, to: Tile, point: Tile, side: 1 | -1) =>
    `${point.col + (side * (to.col - from.col)) / 6} ${point.row + (side * (to.row - from.row)) / 6}`;
  const curves = points.slice(1).map((to, i) => `C${bend(at(i - 1), to, at(i), 1)} ${bend(at(i), at(i + 2), to, -1)} ${to.col} ${to.row}`);
  return `M${points[0].col} ${points[0].row}${curves.join('')}`;
}

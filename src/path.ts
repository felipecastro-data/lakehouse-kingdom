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

/** Straight pieces between two stops of the road. */
const PIECES = 10;

/** Where the levels of a region stand. A region with fewer levels skips some of the stops, but always uses both ends. */
export function levelStops(count: number): Tile[] {
  return Array.from({ length: count }, (_, i) => LEVEL_STOPS[Math.round((i * (LEVEL_STOPS.length - 1)) / Math.max(1, count - 1))]);
}

/** The road as a line of points. It bends smoothly through every stop (a Catmull-Rom curve). */
export function roadLine(stops: Tile[]): Tile[] {
  const isBeforeTurn = (stop: Tile) => LEVEL_STOPS.indexOf(stop) < 4;
  const turn = LEVEL_STOPS.includes(stops[0]) ? stops.findIndex((stop, i) => i > 0 && isBeforeTurn(stops[i - 1]) && !isBeforeTurn(stop)) : -1;
  const points = turn < 0 ? stops : stops.toSpliced(turn, 0, TURN);
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)];
  const curve = (a: number, b: number, c: number, d: number, part: number) => b + (part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)))) / 2;
  return [
    ...points.slice(1).flatMap((_, i) =>
      Array.from({ length: PIECES }, (_, piece) => {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        return { col: curve(a.col, b.col, c.col, d.col, piece / PIECES), row: curve(a.row, b.row, c.row, d.row, piece / PIECES) };
      }),
    ),
    points.at(-1)!,
  ];
}

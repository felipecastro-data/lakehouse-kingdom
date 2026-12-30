// The winding path of a region: where its levels are on the island, and the road between them.
import type { Tile } from './iso';

/** The seven levels and the boss, from the front of the island to the back. */
export const LEVEL_STOPS: Tile[] = [
  { col: 3.5, row: 8.5 },
  { col: 5.5, row: 7.2 },
  { col: 6.75, row: 5.15 },
  { col: 8.45, row: 3.65 },
  { col: 5.4, row: 0.6 },
  { col: 3.35, row: 2.35 },
  { col: 2.1, row: 4 },
  { col: 0.7, row: 5.7 },
];

/** Where the road turns back, between levels 4 and 5. */
const TURN: Tile = { col: 8, row: 1.3 };

/** The road as an SVG path in tiles. It bends smoothly through every stop (a Catmull-Rom curve). */
export function roadPath(): string {
  const points = [...LEVEL_STOPS.slice(0, 4), TURN, ...LEVEL_STOPS.slice(4)];
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)];
  const bend = (from: Tile, to: Tile, point: Tile, side: 1 | -1) =>
    `${point.col + (side * (to.col - from.col)) / 6} ${point.row + (side * (to.row - from.row)) / 6}`;
  const curves = points.slice(1).map((to, i) => `C${bend(at(i - 1), to, at(i), 1)} ${bend(at(i), at(i + 2), to, -1)} ${to.col} ${to.row}`);
  return `M${points[0].col} ${points[0].row}${curves.join('')}`;
}

// Keeps the signs of the wagons apart. In a queue the wagons stand closer together than their signs are wide.
import type { Point } from './iso';

export interface Sign {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** It stays where it is, and the others make room for it. */
  fixed: boolean;
}

/** Where a sign may go instead, in half widths to the side and heights up, the nearest place first. */
const PLACES = Array.from({ length: 15 }, (_, up) => Array.from({ length: 13 }, (_, i) => ({ side: i - 6, up })))
  .flat()
  .sort((a, b) => Math.hypot(a.side, a.up) - Math.hypot(b.side, b.up));

/** How far each sign moves so that none covers another. The nearest wagon keeps its sign in place, and those behind it hold theirs higher. */
export function spreadSigns(signs: Sign[]): Point[] {
  const taken = signs.filter(({ fixed }) => fixed);
  const shifts = signs.map((): Point => ({ x: 0, y: 0 }));
  const loose = [...signs.keys()].filter((i) => !signs[i].fixed).sort((a, b) => signs[b].bottom - signs[a].bottom);
  for (const i of loose) {
    const { left, right, top, bottom } = signs[i];
    for (const { side, up } of PLACES) {
      const x = (side * (right - left)) / 2;
      const y = 0 - up * (bottom - top);
      if (taken.some((other) => left + x < other.right && other.left < right + x && top + y < other.bottom && other.top < bottom + y)) continue;
      shifts[i] = { x, y };
      taken.push({ left: left + x, right: right + x, top: top + y, bottom: bottom + y, fixed: true });
      break;
    }
  }
  return shifts;
}

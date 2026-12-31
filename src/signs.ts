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

/**
 * How far each sign moves so that none covers another. The nearest wagon keeps its sign in place, and those behind it hold theirs higher.
 * With where they were on the last frame, a sign glides to its place, as long as it covers nothing on the way.
 */
export function spreadSigns(signs: Sign[], before?: Point[]): Point[] {
  const taken = signs.filter(({ fixed }) => fixed);
  const shifts = signs.map((): Point => ({ x: 0, y: 0 }));
  const loose = [...signs.keys()].filter((i) => !signs[i].fixed).sort((a, b) => signs[b].bottom - signs[a].bottom);
  for (const i of loose) {
    const { left, right, top, bottom } = signs[i];
    for (const { side, up } of PLACES) {
      const shift = { x: (side * (right - left)) / 2, y: 0 - up * (bottom - top) };
      const place = moved(signs[i], shift);
      if (taken.some((other) => covers(place, other))) continue;
      shifts[i] = shift;
      taken.push(place);
      break;
    }
  }
  if (!before) return shifts;

  const places = signs.map((sign, i) => moved(sign, shifts[i]));
  for (const i of loose) {
    const glide = { x: (before[i].x + shifts[i].x) / 2, y: (before[i].y + shifts[i].y) / 2 };
    const place = moved(signs[i], glide);
    if (places.some((other, j) => j !== i && covers(place, other))) continue;
    [shifts[i], places[i]] = [glide, place];
  }
  return shifts;
}

function moved({ left, right, top, bottom, fixed }: Sign, { x, y }: Point): Sign {
  return { left: left + x, right: right + x, top: top + y, bottom: bottom + y, fixed };
}

function covers(a: Sign, b: Sign): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

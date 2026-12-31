import { describe, expect, it } from 'vitest';
import { type Sign, spreadSigns } from './signs';

const sign = (x: number, y: number, fixed = false): Sign => ({ left: x - 15, right: x + 15, top: y - 8, bottom: y + 8, fixed });

function overlaps(signs: Sign[]): number {
  const shifts = spreadSigns(signs);
  const moved = signs.map((s, i) => ({ left: s.left + shifts[i].x, right: s.right + shifts[i].x, top: s.top + shifts[i].y, bottom: s.bottom + shifts[i].y }));
  return moved.flatMap((a, i) => moved.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length;
}

describe('spreadSigns', () => {
  it('leaves signs alone that have room', () => {
    expect(spreadSigns([sign(0, 0), sign(40, 0), sign(0, 20)])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]);
  });

  it('keeps the nearest sign in place and lifts the one behind it', () => {
    expect(spreadSigns([sign(4, -6), sign(0, 0)])).toEqual([{ x: 0, y: -16 }, { x: 0, y: 0 }]);
  });

  it('makes room for a sign that is fixed', () => {
    const [fixed, loose] = spreadSigns([sign(0, 0, true), sign(0, 5)]);
    expect(fixed).toEqual({ x: 0, y: 0 });
    expect(loose).not.toEqual({ x: 0, y: 0 });
  });

  it('separates a long queue, and wagons that all arrive at one point', () => {
    expect(overlaps(Array.from({ length: 10 }, (_, i) => sign(i * 9, i * 4.5)))).toBe(0);
    expect(overlaps(Array.from({ length: 21 }, () => sign(0, 0)))).toBe(0);
  });

  it('glides to a new place, but jumps when it would cover another sign on the way', () => {
    const start = { x: 0, y: -40 };
    expect(spreadSigns([sign(0, 0)], [start])).toEqual([{ x: 0, y: -20 }]);
    expect(spreadSigns([sign(0, 0), sign(0, -20, true)], [start, start])[0]).toEqual({ x: 0, y: 0 });
  });
});

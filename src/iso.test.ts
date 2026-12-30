import { describe, expect, it } from 'vitest';
import {
  BOARD_CENTER,
  BOARD_SIZE,
  GRID,
  MAX_SCALE,
  MIN_SCALE,
  type Point,
  type Size,
  WHOLE_BOARD,
  fitBetween,
  holdPoint,
  pointOnRoad,
  roadStops,
  sideStart,
  screenToWorld,
  tileToWorld,
  wheelZoom,
  worldToScreen,
} from './iso';

const LAPTOP: Size = { width: 1280, height: 720 };
const SCREENS: Size[] = [LAPTOP, { width: 2880, height: 1800 }, { width: 3440, height: 1440 }, { width: 900, height: 1200 }];

function expectSamePoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
}

describe('road', () => {
  it('fits on the board for every number of plots, with a straight leg between stops', () => {
    for (const plots of [1, 2, 3, 4, 5, 7]) {
      const leg = plots > 5 ? 2 : 3;
      const stops = roadStops(plots);
      expect(stops).toHaveLength(plots + 2);
      for (const { col, row } of stops) {
        expect(Math.min(col, row)).toBeGreaterThanOrEqual(0);
        expect(Math.max(col, row)).toBeLessThan(GRID);
      }
      for (let i = 1; i < stops.length; i++) {
        const [cols, rows] = [stops[i].col - stops[i - 1].col, stops[i - 1].row - stops[i].row];
        expect([cols, rows]).toEqual(i % 2 ? [leg, 0] : [0, leg]);
      }
    }
  });

  it('leaves room for side roads at every other plot', () => {
    for (const [plots, gates] of [[1, [0]], [4, [0, 2]], [7, [0, 4]]] as const) {
      const stops = roadStops(plots);
      for (const gate of gates) {
        const { col, row } = sideStart(stops, gate);
        expect(col).toBeLessThan(GRID);
        for (const stop of stops) expect(Math.hypot(stop.col - col, stop.row - row)).toBeGreaterThanOrEqual(plots > 5 ? 2 : 3);
      }
    }
  });

  it('measures distance in stops, up to the last one', () => {
    const stops = roadStops(4);
    expectSamePoint(pointOnRoad(stops, 0), tileToWorld(stops[0]));
    expectSamePoint(pointOnRoad(stops, 1.5), tileToWorld({ col: stops[1].col, row: stops[1].row - 1.5 }));
    expectSamePoint(pointOnRoad(stops, 5), tileToWorld(stops[5]));
  });
});

describe('view', () => {
  it('starts with the whole board on the screen, at any window size', () => {
    for (const screen of SCREENS) {
      const topLeft = worldToScreen({ x: -BOARD_SIZE.width / 2, y: BOARD_CENTER.y - BOARD_SIZE.height / 2 }, WHOLE_BOARD, screen);
      const bottomRight = worldToScreen({ x: BOARD_SIZE.width / 2, y: BOARD_CENTER.y + BOARD_SIZE.height / 2 }, WHOLE_BOARD, screen);
      expect(Math.min(topLeft.x, topLeft.y)).toBeGreaterThan(0);
      expect(bottomRight.x).toBeLessThan(screen.width);
      expect(bottomRight.y).toBeLessThan(screen.height);
    }
  });

  it('keeps the point under the mouse in place while zooming in', () => {
    const mouse = { x: 800, y: 300 };
    const before = screenToWorld(mouse, WHOLE_BOARD, LAPTOP);
    const view = holdPoint(before, mouse, 2.5, LAPTOP);
    expect(view.scale).toBe(2.5);
    expectSamePoint(screenToWorld(mouse, view, LAPTOP), before);
  });

  it('moves the board with the mouse while dragging', () => {
    const grabbed = screenToWorld({ x: 600, y: 350 }, WHOLE_BOARD, LAPTOP);
    const view = holdPoint(grabbed, { x: 700, y: 380 }, WHOLE_BOARD.scale, LAPTOP);
    expectSamePoint(worldToScreen(grabbed, view, LAPTOP), { x: 700, y: 380 });
  });

  it('stops zooming at both limits', () => {
    const middle = { x: LAPTOP.width / 2, y: LAPTOP.height / 2 };
    expect(holdPoint(BOARD_CENTER, middle, 0.1, LAPTOP).scale).toBe(MIN_SCALE);
    expect(holdPoint(BOARD_CENTER, middle, 99, LAPTOP).scale).toBe(MAX_SCALE);
  });

  it('fits a level between the messages, and no larger than asked', () => {
    const box = { left: -500, right: 480, top: -60, bottom: 520 };
    for (const screen of SCREENS) {
      const view = fitBetween(box, { top: 120, bottom: 40 }, 1.25, screen);
      const topLeft = worldToScreen({ x: box.left, y: box.top }, view, screen);
      const bottomRight = worldToScreen({ x: box.right, y: box.bottom }, view, screen);
      expect(topLeft.x).toBeGreaterThanOrEqual(-1e-6);
      expect(topLeft.y).toBeGreaterThanOrEqual(120 - 1e-6);
      expect(bottomRight.x).toBeLessThanOrEqual(screen.width + 1e-6);
      expect(bottomRight.y).toBeLessThanOrEqual(screen.height - 40 + 1e-6);
      expect(view.scale).toBeLessThanOrEqual(1.25);
    }
  });

  it('never lets the board be dragged off the screen', () => {
    for (const screen of SCREENS) {
      for (const scale of [1, 2, MAX_SCALE]) {
        for (const x of [-1e6, 0, 1e6]) {
          for (const y of [-1e6, 0, 1e6]) {
            const view = holdPoint(BOARD_CENTER, { x, y }, scale, screen);
            const left = worldToScreen({ x: -BOARD_SIZE.width / 2, y: 0 }, view, screen).x;
            const right = worldToScreen({ x: BOARD_SIZE.width / 2, y: 0 }, view, screen).x;
            const top = worldToScreen({ x: 0, y: BOARD_CENTER.y - BOARD_SIZE.height / 2 }, view, screen).y;
            const bottom = worldToScreen({ x: 0, y: BOARD_CENTER.y + BOARD_SIZE.height / 2 }, view, screen).y;
            expect(Math.min(right, screen.width) - Math.max(left, 0)).toBeGreaterThan(screen.width * 0.2);
            expect(Math.min(bottom, screen.height) - Math.max(top, 0)).toBeGreaterThan(screen.height * 0.2);
          }
        }
      }
    }
  });

  it('zooms in when scrolling up, out when scrolling down, and back to where it started', () => {
    expect(wheelZoom(-100, false)).toBeGreaterThan(1);
    expect(wheelZoom(100, false)).toBeLessThan(1);
    expect(wheelZoom(100, false) * wheelZoom(-100, false)).toBeCloseTo(1);
  });
});

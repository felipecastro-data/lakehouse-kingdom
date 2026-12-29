import { describe, expect, it } from 'vitest';
import {
  BOARD_CENTER,
  BOARD_SIZE,
  GRID,
  MAX_SCALE,
  type Point,
  type Size,
  TILE_H,
  TILE_W,
  type View,
  WHOLE_BOARD,
  holdPoint,
  pixelsPerUnit,
  screenToWorld,
  tileToWorld,
  wheelZoom,
  worldToTile,
} from './iso';

const LAPTOP: Size = { width: 1280, height: 720 };
const SCREENS: Size[] = [LAPTOP, { width: 2880, height: 1800 }, { width: 3440, height: 1440 }, { width: 900, height: 1200 }];

/** Where a world point is drawn on the screen: the reverse of screenToWorld. */
function worldToScreen(world: Point, view: View, screen: Size): Point {
  const zoom = pixelsPerUnit(view.scale, screen);
  return {
    x: screen.width / 2 + (world.x - view.center.x) * zoom,
    y: screen.height / 2 + (world.y - view.center.y) * zoom,
  };
}

function expectSamePoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
}

describe('tiles', () => {
  it('finds every tile again from its center and from just inside each corner', () => {
    for (let col = 0; col < GRID; col++) {
      for (let row = 0; row < GRID; row++) {
        const { x, y } = tileToWorld({ col, row });
        const nearCorners = [
          { x, y },
          { x: x + TILE_W * 0.49, y },
          { x: x - TILE_W * 0.49, y },
          { x, y: y + TILE_H * 0.49 },
          { x, y: y - TILE_H * 0.49 },
        ];
        for (const point of nearCorners) expect(worldToTile(point)).toEqual({ col, row });
      }
    }
  });

  it('moves to the next column or row when a tile edge is crossed', () => {
    const { x, y } = tileToWorld({ col: 4, row: 4 });
    // Halfway along the lower-right edge, one step inside and one step outside.
    expect(worldToTile({ x: x + TILE_W * 0.24, y: y + TILE_H * 0.24 })).toEqual({ col: 4, row: 4 });
    expect(worldToTile({ x: x + TILE_W * 0.26, y: y + TILE_H * 0.26 })).toEqual({ col: 5, row: 4 });
    expect(worldToTile({ x: x - TILE_W * 0.26, y: y + TILE_H * 0.26 })).toEqual({ col: 4, row: 5 });
  });

  it('finds no tile just past each side of the board', () => {
    for (const offBoard of [{ col: -1, row: 5 }, { col: GRID, row: 5 }, { col: 5, row: -1 }, { col: 5, row: GRID }]) {
      expect(worldToTile(tileToWorld(offBoard))).toBeUndefined();
    }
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
    expect(holdPoint(BOARD_CENTER, middle, 0.1, LAPTOP).scale).toBe(1);
    expect(holdPoint(BOARD_CENTER, middle, 99, LAPTOP).scale).toBe(MAX_SCALE);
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

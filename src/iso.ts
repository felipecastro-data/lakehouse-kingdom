// Grid and view math. Nothing here uses Phaser, so it is tested without a browser.

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Tile {
  col: number;
  row: number;
}

/** Tiles along each side of the board. */
export const GRID = 10;

/** Tile size in world units. Twice as wide as tall is the usual isometric ratio. */
export const TILE_W = 128;
export const TILE_H = 64;

export const BOARD_SIZE: Size = { width: GRID * TILE_W, height: GRID * TILE_H };
export const BOARD_CENTER: Point = { x: 0, y: ((GRID - 1) * TILE_H) / 2 };

/** The center of a tile. Columns run down to the right, rows run down to the left. */
export function tileToWorld({ col, row }: Tile): Point {
  return {
    x: ((col - row) * TILE_W) / 2,
    y: ((col + row) * TILE_H) / 2,
  };
}

/** The tile under a world point, or undefined when the point is off the board. */
export function worldToTile({ x, y }: Point): Tile | undefined {
  const col = Math.floor(y / TILE_H + x / TILE_W + 0.5);
  const row = Math.floor(y / TILE_H - x / TILE_W + 0.5);
  const onBoard = col >= 0 && col < GRID && row >= 0 && row < GRID;
  return onBoard ? { col, row } : undefined;
}

/** What the player sees. */
export interface View {
  /** The world point in the middle of the screen. */
  center: Point;
  /** 1 shows the whole board, MAX_SCALE is as close as it gets. */
  scale: number;
}

export const MAX_SCALE = 4;
export const WHOLE_BOARD: View = { center: BOARD_CENTER, scale: 1 };

/** Screen pixels per world unit. At scale 1 the board takes up 90% of the screen. */
export function pixelsPerUnit(scale: number, screen: Size): number {
  const fit = Math.min(screen.width / BOARD_SIZE.width, screen.height / BOARD_SIZE.height);
  return 0.9 * fit * scale;
}

export function screenToWorld(point: Point, view: View, screen: Size): Point {
  const zoom = pixelsPerUnit(view.scale, screen);
  return {
    x: view.center.x + (point.x - screen.width / 2) / zoom,
    y: view.center.y + (point.y - screen.height / 2) / zoom,
  };
}

/**
 * The view that keeps a world point under a screen point, such as the mouse.
 * Dragging and zooming are the same operation: a drag moves the screen point, a zoom changes the scale.
 */
export function holdPoint(world: Point, screenPoint: Point, scale: number, screen: Size): View {
  const newScale = clamp(scale, 1, MAX_SCALE);
  const zoom = pixelsPerUnit(newScale, screen);
  const halfWidth = screen.width / 2;
  const halfHeight = screen.height / 2;
  return {
    scale: newScale,
    center: {
      x: keepInSight(world.x - (screenPoint.x - halfWidth) / zoom, BOARD_CENTER.x, BOARD_SIZE.width / 2, halfWidth / zoom),
      y: keepInSight(world.y - (screenPoint.y - halfHeight) / zoom, BOARD_CENTER.y, BOARD_SIZE.height / 2, halfHeight / zoom),
    },
  };
}

/** Limits the view on one axis, so the board can't be dragged off the screen. */
function keepInSight(center: number, boardCenter: number, boardHalf: number, screenHalf: number): number {
  const room = Math.max(0, boardHalf - screenHalf) + screenHalf / 2;
  return clamp(center, boardCenter - room, boardCenter + room);
}

/** How much one wheel event zooms. Browsers report a trackpad pinch as a wheel event with much smaller steps. */
export function wheelZoom(deltaY: number, isPinch: boolean): number {
  return 2 ** (-deltaY * (isPinch ? 0.02 : 0.002));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

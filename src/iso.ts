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

/** Tiles between a spot and the nearest point of a line. */
export function distanceToLine(spot: Tile, from: Tile, to: Tile): number {
  const [cols, rows] = [to.col - from.col, to.row - from.row];
  const length = cols ** 2 + rows ** 2;
  const part = length && Math.min(1, Math.max(0, ((spot.col - from.col) * cols + (spot.row - from.row) * rows) / length));
  return Math.hypot(spot.col - from.col - cols * part, spot.row - from.row - rows * part);
}

/** A direction on the board, named after where it leads on the screen. The pictures of everything that moves have these names. */
export type Heading = 'se' | 'sw' | 'nw' | 'ne';

export function headingOf(from: Tile, to: Tile): Heading {
  if (Math.abs(to.col - from.col) >= Math.abs(to.row - from.row)) return to.col >= from.col ? 'se' : 'nw';
  return to.row > from.row ? 'sw' : 'ne';
}

/**
 * The stops of a level: the mine, its plots and the silver gate.
 * The road zigzags so it crosses the screen from left to right, which leaves room for the names.
 * Up to 5 plots fit with three tiles between them, and up to 7 with two.
 */
export function roadStops(plots: number): Tile[] {
  const leg = plots > 5 ? 2 : 3;
  const legs = plots + 1;
  const start = {
    col: Math.floor((GRID - 1 - Math.ceil(legs / 2) * leg) / 2),
    row: GRID - 1 - Math.floor((GRID - 1 - Math.floor(legs / 2) * leg) / 2),
  };
  return Array.from({ length: legs + 1 }, (_, i) => ({
    col: start.col + Math.ceil(i / 2) * leg,
    row: start.row - Math.floor(i / 2) * leg,
  }));
}

/** Where the side road to a plot starts. It comes from the lower right, where the main road leaves the odd plots free. */
export function sideStart(stops: Tile[], plot: number): Tile {
  const { col, row } = stops[plot + 1];
  return { col: col + stops[1].col - stops[0].col, row };
}

/** The world point at a distance along the road, measured in stops. */
export function pointOnRoad(stops: Tile[], distance: number): Point {
  const leg = Math.min(Math.floor(distance), stops.length - 2);
  const from = tileToWorld(stops[leg]);
  const to = tileToWorld(stops[leg + 1]);
  const part = distance - leg;
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
}

/** Tiles between the two lanes of a road and its middle. */
const LANE = 0.19;

/** The same for a wagon that keeps to one side. `length` is how many tiles this part of the road has. */
export function laneOnRoad(stops: Tile[], distance: number, lane: number): Point & { heading: Heading; length: number } {
  const leg = Math.min(Math.floor(distance), stops.length - 2);
  const [from, to] = [stops[leg], stops[leg + 1]];
  const heading = headingOf(from, to);
  const { x, y } = pointOnRoad(stops, distance);
  // The sides change where the road turns, so the lanes come together at every stop.
  const part = distance - leg;
  const apart = Math.min(1, Math.max(0, Math.min(part, 1 - part) / 0.2));
  const side = heading === 'se' || heading === 'nw' ? -1 : 1;
  return { x: x + (side * lane * LANE * apart * TILE_W) / 2, y: y + (lane * LANE * TILE_H) / 2, heading, length: Math.hypot(to.col - from.col, to.row - from.row) };
}

/** What the player sees. */
export interface View {
  /** The world point in the middle of the screen. */
  center: Point;
  /** 1 shows the whole board. */
  scale: number;
}

export const MIN_SCALE = 0.5;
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

export function worldToScreen(world: Point, view: View, screen: Size): Point {
  const zoom = pixelsPerUnit(view.scale, screen);
  return {
    x: screen.width / 2 + (world.x - view.center.x) * zoom,
    y: screen.height / 2 + (world.y - view.center.y) * zoom,
  };
}

/**
 * The view that keeps a world point under a screen point, such as the mouse.
 * Dragging and zooming are the same operation: a drag moves the screen point, a zoom changes the scale.
 */
export function holdPoint(world: Point, screenPoint: Point, scale: number, screen: Size): View {
  const newScale = clamp(scale, MIN_SCALE, MAX_SCALE);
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

/**
 * The view that shows a part of the world as large as fits, up to a scale, between two strips that messages use.
 * The strips are in screen pixels, like the screen.
 */
export function fitBetween(box: { left: number; right: number; top: number; bottom: number }, strips: { top: number; bottom: number }, maxScale: number, screen: Size): View {
  const unit = pixelsPerUnit(1, screen);
  const scale = clamp(Math.min(screen.width / (box.right - box.left), (screen.height - strips.top - strips.bottom) / (box.bottom - box.top)) / unit, MIN_SCALE, maxScale);
  return {
    scale,
    center: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 - (strips.top - strips.bottom) / 2 / (unit * scale) },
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

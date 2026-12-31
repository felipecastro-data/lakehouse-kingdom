// The dirt roads of the boards and the maps. They are half see-through, so that a road takes the color of the ground that it crosses.
import { TILE_H, TILE_W, type Tile, tileToWorld } from './iso';
import { random } from './scenery';

/** The part of the world that the picture of the roads shows. Its sides are powers of two, because the browser shrinks such pictures smoothly. */
export const ROAD_VIEW = { x: -660, y: -40, width: 1320, height: 660 };
export const ROAD_PICTURE = { width: 4096, height: 2048 };

/** From the trampled grass at the sides to the bare earth in the middle: half the width in tiles, and how ragged the side is. */
const LAYERS = [
  { half: 0.4, ragged: 0.07, color: '#5a3a1e', alpha: 0.34 },
  { half: 0.3, ragged: 0.05, color: '#a8743f', alpha: 0.68 },
];
/** Tiles between two corners of the ragged side. */
const STEP = 0.24;
/** The wheels of the two lanes, in tiles from the middle. */
const RUTS = [-0.17, -0.05, 0.05, 0.17];
const STONES = ['#8f8a86', '#b3ada6', '#77706c'];

export function drawRoads(canvas: HTMLCanvasElement, roads: Tile[][]): void {
  Object.assign(canvas, ROAD_PICTURE); // this also clears it
  const context = canvas.getContext('2d')!;
  const layer = document.createElement('canvas');
  Object.assign(layer, ROAD_PICTURE);
  const earth = layer.getContext('2d')!;
  const zoom = ROAD_PICTURE.width / ROAD_VIEW.width;
  const flat = [(TILE_W / 2) * zoom, (TILE_H / 2) * zoom, (-TILE_W / 2) * zoom, (TILE_H / 2) * zoom, -ROAD_VIEW.x * zoom, -ROAD_VIEW.y * zoom] as const;
  const lines = roads.map((road) => split(road));

  for (const { half, ragged, color, alpha } of LAYERS) {
    // Drawn solid on a sheet of its own, so that crossing roads don't become darker where they meet.
    earth.setTransform(1, 0, 0, 1, 0, 0);
    earth.globalCompositeOperation = 'source-over';
    earth.clearRect(0, 0, layer.width, layer.height);
    earth.setTransform(...flat);
    earth.fillStyle = color;
    for (const [i, line] of lines.entries()) {
      const chance = random(i + half);
      fill(earth, outline(line, half, () => (chance() - 0.5) * 2 * ragged));
      for (const end of [line[0], line.at(-1)!]) fill(earth, Array.from({ length: 9 }, (_, side) => around(end, half * (0.9 + chance() * 0.2), (side / 9) * 2 * Math.PI)));
    }
    if (half === LAYERS.at(-1)!.half) paintEarth(earth, lines);
    context.globalAlpha = alpha;
    context.drawImage(layer, 0, 0);
  }

  context.globalAlpha = 1;
  context.setTransform(zoom, 0, 0, zoom, -ROAD_VIEW.x * zoom, -ROAD_VIEW.y * zoom);
  for (const [i, line] of lines.entries()) paintStones(context, line, random(i + 50));
}

/** The facets and the ruts. They only cover the earth that is already there. */
function paintEarth(earth: CanvasRenderingContext2D, lines: Tile[][]): void {
  earth.globalCompositeOperation = 'source-atop';
  for (const [i, line] of lines.entries()) {
    const chance = random(i + 9);
    for (const at of along(line, 0.13)) {
      const middle = { col: at.col + (chance() - 0.5) * 0.6, row: at.row + (chance() - 0.5) * 0.6 };
      const turn = chance() * 6;
      earth.fillStyle = chance() < 0.5 ? '#ffe2ae30' : '#5a34182a';
      fill(earth, [0, 2.1, 4.2].map((corner) => around(middle, 0.1 + chance() * 0.14, turn + corner)));
    }
    for (const rut of RUTS) {
      earth.strokeStyle = '#5f391a';
      earth.globalAlpha = 0.38;
      earth.lineWidth = 0.035;
      earth.lineJoin = 'round';
      // Broken here and there, where the ground was too hard.
      for (let start = 0; start < line.length - 1; ) {
        const end = Math.min(line.length, start + 3 + Math.floor(chance() * 7));
        earth.beginPath();
        for (const side of line.slice(start, end).map((_, at) => aside(line, start + at, rut + (chance() - 0.5) * 0.015))) earth.lineTo(side.col, side.row);
        earth.stroke();
        start = end - 1 + Math.floor(chance() * 2);
      }
    }
    earth.globalAlpha = 1;
  }
}

/** Stones along both sides, with a light and a dark face like the rocks of the board. */
function paintStones(context: CanvasRenderingContext2D, line: Tile[], chance: () => number): void {
  for (let i = 1; i < line.length - 1; i++) {
    if (chance() < 0.45) continue;
    const { x, y } = tileToWorld(aside(line, i, (chance() < 0.5 ? -1 : 1) * (0.27 + chance() * 0.13)));
    const size = 1.8 + chance() * 2.6;
    const face = (color: string, corners: number[][]) => {
      context.fillStyle = color;
      context.beginPath();
      for (const [right, up] of corners) context.lineTo(x + right * size, y - up * size);
      context.fill();
    };
    face('#2b1d1240', [[-0.9, 0], [1.9, -0.7], [1.6, 0.2], [0, 0.4]]);
    face(STONES[Math.floor(chance() * STONES.length)], [[-1.1, -0.1], [-0.7, 0.8], [0.3, 1.1], [1.1, 0.4], [1, -0.3], [0, -0.5]]);
    face('#ffffff45', [[-0.7, 0.8], [0.3, 1.1], [1.1, 0.4], [0, 0.35]]);
  }
}

/** The road with a point every STEP. */
function split(road: Tile[]): Tile[] {
  return [road[0], ...along(road, STEP), road.at(-1)!];
}

function along(road: Tile[], step: number): Tile[] {
  return road.slice(1).flatMap((to, i) => {
    const from = road[i];
    const count = Math.max(1, Math.round(Math.hypot(to.col - from.col, to.row - from.row) / step));
    return Array.from({ length: count }, (_, part) => ({ col: from.col + ((to.col - from.col) * part) / count, row: from.row + ((to.row - from.row) * part) / count }));
  });
}

/** A point beside the road. */
function aside(line: Tile[], i: number, far: number): Tile {
  const [from, to] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
  const length = Math.hypot(to.col - from.col, to.row - from.row) || 1;
  return { col: line[i].col - ((to.row - from.row) / length) * far, row: line[i].row + ((to.col - from.col) / length) * far };
}

function outline(line: Tile[], half: number, ragged: () => number): Tile[] {
  return [...line.map((_, i) => aside(line, i, half + ragged())), ...line.map((_, i) => aside(line, i, -half - ragged())).reverse()];
}

function around({ col, row }: Tile, far: number, turn: number): Tile {
  return { col: col + Math.cos(turn) * far, row: row + Math.sin(turn) * far };
}

function fill(context: CanvasRenderingContext2D, corners: Tile[]): void {
  context.beginPath();
  for (const { col, row } of corners) context.lineTo(col, row);
  context.fill();
}

import Phaser from 'phaser';
import {
  BOARD_CENTER,
  BOARD_SIZE,
  GRID,
  type Point,
  type Size,
  TILE_H,
  TILE_W,
  type Tile,
  type View,
  WHOLE_BOARD,
  holdPoint,
  pixelsPerUnit,
  pointOnRoad,
  screenToWorld,
  tileToWorld,
  wheelZoom,
  worldToScreen,
} from './iso';
import type { Crystal } from './playback';
import type { Op } from './simulation';

const GRASS = [0x7fb069, 0x74a55f];
const EARTH_LEFT = 0x8a5a3c;
const EARTH_RIGHT = 0x6e4630;
const EARTH_DEPTH = 28;
const ROAD = 0xdcc28f;
const ROAD_EDGE = 0xb99a65;

/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;
/** How close a click must be to a crystal, in world units. */
const CRYSTAL_REACH = 24;

/** How a crystal looks. Damage changes its shape as well as its color. */
export type Look = 'whole' | 'broken' | 'lost' | 'wrong';

/**
 * The size of the board area in real screen pixels: a Retina display has two for every CSS pixel.
 * Phaser has no setting for this. Drawing at this size and letting it shrink the canvas keeps it sharp.
 */
export function boardPixels(): Size {
  const board = document.getElementById('game')!;
  // At least 1, because a hidden browser pane can report a size of 0.
  return {
    width: Math.max(1, Math.round(board.clientWidth * window.devicePixelRatio)),
    height: Math.max(1, Math.round(board.clientHeight * window.devicePixelRatio)),
  };
}

interface CrystalSprite {
  body: Phaser.GameObjects.Container;
  gem: Phaser.GameObjects.Graphics;
  look?: string;
}

/** The isometric board: it draws the road, the buildings and the crystals it is given. */
export class BoardScene extends Phaser.Scene {
  /** Called on every frame, with the milliseconds since the last one. */
  onFrame: (delta: number) => void = () => {};
  /** Called when the board has moved, so the page can move its labels too. */
  onView: () => void = () => {};
  onCrystalClick: (id: number) => void = () => {};

  private view: View = WHOLE_BOARD;
  /** The world point the mouse is holding during a drag. */
  private grabbed?: Point;
  private dragged = false;
  private stops: Tile[] = [];
  private scenery: Phaser.GameObjects.GameObject[] = [];
  private buildings: Phaser.GameObjects.Graphics[] = [];
  private crystals = new Map<number, CrystalSprite>();
  private ready: () => void;

  constructor(ready: () => void) {
    super('board');
    this.ready = ready;
  }

  create(): void {
    this.drawBoard();
    this.show(this.view);

    const { POINTER_DOWN, POINTER_MOVE, POINTER_UP, POINTER_UP_OUTSIDE, POINTER_WHEEL } = Phaser.Input.Events;

    this.input.on(POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown()) return;
      this.grabbed = screenToWorld(pointer, this.view, this.scale);
      this.dragged = false;
    });

    this.input.on(POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      // The browser can swallow a mouse release, for example when a menu opens, so check the button too.
      if (this.grabbed && pointer.leftButtonDown()) {
        this.dragged ||= pointer.getDistance() > CLICK_DISTANCE * window.devicePixelRatio;
        this.show(holdPoint(this.grabbed, pointer, this.view.scale, this.scale));
      }
      this.game.canvas.style.cursor = this.crystalUnder(pointer) === undefined ? '' : 'pointer';
    });

    this.input.on(POINTER_UP, (pointer: Phaser.Input.Pointer) => {
      const id = this.grabbed && !this.dragged ? this.crystalUnder(pointer) : undefined;
      this.grabbed = undefined;
      if (id !== undefined) this.onCrystalClick(id);
    });

    this.input.on(POINTER_UP_OUTSIDE, () => {
      this.grabbed = undefined;
    });

    this.input.on(POINTER_WHEEL, (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
      this.zoomAt(pointer, wheelZoom(deltaY, (pointer.event as WheelEvent).ctrlKey));
    });

    this.listenForSafariPinch();
    this.ready();
  }

  update(_time: number, delta: number): void {
    // Follows the board area: resizing, browser zoom, or moving to a screen with a different pixel density.
    const { width, height } = boardPixels();
    if (width !== this.scale.width || height !== this.scale.height) {
      this.scale.setGameSize(width, height);
      this.scale.refresh(); // measures the board area again, which Phaser only does by itself when the window changes
      this.show(holdPoint(this.view.center, { x: width / 2, y: height / 2 }, this.view.scale, this.scale));
    }
    this.onFrame(delta);
  }

  /** Where a stop on the road is, in CSS pixels from the board's top left corner. */
  stopOnPage(stop: number): Point {
    const { x, y } = worldToScreen(tileToWorld(this.stops[stop]), this.view, this.scale);
    return { x: x / window.devicePixelRatio, y: y / window.devicePixelRatio };
  }

  /** CSS pixels per world unit. */
  pageZoom(): number {
    return pixelsPerUnit(this.view.scale, this.scale) / window.devicePixelRatio;
  }

  /** Draws the road for a round, with the mine at one end and the silver store at the other. */
  setRoad(stops: Tile[]): void {
    this.stops = stops;
    for (const item of this.scenery) item.destroy();
    this.scenery = [this.drawRoad(), this.drawMine(tileToWorld(stops[0])), this.drawStore(tileToWorld(stops.at(-1)!)), ...this.drawTrees()];
    // Starts close enough to fill the screen with the road, and a little low to leave room for messages above it.
    const roadWidth = tileToWorld(stops.at(-1)!).x - tileToWorld(stops[0]).x;
    this.show({ center: down(BOARD_CENTER, -50), scale: Math.max(1, BOARD_SIZE.width / (roadWidth + 200)) });
  }

  /** One operation per plot, or null for an empty plot. */
  setBuildings(ops: (Op | null)[]): void {
    for (const building of this.buildings) building.destroy();
    this.buildings = ops.map((op, i) => {
      const at = tileToWorld(this.stops[i + 1]);
      return op ? this.drawStation(at, op) : this.drawEmptyPlot(at);
    });
  }

  setCrystals(crystals: (Crystal & { look: Look })[]): void {
    const present = new Set(crystals.map(({ row }) => row.id));
    for (const [id, { body }] of this.crystals) {
      if (present.has(id)) continue;
      body.destroy();
      this.crystals.delete(id);
    }
    for (const crystal of crystals) {
      const { id } = crystal.row;
      const sprite = this.crystals.get(id) ?? this.addCrystal(id);
      const { x, y } = this.crystalPoint(crystal);
      const waste = crystal.state === 'dropped';
      sprite.body.setPosition(x, y).setDepth(y + 20).setScale(waste ? 0.75 : 0.88).setAlpha(waste && crystal.look !== 'lost' ? 0.6 : 1);
      const look = `${crystal.look} ${crystal.state === 'refused' || crystal.state === 'error'}`;
      if (look !== sprite.look) drawGem(sprite.gem, crystal.look, crystal.state === 'refused' || crystal.state === 'error');
      sprite.look = look;
    }
  }

  private crystalPoint({ state, distance, pile }: Crystal): Point {
    const { x, y } = pointOnRoad(this.stops, distance);
    // Dropped crystals lie behind the station, so its name below stays readable.
    if (state === 'dropped') return { x: x - 62 + (pile % 5) * 31, y: y - 92 - Math.floor(pile / 5) * 34 };
    if (state === 'accepted') return { x: x - 72 + (pile % 5) * 36, y: y - 112 - Math.floor(pile / 5) * 36 };
    if (state === 'error') return { x, y: y - 92 };
    // Two lanes, so ten crystals fit on one stretch of road.
    return { x, y: y + (pile % 2 ? 11 : -11) };
  }

  private crystalUnder(pointer: Phaser.Input.Pointer): number | undefined {
    const point = screenToWorld(pointer, this.view, this.scale);
    let nearest: number | undefined;
    let reach = CRYSTAL_REACH;
    for (const [id, { body }] of this.crystals) {
      const distance = Math.hypot(body.x - point.x, body.y - 12 - point.y);
      if (distance < reach) [nearest, reach] = [id, distance];
    }
    return nearest;
  }

  private addCrystal(id: number): CrystalSprite {
    const gem = this.add.graphics();
    const label = this.add
      .text(0, -13, String(id), { fontFamily: 'system-ui, sans-serif', fontSize: '48px', fontStyle: 'bold', color: '#10273a' })
      .setOrigin(0.5)
      .setScale(0.27); // drawn large and shrunk, so it stays sharp when zoomed in
    const sprite: CrystalSprite = { body: this.add.container(0, 0, [gem, label]), gem };
    this.crystals.set(id, sprite);
    return sprite;
  }

  private show(view: View): void {
    this.view = view;
    this.cameras.main.setZoom(pixelsPerUnit(view.scale, this.scale)).centerOn(view.center.x, view.center.y);
    this.onView();
  }

  private zoomAt(pointer: Phaser.Input.Pointer, factor: number): void {
    const world = screenToWorld(pointer, this.view, this.scale);
    this.show(holdPoint(world, pointer, this.view.scale * factor, this.scale));
  }

  /** Safari reports a trackpad pinch with its own gesture events, not as wheel events. */
  private listenForSafariPinch(): void {
    let lastScale = 1;
    this.game.canvas.addEventListener('gesturestart', (event) => {
      event.preventDefault();
      lastScale = 1;
    });
    this.game.canvas.addEventListener('gesturechange', (event) => {
      event.preventDefault();
      const { scale } = event as Event & { scale: number };
      this.zoomAt(this.input.mousePointer, scale / lastScale);
      lastScale = scale;
    });
  }

  // Everything below is placeholder art, made of simple shapes until Phase 2.

  private drawBoard(): void {
    const board = this.add.graphics().setDepth(-1000);
    const left = { x: BOARD_CENTER.x - BOARD_SIZE.width / 2, y: BOARD_CENTER.y };
    const right = { x: BOARD_CENTER.x + BOARD_SIZE.width / 2, y: BOARD_CENTER.y };
    const front = { x: BOARD_CENTER.x, y: BOARD_CENTER.y + BOARD_SIZE.height / 2 };
    fill(board, EARTH_LEFT, [left, front, down(front, EARTH_DEPTH), down(left, EARTH_DEPTH)]);
    fill(board, EARTH_RIGHT, [front, right, down(right, EARTH_DEPTH), down(front, EARTH_DEPTH)]);
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) fill(board, GRASS[(row + col) % 2], diamond(tileToWorld({ col, row }), 1));
    }
  }

  private drawRoad(): Phaser.GameObjects.Graphics {
    const road = this.add.graphics().setDepth(-900);
    for (const [color, half] of [[ROAD_EDGE, 0.33], [ROAD, 0.27]]) {
      for (let i = 1; i < this.stops.length; i++) {
        const cols = [this.stops[i - 1].col, this.stops[i].col].sort((a, b) => a - b);
        const rows = [this.stops[i - 1].row, this.stops[i].row].sort((a, b) => a - b);
        fill(road, color, [
          tileToWorld({ col: cols[0] - half, row: rows[0] - half }),
          tileToWorld({ col: cols[1] + half, row: rows[0] - half }),
          tileToWorld({ col: cols[1] + half, row: rows[1] + half }),
          tileToWorld({ col: cols[0] - half, row: rows[1] + half }),
        ]);
      }
    }
    return road;
  }

  private drawEmptyPlot(at: Point): Phaser.GameObjects.Graphics {
    const plot = this.add.graphics().setDepth(at.y - 40);
    fill(plot, 0xc9ab74, diamond(at, 1.15));
    plot.lineStyle(4, 0xfff3d1).strokePoints(vectors(diamond(at, 1)), false, true);
    return plot;
  }

  private drawStation(at: Point, op: Op): Phaser.GameObjects.Graphics {
    const station = this.add.graphics().setDepth(at.y);
    fill(station, 0xa58a5e, diamond(at, 1.15));
    switch (op.type) {
      case 'cast': // a forge
        box(station, at, 0.72, 40, 0xb9a48c);
        roof(station, down(at, -40), 0.84, 30, op.strict ? 0xb23a48 : 0xe07a3f);
        box(station, { x: at.x + 20, y: at.y - 42 }, 0.16, 34, 0x7d6a5b);
        fill(station, 0xffc857, [{ x: at.x - 30, y: at.y - 4 }, { x: at.x - 16, y: at.y + 3 }, { x: at.x - 16, y: at.y - 17 }, { x: at.x - 30, y: at.y - 24 }]);
        break;
      case 'fill_null': // a tent
        roof(station, at, 0.95, 62, 0x9b5de5);
        break;
      default: // an inspection tower
        box(station, at, 0.5, 62, 0xc4c7cf);
        box(station, down(at, -62), 0.62, 10, 0xaeb2bd);
        roof(station, down(at, -72), 0.6, 26, op.type === 'not_equal' ? 0x2a9d8f : op.column ? 0x3d7dd8 : 0x27476e);
        fill(station, 0x27303f, [{ x: at.x - 21, y: at.y - 2 }, { x: at.x - 10, y: at.y + 4 }, { x: at.x - 10, y: at.y - 17 }, { x: at.x - 21, y: at.y - 23 }]);
    }
    return station;
  }

  private drawMine(at: Point): Phaser.GameObjects.Graphics {
    const mine = this.add.graphics().setDepth(at.y);
    fill(mine, 0x6d7480, [{ x: at.x - 72, y: at.y + 6 }, { x: at.x - 52, y: at.y - 46 }, { x: at.x - 14, y: at.y - 78 }, { x: at.x + 6, y: at.y - 40 }, { x: at.x, y: at.y + 34 }]);
    fill(mine, 0x565c68, [{ x: at.x - 14, y: at.y - 78 }, { x: at.x + 34, y: at.y - 50 }, { x: at.x + 62, y: at.y + 4 }, { x: at.x, y: at.y + 34 }, { x: at.x + 6, y: at.y - 40 }]);
    fill(mine, 0x1c1f27, [{ x: at.x + 10, y: at.y + 28 }, { x: at.x + 12, y: at.y - 8 }, { x: at.x + 26, y: at.y - 24 }, { x: at.x + 42, y: at.y - 20 }, { x: at.x + 46, y: at.y + 12 }]);
    fill(mine, 0xcd7f32, [{ x: at.x - 44, y: at.y - 14 }, { x: at.x - 34, y: at.y - 30 }, { x: at.x - 24, y: at.y - 14 }, { x: at.x - 34, y: at.y - 2 }]);
    fill(mine, 0xcd7f32, [{ x: at.x - 18, y: at.y - 44 }, { x: at.x - 11, y: at.y - 56 }, { x: at.x - 4, y: at.y - 44 }, { x: at.x - 11, y: at.y - 35 }]);
    return mine;
  }

  private drawStore(at: Point): Phaser.GameObjects.Graphics {
    const store = this.add.graphics().setDepth(at.y);
    fill(store, 0xa9adb6, diamond(at, 1.3));
    box(store, at, 0.95, 50, 0xd9dde5);
    roof(store, down(at, -50), 1.08, 40, 0xb8c4d6);
    fill(store, 0x3b4658, [{ x: at.x - 44, y: at.y + 9 }, { x: at.x - 18, y: at.y + 22 }, { x: at.x - 18, y: at.y - 14 }, { x: at.x - 44, y: at.y - 27 }]);
    return store;
  }

  private drawTrees(): Phaser.GameObjects.Graphics[] {
    const spots = [[0, 0], [1, 1], [3, 0], [0, 3], [2, 3], [1, 5], [4, 1], [9, 9], [8, 8], [9, 6], [7, 9], [5, 9], [8, 6]];
    return spots.map(([col, row]) => {
      const at = tileToWorld({ col, row });
      const tree = this.add.graphics().setDepth(at.y);
      box(tree, at, 0.12, 16, 0x7a5236);
      roof(tree, down(at, -14), 0.5, 44, 0x3f7d4e);
      roof(tree, down(at, -36), 0.38, 36, 0x4c9160);
      return tree;
    });
  }
}

function drawGem(gem: Phaser.GameObjects.Graphics, look: Look, marked: boolean): void {
  const color = { whole: 0x6fe3f5, broken: 0xffb15c, lost: 0x6fe3f5, wrong: 0xc59bff }[look];
  gem.clear();
  gem.fillStyle(0x000000, 0.22).fillEllipse(0, 4, 30, 12);
  gem.fillStyle(color, 0.28).fillCircle(0, -12, 23);
  // A broken crystal has a bite out of its top, so it reads without color.
  const outline: Point[] =
    look === 'broken'
      ? [{ x: -16, y: -19 }, { x: -9, y: -30 }, { x: -3, y: -21 }, { x: 4, y: -25 }, { x: 16, y: -19 }, { x: 13, y: -3 }, { x: 0, y: 4 }, { x: -13, y: -3 }]
      : [{ x: 0, y: -31 }, { x: 16, y: -21 }, { x: 16, y: -5 }, { x: 0, y: 4 }, { x: -16, y: -5 }, { x: -16, y: -21 }];
  fill(gem, color, outline);
  gem.lineStyle(2.5, look === 'broken' ? 0x9c3d10 : 0xffffff).strokePoints(vectors(outline), false, true);
  if (marked || look === 'lost') {
    gem.lineStyle(5, 0xe63946).beginPath().moveTo(10, -36).lineTo(22, -24).moveTo(22, -36).lineTo(10, -24).strokePath();
  }
}

/** A block with a diamond base. `size` is in tiles. */
function box(g: Phaser.GameObjects.Graphics, at: Point, size: number, height: number, color: number): void {
  const [, right, front, left] = diamond(at, size);
  fill(g, color, [left, front, down(front, -height), down(left, -height)]);
  fill(g, darker(color, 0.78), [front, right, down(right, -height), down(front, -height)]);
  fill(g, darker(color, 1.1), diamond(down(at, -height), size));
}

function roof(g: Phaser.GameObjects.Graphics, at: Point, size: number, height: number, color: number): void {
  const [, right, front, left] = diamond(at, size);
  const top = down(at, -height);
  fill(g, color, [left, front, top]);
  fill(g, darker(color, 0.75), [front, right, top]);
}

function fill(g: Phaser.GameObjects.Graphics, color: number, points: Point[]): void {
  g.fillStyle(color).fillPoints(vectors(points), true);
}

function vectors(points: Point[]): Phaser.Math.Vector2[] {
  return points.map(({ x, y }) => new Phaser.Math.Vector2(x, y));
}

function down({ x, y }: Point, distance: number): Point {
  return { x, y: y + distance };
}

function darker(color: number, factor: number): number {
  const channel = (shift: number) => Math.min(255, Math.round(((color >> shift) & 255) * factor)) << shift;
  return channel(16) | channel(8) | channel(0);
}

/** Top, right, bottom and left corners. */
function diamond({ x, y }: Point, size: number): Point[] {
  const w = (TILE_W / 2) * size;
  const h = (TILE_H / 2) * size;
  return [{ x, y: y - h }, { x: x + w, y }, { x, y: y + h }, { x: x - w, y }];
}

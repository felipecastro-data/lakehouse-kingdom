import Phaser from 'phaser';
import {
  BOARD_CENTER,
  BOARD_SIZE,
  GRID,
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

const GRASS = [0x7fb069, 0x74a55f];
const EARTH_LEFT = 0x8a5a3c;
const EARTH_RIGHT = 0x6e4630;
const EARTH_DEPTH = 28;

/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;

/**
 * The window size in real screen pixels: a Retina display has two for every CSS pixel.
 * Phaser has no setting for this. Drawing at this size and letting it shrink the canvas to the window keeps it sharp.
 */
export function windowPixels(): Size {
  // At least 1, because a hidden browser pane can report a size of 0.
  return {
    width: Math.max(1, Math.round(window.innerWidth * window.devicePixelRatio)),
    height: Math.max(1, Math.round(window.innerHeight * window.devicePixelRatio)),
  };
}

/** One isometric board to pan, zoom and click. */
export class GridScene extends Phaser.Scene {
  private view: View = WHOLE_BOARD;
  /** The world point the mouse is holding during a drag. */
  private grabbed?: Point;
  private dragged = false;
  private hoverMark!: Phaser.GameObjects.Graphics;
  private selectedMark!: Phaser.GameObjects.Graphics;

  create(): void {
    this.drawBoard();
    this.hoverMark = this.addTileMark(0xffffff, 0.25, 2);
    this.selectedMark = this.addTileMark(0xffd166, 0.45, 5);
    this.show(this.view);

    const { POINTER_DOWN, POINTER_MOVE, POINTER_UP, POINTER_UP_OUTSIDE, POINTER_WHEEL, GAME_OUT } = Phaser.Input.Events;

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
      this.markTileUnder(pointer, this.hoverMark);
    });

    this.input.on(POINTER_UP, (pointer: Phaser.Input.Pointer) => {
      if (this.grabbed && !this.dragged) this.markTileUnder(pointer, this.selectedMark);
      this.grabbed = undefined;
    });

    this.input.on(POINTER_UP_OUTSIDE, () => {
      this.grabbed = undefined;
    });

    this.input.on(GAME_OUT, () => this.hoverMark.setVisible(false));

    this.input.on(POINTER_WHEEL, (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
      this.zoomAt(pointer, wheelZoom(deltaY, (pointer.event as WheelEvent).ctrlKey));
    });

    this.listenForSafariPinch();
  }

  /** Follows the window: resizing, browser zoom, or moving to a screen with a different pixel density. */
  update(): void {
    const { width, height } = windowPixels();
    if (width === this.scale.width && height === this.scale.height) return;
    this.scale.setGameSize(width, height);
    this.show(holdPoint(this.view.center, { x: width / 2, y: height / 2 }, this.view.scale, this.scale));
  }

  private show(view: View): void {
    this.view = view;
    this.cameras.main.setZoom(pixelsPerUnit(view.scale, this.scale)).centerOn(view.center.x, view.center.y);
  }

  private zoomAt(pointer: Phaser.Input.Pointer, factor: number): void {
    const world = screenToWorld(pointer, this.view, this.scale);
    this.show(holdPoint(world, pointer, this.view.scale * factor, this.scale));
    this.markTileUnder(pointer, this.hoverMark);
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

  private markTileUnder(pointer: Phaser.Input.Pointer, mark: Phaser.GameObjects.Graphics): void {
    const tile = worldToTile(screenToWorld(pointer, this.view, this.scale));
    mark.setVisible(tile !== undefined);
    if (tile) {
      const { x, y } = tileToWorld(tile);
      mark.setPosition(x, y);
    }
  }

  private addTileMark(color: number, fillAlpha: number, lineWidth: number): Phaser.GameObjects.Graphics {
    return this.add
      .graphics()
      .fillStyle(color, fillAlpha)
      .fillPoints(diamond({ x: 0, y: 0 }), true)
      .lineStyle(lineWidth, color)
      .strokePoints(diamond({ x: 0, y: 0 }), false, true) // closePath, so all four corners are joined
      .setVisible(false);
  }

  /** Placeholder art: a checkered board on a slab of earth. */
  private drawBoard(): void {
    const board = this.add.graphics();

    const left = { x: BOARD_CENTER.x - BOARD_SIZE.width / 2, y: BOARD_CENTER.y };
    const right = { x: BOARD_CENTER.x + BOARD_SIZE.width / 2, y: BOARD_CENTER.y };
    const front = { x: BOARD_CENTER.x, y: BOARD_CENTER.y + BOARD_SIZE.height / 2 };
    board.fillStyle(EARTH_LEFT).fillPoints(side(left, front), true);
    board.fillStyle(EARTH_RIGHT).fillPoints(side(front, right), true);

    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        board.fillStyle(GRASS[(row + col) % 2]).fillPoints(diamond(tileToWorld({ col, row })), true);
      }
    }
  }
}

function diamond({ x, y }: Point): Phaser.Math.Vector2[] {
  return [
    new Phaser.Math.Vector2(x, y - TILE_H / 2),
    new Phaser.Math.Vector2(x + TILE_W / 2, y),
    new Phaser.Math.Vector2(x, y + TILE_H / 2),
    new Phaser.Math.Vector2(x - TILE_W / 2, y),
  ];
}

function side(from: Point, to: Point): Phaser.Math.Vector2[] {
  return [
    new Phaser.Math.Vector2(from.x, from.y),
    new Phaser.Math.Vector2(to.x, to.y),
    new Phaser.Math.Vector2(to.x, to.y + EARTH_DEPTH),
    new Phaser.Math.Vector2(from.x, from.y + EARTH_DEPTH),
  ];
}

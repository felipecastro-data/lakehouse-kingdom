import Phaser from 'phaser';
import { type Art, type LifeArt, type NatureArt, SHEETS } from './art';
import {
  BOARD_CENTER,
  TILE_H,
  TILE_W,
  type Heading,
  type Point,
  type Size,
  type Tile,
  type View,
  WHOLE_BOARD,
  fitBetween,
  holdPoint,
  laneOnRoad,
  pixelsPerUnit,
  pointOnRoad,
  screenToWorld,
  sideStart,
  tileToWorld,
  wheelZoom,
  worldToScreen,
} from './iso';
import type { GoldObject } from './gold';
import type { Wagon, Look } from './playback';
import type { Action } from './quality';
import { ROAD_PICTURE, ROAD_VIEW, drawRoads } from './road';
import { sceneryFor } from './scenery';
import { type Sign, spreadSigns } from './signs';
import type { Input, Op, Row } from './simulation';
import { type Villagers, spotsOf, villagersAt, villagersFor } from './villagers';

const spritesData = SHEETS.sprites.data;
const lifeData = SHEETS.life.data;

/** The board of every region, by file name. Only the ones that the player visits are loaded. */
const BOARDS = import.meta.glob<string>('./assets/*-board.webp', { eager: true, query: '?url', import: 'default' });

/** The board image: pixels per world unit, and where tile (0, 0) is in it. Both are set in art/render.py. */
const BOARD_IMAGE = { density: 2, x: 660, y: 160 };

/** A pile grows from the middle to both sides. */
const FROM_MIDDLE = [0, 1, -1, 2, -2];

/** CSS pixels at the top of the board that stay free of buildings, because messages appear there. */
const MESSAGE_STRIP = 118;
/** The same at the bottom, where cases and counters show the time of day. */
const CLOCK_STRIP = 38;
/** The same in a tuning round, which shows its workers there. */
const WORKERS_STRIP = 104;
/** Tiles between a wagon and its horse, and the room that a horse and wagon need in front of the next one. */
const HARNESS = 0.4;
const TEAM = 0.75;
/** Steps of a trotting horse per tile, and the pictures of one round. */
const STEPS_PER_TILE = 7;
const TROT = [0, 1, 0, 3] as const;

/** World units that move a case to the left, away from the legend in the lower right corner. */
const LEGEND = 215;
/** CSS pixels for the open legend of the other builder rounds, which is one row at the bottom. */
const LEGEND_STRIP = 74;
/** World units that a pile of goods takes above a building, and a name below it. */
const PILE = 45;
const NAME = 95;

/** Tiles around a building where a wagon passes behind it, also in front of its door, so that it doesn't jump to the front halfway. */
const DOORWAY = 1.3;
/** Above the roads, and below everything that stands or moves. */
const SHADOWS = -800;
/** How high above its middle a building holds a pile when the space above its roof is taken, in world units. */
const LOW_PILE = 70;

/** Signs are drawn over the wagons and the buildings, and under the sparks. */
const SIGNS = 2500;

/** The text on a sign: its height in world units, and the CSS pixels that it needs to stay readable when the board is small. */
const SIGN_TEXT = 11.5;
const READABLE = 8.5;

const HOP_MS = 420;
/** Wagons that arrive together hop one after the other. */
const HOP_GAP_MS = 80;

/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;
/** How close a click must be to a wagon, in world units. */
const WAGON_REACH = 24;

/** Something worth a sound, for the page to play. `order` counts wagons that arrive together. */
export type Happening = 'worked' | 'broke' | 'dropped' | 'lost' | 'failed' | 'accepted' | 'refused';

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

interface WagonSprite {
  body: Phaser.GameObjects.Container;
  cart: Phaser.GameObjects.Image;
  horse: Phaser.GameObjects.Image;
  /** What it carries. In a pile only this and the sign are left. */
  goods: Phaser.GameObjects.Image;
  /** The sign above it, which is drawn over all wagons: a board with the row's number, the mark for what is wrong with it, and the dots. */
  plate: Phaser.GameObjects.Container;
  sign: Phaser.GameObjects.Image;
  /** Holds the sign when it stands away from its wagon, because another sign is in the way. */
  pole: Phaser.GameObjects.Rectangle;
  /** How far that is, in world units. */
  shift: Point;
  mark: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  heading?: Heading;
  /** One dot per item, when the row holds a list. */
  dots: Phaser.GameObjects.Graphics;
  hasDots: boolean;
  wagon?: Wagon & { look: Look };
  /** The jump from the road to a pile. */
  hop?: { from: Point; start: number };
}

/** The isometric board: it draws the road, the buildings and the wagons it is given. */
export class BoardScene extends Phaser.Scene {
  /** Called on every frame, with the milliseconds since the last one. */
  onFrame: (delta: number) => void = () => {};
  /** Called when the board has moved, so the page can move its labels too. */
  onView: () => void = () => {};
  onWagonClick: (id: string) => void = () => {};
  onHappening: (what: Happening, order: number) => void = () => {};

  private view: View = WHOLE_BOARD;
  /** Shows the whole level again when the board changes size, until the player moves the view. */
  private fit?: () => View;
  /** The same, but kept after the player moves the view, to go back to it. */
  private wholeLevel: () => View = () => WHOLE_BOARD;
  /** The world point the mouse is holding during a drag. */
  private grabbed?: Point;
  private dragged = false;
  /** Every stop: first those on the main road, then the start of each side road. */
  private stops: Tile[] = [];
  /** The main road, then the side roads. */
  private roads: Tile[][] = [];
  /** Where the stations stand. */
  private plots: Tile[] = [];
  /** In a round with counters, the building of every table. */
  private sources: { art: Art; at: Tile }[] = [];
  /** The buildings that never change: the mines and the store, or the places of a case. */
  private fixed: Tile[] = [];
  private scenery: Phaser.GameObjects.GameObject[] = [];
  private ground!: Phaser.GameObjects.Image;
  private region = '';
  private buildings: Building[] = [];
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private lastTrail = 0;
  /** Some people get sick from movement on the screen, and tell their system so. */
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private wagons = new Map<string, WagonSprite>();
  private villagers: Villagers = [];
  private figures: Phaser.GameObjects.Image[] = [];
  private ready: () => void;

  constructor(ready: () => void) {
    super('board');
    this.ready = ready;
  }

  preload(): void {
    this.load.atlas('art', SHEETS.sprites.url, spritesData);
    this.load.atlas('life', SHEETS.life.url, lifeData);
    this.load.atlas('nature', SHEETS.nature.url, SHEETS.nature.data);
  }

  create(): void {
    makeGlow(this);
    makeSigns(this);
    makeShadowless(this);
    this.textures.createCanvas('road', ROAD_PICTURE.width, ROAD_PICTURE.height);
    this.drawBoard();
    this.addEffects();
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
        if (this.dragged) this.fit = undefined;
        this.show(holdPoint(this.grabbed, pointer, this.view.scale, this.scale));
      }
      this.game.canvas.style.cursor = this.wagonUnder(pointer) === undefined ? '' : 'pointer';
    });

    this.input.on(POINTER_UP, (pointer: Phaser.Input.Pointer) => {
      const id = this.grabbed && !this.dragged ? this.wagonUnder(pointer) : undefined;
      this.grabbed = undefined;
      if (id !== undefined) this.onWagonClick(id);
    });

    this.input.on(POINTER_UP_OUTSIDE, () => {
      this.grabbed = undefined;
    });

    this.input.on(POINTER_WHEEL, (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
      this.zoomAt(pointer, wheelZoom(deltaY, (pointer.event as WheelEvent).ctrlKey));
    });

    this.game.canvas.addEventListener('dblclick', () => {
      this.fit = this.wholeLevel;
      this.show(this.fit());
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
      this.show(this.fit?.() ?? holdPoint(this.view.center, { x: width / 2, y: height / 2 }, this.view.scale, this.scale));
    }
    this.drawVillagers();
    this.onFrame(delta);
  }

  /** Where a stop on the road is, in CSS pixels from the board's top left corner. */
  stopOnPage(stop: number): Point {
    const { x, y } = worldToScreen(tileToWorld(this.stops[stop]), this.view, this.scale);
    return { x: x / window.devicePixelRatio, y: y / window.devicePixelRatio };
  }

  /** How far the building on a plot rises above the road, in world units. */
  heightOn(plot: number): number {
    return spritesData.frames[this.buildings[plot].art].height;
  }

  /** CSS pixels per world unit. */
  pageZoom(): number {
    return pixelsPerUnit(this.view.scale, this.scale) / window.devicePixelRatio;
  }

  /** Draws the road for a round, with the mine at one end and the store at the other. */
  setRoad(stops: Tile[], inputs: Input[], showsWorkers: boolean): void {
    const sides = inputs.slice(1).map(({ gate }) => [sideStart(stops, gate!), stops[gate! + 1]]);
    this.stops = [...stops, ...sides.map(([start]) => start)];
    this.plots = stops.slice(1, -1);
    this.sources = [];
    this.layRoads([stops, ...sides], [{ art: 'store', at: stops.at(-1)! }, ...inputs.map(({ art }, i) => ({ art, at: i ? sides[i - 1][0] : stops[0] }))]);
    this.showStops(this.stops.map(() => 130), 1.6, () => (showsWorkers ? WORKERS_STRIP : (document.getElementById('legend') as HTMLDetailsElement).open ? LEGEND_STRIP : CLOCK_STRIP));
  }

  /** Draws a round with counters: the tables, and a road to each counter. Its stops are the tables, then the counters. */
  setCounters(sources: Tile[], roads: Tile[][], inputs: Input[]): void {
    this.plots = roads.map((road) => road.at(-1)!);
    this.stops = [...sources, ...this.plots];
    this.sources = sources.map((at, i) => ({ art: inputs[i].art, at }));
    this.layRoads(roads, this.sources);
    this.showStops(this.stops.map(() => 130), 1.2, () => CLOCK_STRIP, LEGEND / 2);
  }

  /** Draws a case: its places, and the roads between them. */
  setPlaces(places: { art: Art; at: Tile }[], roads: Tile[][]): void {
    this.plots = [];
    this.stops = places.map(({ at }) => at);
    this.sources = places;
    this.layRoads(roads, places);
    this.showStops(places.map((_, i) => this.heightAt(i)), 1.25, () => CLOCK_STRIP, LEGEND);
  }

  /** Frames every stop of the level, with buildings of these heights, below the messages. `bottom` is the strip to keep free there, and `right` more room on that side. */
  private showStops(heights: number[], maxScale: number, bottom: () => number, right = 0): void {
    const points = this.stops.map((stop) => tileToWorld(stop));
    const box = {
      left: Math.min(...points.map(({ x }) => x)) - 110,
      right: Math.max(...points.map(({ x }) => x)) + 110 + right,
      top: Math.min(...points.map(({ y }, i) => y - heights[i])) - PILE,
      bottom: Math.max(...points.map(({ y }) => y)) + NAME,
    };
    this.wholeLevel = () => {
      const density = window.devicePixelRatio;
      return fitBetween(box, { top: MESSAGE_STRIP * density, bottom: bottom() * density }, maxScale, this.scale);
    };
    this.fit = this.wholeLevel;
    this.show(this.fit());
  }

  /** Fits the level again when the legend opened or closed, unless the player has moved the board. */
  refit(): void {
    if (this.fit) this.show(this.fit());
  }

  /** How far the building at a place of a case rises above the ground, in world units. */
  heightAt(place: number): number {
    return spritesData.frames[this.sources[place].art].height;
  }

  /** Shows the ground of a region, and loads it on the first visit. */
  setRegion(region: string): void {
    if (region === this.region) return;
    this.region = region;
    const key = `board-${region}`;
    const show = () => this.region === region && this.ground.setTexture(key).setVisible(true);
    if (this.textures.exists(key)) return void show();
    this.load.once(`filecomplete-image-${key}`, show);
    this.load.image(key, BOARDS[`./assets/${region}-board.webp`]).start();
  }

  /** Clears the board, and draws new roads with the buildings that never change. */
  private layRoads(roads: Tile[][], fixed: { art: Art; at: Tile }[]): void {
    this.roads = roads;
    this.fixed = fixed.map(({ at }) => at);
    for (const item of this.scenery) item.destroy();
    for (const id of this.wagons.keys()) this.removeWagon(id);
    for (const { images, smoke } of this.buildings) {
      for (const image of images) image.destroy();
      smoke?.destroy();
    }
    this.buildings = [];
    this.villagers = villagersFor(this.region, roads, this.stops);
    this.scenery = [
      this.drawRoad(),
      ...fixed.flatMap(({ art, at }) => this.addBuilding(art, tileToWorld(at))),
      ...sceneryFor(this.region, roads, this.stops, this.villagers.flatMap(spotsOf)).map(({ art, at, size }) => this.addNature(art, tileToWorld(at), size)),
    ];
    for (const figure of this.figures) figure.destroy();
    this.figures = this.villagers.map(() => this.add.image(0, 0, 'life', 'field'));
  }

  private drawVillagers(): void {
    for (const [i, { art, at }] of villagersAt(this.villagers, this.calm ? 0 : this.time.now / 1000).entries()) {
      const { x, y } = tileToWorld(at);
      setLife(this.figures[i], art).setPosition(x, y).setDepth(art === 'field' ? y - 40 : y);
    }
  }

  /** One operation per plot, or null for an empty plot. Only plots that changed are drawn again. */
  setBuildings(ops: (Op | null)[]): void {
    const isNewRoad = this.buildings.length === 0;
    this.buildings = ops.map((op, i) => {
      const art = artFor(op);
      const old = this.buildings[i];
      if (old?.art === art) return old;
      for (const image of old?.images ?? []) image.destroy();
      old?.smoke?.destroy();

      const at = tileToWorld(this.plots[i]);
      const images = this.addBuilding(art, at);
      const isForge = art === 'forge' || art === 'forge_strict';
      if (!isNewRoad && op && !this.calm) {
        const { scaleX, scaleY } = images[0];
        for (const image of images) image.setScale(scaleX * 1.15, scaleY * 0.6);
        this.tweens.add({ targets: images, scaleX, scaleY, duration: 380, ease: 'Back.easeOut' });
        this.dust.setDepth(at.y + 1).explode(14, at.x, at.y + 6);
      }
      return { art, images, smoke: isForge && !this.calm ? this.addSmoke(at) : undefined };
    });
  }

  /** Draws the wagons. While the run is playing, it also shows what happens to them; otherwise they just appear in place. */
  setWagons(wagons: (Wagon & { look: Look })[], playing: boolean): void {
    const now = this.time.now;
    const present = new Set(wagons.map(({ row }) => row.id));
    for (const id of this.wagons.keys()) if (!present.has(id)) this.removeWagon(id);

    const leavesTrail = playing && !this.calm && now - this.lastTrail > 45;
    if (leavesTrail) this.lastTrail = now;

    const buildings = [...this.fixed, ...this.plots.filter((_, i) => this.buildings[i] && this.buildings[i].art !== 'plot')].map(tileToWorld);
    const waiting = new Set<string>();
    for (const wagon of wagons) {
      const { id } = wagon.row;
      const sprite = this.wagons.get(id) ?? this.addWagon(wagon.row);
      const target = this.wagonPoint(wagon);
      const old = sprite.wagon;
      if (!old || old.look !== wagon.look || old.state !== wagon.state) this.dress(sprite, wagon);
      if (isOnRoad(wagon)) this.drive(sprite, wagon, wagons, old !== undefined && old.distance !== wagon.distance);
      // Of the wagons that wait in the same spot only one is drawn, or else their shadows add up to a black hole.
      const spot = `${target.x} ${target.y}`;
      sprite.goods.setVisible(!waiting.has(spot));
      if (isOnRoad(wagon)) for (const part of [sprite.cart, sprite.horse]) part.setVisible(!waiting.has(spot));
      waiting.add(spot);
      if (old?.row !== wagon.row) this.drawDots(sprite, wagon.row);
      if (playing && old) this.showChange(sprite, old, wagon, now);
      else if (!playing && old && (old.state !== wagon.state || old.distance !== wagon.distance)) sprite.hop = undefined;
      else if (playing && !old && (wagon.distance > 0.9 || wagon.source !== undefined)) this.burst(0xffe9a8, 7, target.x, target.y - 14);
      sprite.wagon = wagon;

      let { x, y } = target;
      let lift = 0;
      if (sprite.hop) {
        const part = Math.min(1, Math.max(0, (now - sprite.hop.start) / HOP_MS));
        x = sprite.hop.from.x + (x - sprite.hop.from.x) * part;
        y = sprite.hop.from.y + (y - sprite.hop.from.y) * part;
        lift = Math.sin(part * Math.PI) * 38;
        if (part === 1) sprite.hop = undefined;
      }
      const isWaste = wagon.state === 'dropped';
      sprite.body
        .setPosition(x, y - lift)
        // Piles float in front of everything. On the road a building can hide a wagon, but never its sign.
        .setDepth(isOnRoad(wagon) ? this.roadDepth(target, buildings) : target.y + 1200)
        .setScale((isWaste ? 0.85 : 1) * (wagon.size ?? 1))
        .setAlpha(isWaste && wagon.look !== 'lost' ? 0.85 : 1);
      if (leavesTrail && wagon.state === 'moving' && old && old.distance !== wagon.distance) this.trail.emitParticleAt(x, y - 2);
    }
    this.placeSigns(playing && !this.calm);
  }

  /** A wagon is drawn in front of what is further back, and behind the building that it leaves or reaches. */
  private roadDepth({ x, y }: Point, buildings: Point[]): number {
    const near = buildings.filter((at) => Math.hypot((x - at.x) / TILE_W, (y - at.y) / TILE_H) * Math.SQRT2 < DOORWAY);
    // The small part of y keeps the wagons at one building in order among themselves.
    return Math.min(y, ...near.map((at) => at.y - 1 + y / 1000));
  }

  /** Where the names of the buildings are. They are part of the page and lie on top of the board. */
  private nameBoxes(): Sign[] {
    const board = this.game.canvas.getBoundingClientRect();
    const toWorld = (x: number, y: number) => screenToWorld({ x: (x - board.left) * window.devicePixelRatio, y: (y - board.top) * window.devicePixelRatio }, this.view, this.scale);
    return [...document.querySelectorAll('#labels .name')].map((name) => {
      const box = name.getBoundingClientRect();
      const [from, to] = [toWorld(box.left, box.top), toWorld(box.right, box.bottom)];
      return { left: from.x, right: to.x, top: from.y, bottom: to.y, fixed: true };
    });
  }

  /** Puts every sign above its wagon, and moves those on the road where they would cover each other or lie under a name. */
  private placeSigns(smoothly: boolean): void {
    const sprites = [...this.wagons.values()];
    const signs = [
      ...sprites.map(({ body, plate, sign, mark, wagon, hasDots, hop }) => {
        const { x, y } = body;
        const size = plate.setScale(body.scale * this.signScale(body.scale)).scale;
        const middle = y + signHeight(wagon!) * body.scale;
        const half = (sign.displayWidth / 2 + 1) * size;
        // The mark sticks out at the upper right, and the dots hang below.
        return { left: x - half, right: x + half + (mark.visible ? 5 * size : 0), top: middle - (mark.visible ? 13 : 8) * size, bottom: middle + (hasDots ? 14 : 8) * size, fixed: !isOnRoad(wagon!) && !hop };
      }),
      ...this.nameBoxes(),
    ];
    const shifts = spreadSigns(signs, smoothly ? sprites.map(({ shift }) => shift) : undefined);
    for (const [i, { body, plate, pole, shift, wagon }] of sprites.entries()) {
      Object.assign(shift, shifts[i]);
      const foot = signHeight(wagon!);
      const [x, y] = [shift.x / body.scale, shift.y / body.scale];
      plate.setPosition(body.x + shift.x, body.y + foot * body.scale + shift.y).setAlpha(body.alpha);
      pole.setPosition(0, foot + 12).setSize(1.6, Math.hypot(x, y - 12)).setRotation(Math.atan2(x, 12 - y)).setVisible(Math.hypot(x, y) > 2);
    }
  }

  /** Sparks, dust and a sound when something happens to a wagon. */
  private showChange(sprite: WagonSprite, old: Wagon & { look: Look }, wagon: Wagon & { look: Look }, now: number): void {
    const { x, y } = sprite.body;
    const { state, look, pile } = wagon;
    if (old.state === state) {
      if (old.row === wagon.row) return;
      const broke = look === 'broken' && old.look !== 'broken';
      this.burst(broke ? 0xffa24d : 0xffe9a8, broke ? 14 : 7, x, y - 14);
      this.onHappening(broke ? 'broke' : 'worked', 0);
      return;
    }

    if (state === 'working' || state === 'spilled' || old.state === 'working' || old.state === 'spilled') {
      if (!this.calm) sprite.hop = { from: { x, y }, start: now };
      this.onHappening(state === 'spilled' ? 'dropped' : 'worked', 0);
    } else if (state === 'dropped' || state === 'accepted') {
      // Everything accepted arrives at the same moment, so spread it out.
      const wait = state === 'accepted' ? pile * HOP_GAP_MS : 0;
      if (!this.calm) sprite.hop = { from: { x, y }, start: now + wait };
      if (state === 'dropped') {
        if (!this.calm) this.dust.setDepth(y + 21).explode(5, x, y - 6);
        this.onHappening(look === 'lost' ? 'lost' : 'dropped', 0);
      } else {
        this.time.delayedCall(wait, () => this.onHappening('accepted', pile));
      }
    } else if (state === 'error') {
      if (!this.calm) {
        sprite.hop = { from: { x, y }, start: now };
        this.cameras.main.shake(260, 0.004);
      }
      this.burst(0xff5a4d, 30, x, y - 40);
      this.onHappening('failed', 0);
    } else if (state === 'refused') {
      this.burst(0xff5a4d, 8, x, y - 14);
      this.onHappening('refused', 0);
    }
  }

  private burst(color: number, count: number, x: number, y: number): void {
    if (this.calm) return;
    this.sparks.setParticleTint(color).explode(count, x, y);
  }

  /** How much larger the signs are drawn, so that they stay readable when the board is small. */
  private signScale(size = 1): number {
    return Math.max(1, READABLE / (SIGN_TEXT * this.pageZoom() * size));
  }

  private wagonPoint({ state, road, distance, lane, pile, size = 1, source }: Wagon): Point {
    const gap = 36 * size * this.signScale(size);
    if (this.sources.length && state !== 'moving') {
      const { art, at } = source === undefined ? { art: this.buildings[road].art, at: this.plots[road] } : this.sources[source];
      const { x, y } = tileToWorld(at);
      // The front counter piles up to the right, because the name of a table is on its left.
      const left = source === undefined && road === this.plots.length - 1 ? 0.3 : 2;
      // Straight behind it another place may have its name. Then the pile lies lower, in front of its own building.
      const isBelowName = source !== undefined && this.sources.some((other) => tileToWorld(other.at).x === x && tileToWorld(other.at).y < y);
      const rise = Math.min(spritesData.frames[art].height - 4, isBelowName ? LOW_PILE : Infinity);
      return { x: x + ((pile % 5) - left) * gap, y: y - rise - Math.floor(pile / 5) * 36 * size };
    }
    if (state === 'moving' || state === 'refused') return laneOnRoad(this.roads[road], distance, lane);
    const { x, y } = pointOnRoad(this.roads[road], distance);
    // Everything else floats above its building, so the name below stays readable.
    const stop = Math.round(distance);
    const art = stop === this.roads[0].length - 1 ? 'store' : this.buildings[stop - 1].art;
    const top = y - spritesData.frames[art].height + 4;
    if (state === 'dropped') return { x: x + FROM_MIDDLE[pile % 5] * gap, y: top - Math.floor(pile / 5) * 34 };
    if (state === 'accepted' || state === 'working') return { x: x + ((pile % 5) - 2) * gap, y: top - Math.floor(pile / 5) * 36 * size };
    // The yard: on the grass behind the building, where no road passes.
    if (state === 'spilled') return { x: x + 70 + (pile % 5) * 20, y: y - 70 + Math.floor(pile / 5) * 16 + (pile % 5) * 10 };
    return { x, y: top };
  }

  private wagonUnder(pointer: Phaser.Input.Pointer): string | undefined {
    const point = screenToWorld(pointer, this.view, this.scale);
    let nearest: string | undefined;
    let reach = WAGON_REACH;
    for (const [id, { body, plate }] of this.wagons) {
      const distance = Math.min(Math.hypot(body.x - point.x, body.y - 16 - point.y), Math.hypot(plate.x - point.x, plate.y - point.y));
      if (distance < reach) [nearest, reach] = [id, distance];
    }
    return nearest;
  }

  private addWagon({ id, tag, goods: load }: Row): WagonSprite {
    const glow = this.add.image(0, -16, 'glow').setScale(0.8);
    const cart = this.add.image(0, 0, 'life', 'wagon_se');
    const horse = this.add.image(0, 0, 'life', 'horse_se_0').setAlpha(0);
    const goods = this.add.image(0, 0, 'life', load);
    const width = Math.max(20, 9 + tag.length * 7);
    const sign = this.add.image(0, 0, 'sign').setDisplaySize(width, 15);
    const label = this.add
      .text(0, 0, tag, { fontFamily: 'system-ui, sans-serif', fontSize: '48px', fontStyle: 'bold', color: '#3b2412' })
      .setOrigin(0.5)
      .setScale(0.24); // drawn large and shrunk, so it stays sharp when zoomed in
    const mark = this.add.image(width / 2, -7, 'mark_lost').setDisplaySize(13, 13);
    const dots = this.add.graphics();
    const plate = this.add.container(0, 0, [sign, label, mark, dots]).setDepth(SIGNS);
    const pole = this.add.rectangle(0, 0, 1.6, 1, 0x6b4226).setOrigin(0.5, 1);
    const sprite: WagonSprite = { body: this.add.container(0, 0, [glow, horse, cart, goods, pole]), cart, horse, goods, plate, sign, pole, shift: { x: 0, y: 0 }, mark, glow, dots, hasDots: false };
    this.wagons.set(id, sprite);
    return sprite;
  }

  private removeWagon(id: string): void {
    const { body, plate } = this.wagons.get(id)!;
    body.destroy();
    plate.destroy();
    this.wagons.delete(id);
  }

  private drawDots(sprite: WagonSprite, { values }: Row): void {
    const { dots } = sprite;
    const count = Object.values(values).find((value) => Array.isArray(value))?.length ?? 0;
    sprite.hasDots = count > 0;
    dots.clear().fillStyle(0x3b2412);
    for (let i = 0; i < count; i++) dots.fillCircle((i - (count - 1) / 2) * 6.5, 11, 2.3);
  }

  /** Shows what a wagon carries and what is wrong with it. Goods that lie in a pile have left their wagon. */
  private dress(sprite: WagonSprite, wagon: Wagon & { look: Look }): void {
    const { cart, horse, goods, sign, mark, glow } = sprite;
    const { look, state, row } = wagon;
    const rolls = isOnRoad(wagon);
    const problem = look === 'lost' || state === 'refused' || state === 'error' ? 'lost' : look;
    cart.setVisible(rolls);
    horse.setVisible(rolls);
    if (!rolls) setLife(goods, row.goods).setPosition(0, -9);
    sprite.heading = undefined; // so that the next drive sets the goods again
    // A lost wagon keeps the color of what was wrong with it.
    sign.setTexture(look === 'broken' || look === 'wrong' ? `sign_${look}` : 'sign');
    mark.setVisible(problem !== 'whole');
    if (problem !== 'whole') mark.setTexture(`mark_${problem}`);
    // A broken wagon leans to one side.
    for (const part of [cart, goods]) part.setAngle(look === 'broken' ? 8 : 0);
    goods.setTint(look === 'broken' ? 0xa09488 : 0xffffff);
    glow.setTint(look === 'broken' ? 0xff8a2b : 0xa066ff).setAlpha((look === 'broken' || look === 'wrong') && state !== 'dropped' ? 0.5 : 0);
  }

  /** Turns a wagon the way its road goes. A horse pulls it when there is room, and otherwise it hangs behind the wagon in front. */
  private drive(sprite: WagonSprite, wagon: Wagon, all: Wagon[], moves: boolean): void {
    const { body, cart, horse, goods } = sprite;
    const { road, distance, lane, size = 1, row } = wagon;
    const { heading, length } = laneOnRoad(this.roads[road], distance, lane);
    if (sprite.heading !== heading) {
      sprite.heading = heading;
      setLife(cart, `wagon_${heading}`);
      setLife(goods, `${row.goods}_${heading}`).setPosition(0, 0);
      const [x, y] = { se: [1, 1], sw: [-1, 1], nw: [-1, -1], ne: [1, -1] }[heading];
      horse.setPosition(x * HARNESS * 64, y * HARNESS * 32);
      // The horse is nearer to the viewer than its wagon when the road comes closer.
      body.moveTo(horse, y > 0 ? 3 : 1);
    }
    const room = (TEAM * size) / length;
    const isPulled = !all.some((other) => other !== wagon && isOnRoad(other) && other.road === road && Math.abs(other.lane - lane) < 0.4 && other.distance > distance && other.distance - distance < room);
    setLife(horse, `horse_${heading}_${TROT[moves ? Math.floor(distance * length * STEPS_PER_TILE) % TROT.length : 0]}`);
    horse.setAlpha(this.calm || !moves ? Number(isPulled) : Phaser.Math.Linear(horse.alpha, Number(isPulled), 0.2));
  }

  private show(view: View): void {
    this.view = view;
    this.cameras.main.setZoom(pixelsPerUnit(view.scale, this.scale)).centerOn(view.center.x, view.center.y);
    this.onView();
  }

  private zoomAt(pointer: Phaser.Input.Pointer, factor: number): void {
    this.fit = undefined;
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

  // --- Art ---

  private drawBoard(): void {
    const { density, x, y } = BOARD_IMAGE;
    // Light on the water around the island.
    this.add.image(BOARD_CENTER.x, BOARD_CENTER.y + 40, 'glow').setTint(0x3f9fc4).setAlpha(0.55).setScale(34, 20).setDepth(-1100);
    this.ground = this.add.image(-x, -y, 'glow').setOrigin(0).setScale(1 / density).setDepth(-1000).setVisible(false);
    if (this.calm) return;

    // Clouds drift over the back of the island.
    for (const [startX, cloudY, size, duration] of [[-900, -150, 0.8, 90000], [-900, 20, 0.5, 70000]]) {
      const cloud = this.addArt('cloud', { x: startX, y: cloudY });
      cloud.setScale(cloud.scale * size).setAlpha(0.85).setDepth(2000);
      this.tweens.add({ targets: cloud, x: 900, duration, repeat: -1 }).seek(duration * (size === 0.5 ? 0.62 : 0.3));
    }
  }

  private addEffects(): void {
    const flying = { emitting: false, blendMode: 'ADD', scale: { start: 0.16, end: 0 } };
    // Dust behind the wheels.
    this.trail = this.add.particles(0, 0, 'glow', { emitting: false, lifespan: 600, scale: { start: 0.12, end: 0.3 }, alpha: { start: 0.3, end: 0 }, tint: 0xf3dfba }).setDepth(-800);
    this.sparks = this.add.particles(0, 0, 'glow', { ...flying, lifespan: { min: 300, max: 650 }, speed: { min: 40, max: 150 }, gravityY: 180 }).setDepth(3000);
    this.dust = this.add.particles(0, 0, 'glow', {
      emitting: false,
      lifespan: { min: 300, max: 600 },
      speed: { min: 30, max: 90 },
      scale: { start: 0.35, end: 0.6 },
      alpha: { start: 0.45, end: 0 },
      tint: 0xe6cfa6,
    });
  }

  private addSmoke(at: Point): Phaser.GameObjects.Particles.ParticleEmitter {
    return this.add
      .particles(at.x + 24, at.y - 74, 'glow', {
        frequency: 380,
        lifespan: 2400,
        speedX: { min: 4, max: 12 },
        speedY: { min: -26, max: -16 },
        scale: { start: 0.14, end: 0.55 },
        alpha: { start: 0.4, end: 0 },
        tint: 0xd8dde2,
      })
      .setDepth(at.y + 1);
  }

  private addArt(art: Art, at: Point): Phaser.GameObjects.Image {
    const { density, anchor } = spritesData.frames[art];
    return this.add.image(at.x, at.y, 'art', art).setOrigin(anchor.x, anchor.y).setScale(1 / density).setDepth(at.y);
  }

  /** A building, and below everything that passes it the same picture with its shadow. So a wagon beside it is not in the dark. */
  private addBuilding(art: Art, at: Point): Phaser.GameObjects.Image[] {
    return [this.addArt(art, at).setDepth(SHADOWS), this.addArt(art, at).setTexture('shadowless', art)];
  }

  private addNature(art: NatureArt, at: Point, size: number): Phaser.GameObjects.Image {
    const { density, anchor } = SHEETS.nature.data.frames[art];
    return this.add.image(at.x, at.y, 'nature', art).setOrigin(anchor.x, anchor.y).setScale(size / density).setDepth(at.y);
  }

  private drawRoad(): Phaser.GameObjects.Image {
    const texture = this.textures.get('road') as Phaser.Textures.CanvasTexture;
    drawRoads(texture.canvas, this.roads);
    texture.refresh();
    return this.add.image(ROAD_VIEW.x, ROAD_VIEW.y, 'road').setOrigin(0).setDisplaySize(ROAD_VIEW.width, ROAD_VIEW.height).setDepth(-900);
  }
}

interface Building {
  art: Art;
  images: Phaser.GameObjects.Image[];
  smoke?: Phaser.GameObjects.Particles.ParticleEmitter;
}

/** A lookout, a market stall that is filled again, a stall where two roads feed one, and a storehouse. */
const COUNTER_ART: Record<GoldObject, Art> = { view: 'tower', 'materialized view': 'market', 'streaming table': 'join', table: 'distinct' };

/** Towers watch the road, the strict forge stops everything as it does for a cast, and the storehouse keeps rows. */
const RULE_ART: Record<Action, Art> = { warn: 'tower', drop: 'tower_all', where: 'tower_word', fail: 'forge_strict', quarantine: 'distinct' };

function artFor(op: Op | null): Art {
  switch (op?.type) {
    case undefined:
    case 'tune':
      return 'plot';
    case 'read':
      return 'forge';
    case 'gold':
      return op.object ? COUNTER_ART[op.object] : 'plot';
    case 'expect':
      return op.action ? RULE_ART[op.action] : 'plot';
    case 'cast':
      return op.strict ? 'forge_strict' : 'forge';
    case 'drop_nulls':
      return op.column === undefined ? 'tower_all' : 'tower';
    case 'not_equal':
      return op.orNull ? 'tower' : 'tower_word';
    // The level 3 stations borrow the buildings of the first two levels until they get their own.
    case 'split':
      return 'forge';
    case 'array_remove':
    case 'rename':
      return 'distinct';
    case 'explode':
      return 'union';
    case 'drop_column':
      return 'market';
    case 'fill_null':
      return 'market';
    // Many become one, as where two roads meet.
    case 'aggregate':
      return op.object ? COUNTER_ART[op.object] : 'join';
    case 'distinct':
    case 'union':
    case 'join':
      return op.type;
  }
}

/** On its wagon, and not in a pile or in a station. */
function isOnRoad({ state }: Wagon): boolean {
  return state === 'moving' || state === 'refused';
}

/** Where a sign is above the ground when nothing is in its way: over the load of a wagon, or on the goods in a pile. */
function signHeight(wagon: Wagon): number {
  return isOnRoad(wagon) ? -42 : -4;
}

/** Shows a picture of the second sheet, standing on the point where the image is. */
function setLife(image: Phaser.GameObjects.Image, art: LifeArt): Phaser.GameObjects.Image {
  const { density, anchor } = lifeData.frames[art];
  return image.setTexture('life', art).setOrigin(anchor.x, anchor.y).setScale(1 / density);
}

/** A copy of the sheet with the buildings, without their shadows. Those are the only see-through black on it. */
function makeShadowless(scene: Phaser.Scene): void {
  const sheet = scene.textures.get('art').getSourceImage() as HTMLImageElement;
  const canvas = Object.assign(document.createElement('canvas'), { width: sheet.width, height: sheet.height });
  const context = canvas.getContext('2d')!;
  context.drawImage(sheet, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 250 && Math.max(data[i], data[i + 1], data[i + 2]) < 24) data[i + 3] = 0;
  context.putImageData(pixels, 0, 0);
  scene.textures.addAtlas('shadowless', canvas as unknown as HTMLImageElement, spritesData);
}

/** The wooden signs of the wagons and the marks on them. The legend shows the same ones, from style.css. */
function makeSigns(scene: Phaser.Scene): void {
  for (const [name, paper, edge] of [['sign', '#f8ebc8', '#6b4226'], ['sign_broken', '#ffb469', '#8a3d0c'], ['sign_wrong', '#d3b8ff', '#5b2f9e']]) {
    const texture = scene.textures.createCanvas(name, 128, 64)!;
    const { context } = texture;
    context.fillStyle = paper;
    context.strokeStyle = edge;
    context.lineWidth = 7;
    context.beginPath();
    context.roundRect(4, 4, 120, 56, 12);
    context.fill();
    context.stroke();
    texture.refresh();
  }
  for (const [name, color, text] of [['mark_broken', '#b8480b', '!'], ['mark_wrong', '#6a35b8', '?'], ['mark_lost', '#c22a22', '✕']]) {
    const texture = scene.textures.createCanvas(name, 64, 64)!;
    const { context } = texture;
    context.fillStyle = color;
    context.strokeStyle = '#fff3dc';
    context.lineWidth = 6;
    context.beginPath();
    context.arc(32, 32, 28, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.fillStyle = '#ffffff';
    context.font = 'bold 42px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 32, 35);
    texture.refresh();
  }
}

/** A soft white dot, colored where it is used: glows, sparks, dust, smoke and light on the water. */
function makeGlow(scene: Phaser.Scene): void {
  const size = 64;
  const texture = scene.textures.createCanvas('glow', size, size)!;
  const light = texture.context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  light.addColorStop(0, '#ffffff');
  light.addColorStop(0.35, '#ffffff99');
  light.addColorStop(1, '#ffffff00');
  texture.context.fillStyle = light;
  texture.context.fillRect(0, 0, size, size);
  texture.refresh();
}

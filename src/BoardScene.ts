import Phaser from 'phaser';
import {
  BOARD_CENTER,
  type Point,
  type Size,
  type Tile,
  type View,
  WHOLE_BOARD,
  fitBetween,
  holdPoint,
  pixelsPerUnit,
  pointOnRoad,
  screenToWorld,
  sideStart,
  tileToWorld,
  wheelZoom,
  worldToScreen,
} from './iso';
import type { GoldObject } from './gold';
import type { Crystal, Look } from './playback';
import type { Action } from './quality';
import type { Input, Op, Row } from './simulation';
import spritesData from './assets/sprites.json';
import spritesUrl from './assets/sprites.webp';

type Art = keyof typeof spritesData.frames;

/** The board of every region, by file name. Only the ones that the player visits are loaded. */
const BOARDS = import.meta.glob<string>('./assets/*-board.webp', { eager: true, query: '?url', import: 'default' });

/** The board image: pixels per world unit, and where tile (0, 0) is in it. Both are set in art/render.py. */
const BOARD_IMAGE = { density: 2, x: 660, y: 160 };

const ROAD_LAYERS = [
  { color: 0x8a5f3c, half: 0.36 },
  { color: 0xc99a63, half: 0.32 },
  { color: 0xdbb27a, half: 0.24 },
];
const PEBBLES = [0xb98a58, 0xe9c893, 0xa3a7ab];

/** A pile grows from the middle to both sides. */
const FROM_MIDDLE = [0, 1, -1, 2, -2];

/** CSS pixels at the top of the board that stay free of buildings, because messages appear there. */
const MESSAGE_STRIP = 118;
/** The same at the bottom, where cases and counters show the time of day. */
const CLOCK_STRIP = 38;
/** The same in a tuning round, which shows its workers there. */
const WORKERS_STRIP = 104;
/** World units that a pile of crystals takes above a building, and a name below it. */
const PILE = 45;
const NAME = 95;

const HOP_MS = 420;
/** Crystals that arrive together hop one after the other. */
const HOP_GAP_MS = 80;

/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;
/** How close a click must be to a crystal, in world units. */
const CRYSTAL_REACH = 24;

/** Something worth a sound, for the page to play. `order` counts crystals that arrive together. */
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

interface CrystalSprite {
  body: Phaser.GameObjects.Container;
  gem: Phaser.GameObjects.Image;
  /** The same shape in dark behind the gem, so it stands out on any background. */
  outline: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  cross: Phaser.GameObjects.Graphics;
  /** One dot per item, when the row holds a list. */
  dots: Phaser.GameObjects.Graphics;
  crystal?: Crystal & { look: Look };
  /** The jump from the road to a pile. */
  hop?: { from: Point; start: number };
}

/** The isometric board: it draws the road, the buildings and the crystals it is given. */
export class BoardScene extends Phaser.Scene {
  /** Called on every frame, with the milliseconds since the last one. */
  onFrame: (delta: number) => void = () => {};
  /** Called when the board has moved, so the page can move its labels too. */
  onView: () => void = () => {};
  onCrystalClick: (id: string) => void = () => {};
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
  private crystals = new Map<string, CrystalSprite>();
  private ready: () => void;

  constructor(ready: () => void) {
    super('board');
    this.ready = ready;
  }

  preload(): void {
    this.load.atlas('art', spritesUrl, spritesData);
  }

  create(): void {
    makeGlow(this);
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
    this.showStops(this.stops.map(() => 130), 1.6, showsWorkers ? WORKERS_STRIP : 0);
  }

  /** Draws a round with counters: the tables, and a road to each counter. Its stops are the tables, then the counters. */
  setCounters(sources: Tile[], roads: Tile[][], inputs: Input[]): void {
    this.plots = roads.map((road) => road.at(-1)!);
    this.stops = [...sources, ...this.plots];
    this.sources = sources.map((at, i) => ({ art: inputs[i].art, at }));
    this.layRoads(roads, this.sources);
    this.showStops(this.stops.map(() => 130), 1.2, CLOCK_STRIP);
  }

  /** Draws a case: its places, and the roads between them. */
  setPlaces(places: { art: Art; at: Tile }[], roads: Tile[][]): void {
    this.plots = [];
    this.stops = places.map(({ at }) => at);
    this.sources = places;
    this.layRoads(roads, places);
    this.showStops(places.map((_, i) => this.heightAt(i)), 1.25, CLOCK_STRIP);
  }

  /** Frames every stop of the level, with buildings of these heights, below the messages. `bottom` is the strip to keep free there. */
  private showStops(heights: number[], maxScale: number, bottom = 0): void {
    const points = this.stops.map((stop) => tileToWorld(stop));
    const box = {
      left: Math.min(...points.map(({ x }) => x)) - 110,
      right: Math.max(...points.map(({ x }) => x)) + 110,
      top: Math.min(...points.map(({ y }, i) => y - heights[i])) - PILE,
      bottom: Math.max(...points.map(({ y }) => y)) + NAME,
    };
    this.wholeLevel = () => {
      const density = window.devicePixelRatio;
      return fitBetween(box, { top: MESSAGE_STRIP * density, bottom: bottom * density }, maxScale, this.scale);
    };
    this.fit = this.wholeLevel;
    this.show(this.fit());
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
    for (const item of this.scenery) item.destroy();
    for (const { body } of this.crystals.values()) body.destroy();
    this.crystals.clear();
    this.scenery = [this.drawRoad(), ...fixed.map(({ art, at }) => this.addArt(art, tileToWorld(at)))];
    for (const { image, smoke } of this.buildings) {
      image.destroy();
      smoke?.destroy();
    }
    this.buildings = [];
  }

  /** One operation per plot, or null for an empty plot. Only plots that changed are drawn again. */
  setBuildings(ops: (Op | null)[]): void {
    const isNewRoad = this.buildings.length === 0;
    this.buildings = ops.map((op, i) => {
      const art = artFor(op);
      const old = this.buildings[i];
      if (old?.art === art) return old;
      old?.image.destroy();
      old?.smoke?.destroy();

      const at = tileToWorld(this.plots[i]);
      const image = this.addArt(art, at);
      const isForge = art === 'forge' || art === 'forge_strict';
      if (!isNewRoad && op && !this.calm) {
        const { scaleX, scaleY } = image;
        image.setScale(scaleX * 1.15, scaleY * 0.6);
        this.tweens.add({ targets: image, scaleX, scaleY, duration: 380, ease: 'Back.easeOut' });
        this.dust.setDepth(at.y + 1).explode(14, at.x, at.y + 6);
      }
      return { art, image, smoke: isForge && !this.calm ? this.addSmoke(at) : undefined };
    });
  }

  /** Draws the crystals. While the run is playing, it also shows what happens to them; otherwise they just appear in place. */
  setCrystals(crystals: (Crystal & { look: Look })[], playing: boolean): void {
    const now = this.time.now;
    const present = new Set(crystals.map(({ row }) => row.id));
    for (const [id, { body }] of this.crystals) {
      if (present.has(id)) continue;
      body.destroy();
      this.crystals.delete(id);
    }

    const leavesTrail = playing && !this.calm && now - this.lastTrail > 45;
    if (leavesTrail) this.lastTrail = now;

    for (const crystal of crystals) {
      const { id } = crystal.row;
      const sprite = this.crystals.get(id) ?? this.addCrystal(crystal.row);
      const target = this.crystalPoint(crystal);
      const old = sprite.crystal;
      if (!old || old.look !== crystal.look || old.state !== crystal.state) this.dress(sprite, crystal);
      if (old?.row !== crystal.row) this.drawDots(sprite, crystal.row);
      if (playing && old) this.showChange(sprite, old, crystal, now);
      else if (!playing && old && (old.state !== crystal.state || old.distance !== crystal.distance)) sprite.hop = undefined;
      else if (playing && !old && (crystal.distance > 0.9 || crystal.source !== undefined)) this.burst(0xbdf4ff, 7, target.x, target.y - 14);
      sprite.crystal = crystal;

      let { x, y } = target;
      let lift = 0;
      if (sprite.hop) {
        const part = Math.min(1, Math.max(0, (now - sprite.hop.start) / HOP_MS));
        x = sprite.hop.from.x + (x - sprite.hop.from.x) * part;
        y = sprite.hop.from.y + (y - sprite.hop.from.y) * part;
        lift = Math.sin(part * Math.PI) * 38;
        if (part === 1) sprite.hop = undefined;
      } else if (crystal.state === 'moving' && !this.calm) {
        lift = 2 + Math.sin(now / 320 + target.x) * 2;
      }
      const isWaste = crystal.state === 'dropped';
      sprite.body
        .setPosition(x, y - lift)
        .setDepth(target.y + 20)
        .setScale((isWaste ? 0.75 : 0.88) * (crystal.size ?? 1))
        .setAlpha(isWaste && crystal.look !== 'lost' ? 0.85 : 1);
      if (leavesTrail && crystal.state === 'moving' && old && old.distance !== crystal.distance) this.trail.emitParticleAt(x, y - 14 - lift);
    }
  }

  /** Sparks, dust and a sound when something happens to a crystal. */
  private showChange(sprite: CrystalSprite, old: Crystal & { look: Look }, crystal: Crystal & { look: Look }, now: number): void {
    const { x, y } = sprite.body;
    const { state, look, pile } = crystal;
    if (old.state === state) {
      if (old.row === crystal.row) return;
      const broke = look === 'broken' && old.look !== 'broken';
      this.burst(broke ? 0xffa24d : 0xbdf4ff, broke ? 14 : 7, x, y - 14);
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

  private crystalPoint({ state, road, distance, lane, pile, size = 1, source }: Crystal): Point {
    if (this.sources.length && state !== 'moving') {
      const { art, at } = source === undefined ? { art: this.buildings[road].art, at: this.plots[road] } : this.sources[source];
      const { x, y } = tileToWorld(at);
      // The front counter piles up to the right, because the name of a table is on its left.
      const left = source === undefined && road === this.plots.length - 1 ? 0.3 : 2;
      return { x: x + ((pile % 5) - left) * 36 * size, y: y - spritesData.frames[art].height + 4 - Math.floor(pile / 5) * 36 * size };
    }
    const { x, y } = pointOnRoad(this.roads[road], distance);
    if (state === 'moving' || state === 'refused') {
      return { x, y: y + lane * 11 };
    }
    // Everything else floats above its building, so the name below stays readable.
    const stop = Math.round(distance);
    const art = stop === this.roads[0].length - 1 ? 'store' : this.buildings[stop - 1].art;
    const top = y - spritesData.frames[art].height + 4;
    if (state === 'dropped') return { x: x + FROM_MIDDLE[pile % 5] * 33, y: top - Math.floor(pile / 5) * 34 };
    if (state === 'accepted' || state === 'working') return { x: x + ((pile % 5) - 2) * 36 * size, y: top - Math.floor(pile / 5) * 36 * size };
    // The yard: on the grass behind the building, where no road passes.
    if (state === 'spilled') return { x: x + 70 + (pile % 5) * 20, y: y - 70 + Math.floor(pile / 5) * 16 + (pile % 5) * 10 };
    return { x, y: top };
  }

  private crystalUnder(pointer: Phaser.Input.Pointer): string | undefined {
    const point = screenToWorld(pointer, this.view, this.scale);
    let nearest: string | undefined;
    let reach = CRYSTAL_REACH;
    for (const [id, { body }] of this.crystals) {
      const distance = Math.hypot(body.x - point.x, body.y - 12 - point.y);
      if (distance < reach) [nearest, reach] = [id, distance];
    }
    return nearest;
  }

  private addCrystal({ id, tag }: Row): CrystalSprite {
    const shadow = this.add.graphics().fillStyle(0x16301a, 0.3).fillEllipse(0, 5, 28, 11);
    const glow = this.add.image(0, -14, 'glow').setScale(0.6).setBlendMode(Phaser.BlendModes.ADD);
    const outline = this.add
      .image(0, -14, 'art', 'gem')
      .setScale(1.16 / spritesData.frames.gem.density)
      .setTint(0x10273a)
      .setTintMode(Phaser.TintModes.FILL);
    const gem = this.add.image(0, -14, 'art', 'gem').setScale(1 / spritesData.frames.gem.density);
    const label = this.add
      .text(0, -14, tag, { fontFamily: 'system-ui, sans-serif', fontSize: '48px', fontStyle: 'bold', color: '#0b2233' })
      .setOrigin(0.5)
      .setScale(tag.length > 2 ? 0.27 : 0.38); // drawn large and shrunk, so it stays sharp when zoomed in
    const dots = this.add.graphics();
    const cross = this.add.graphics();
    for (const [width, color] of [[8, 0x3a0a0d], [4.5, 0xff4d57]]) {
      cross.lineStyle(width, color).beginPath().moveTo(9, -38).lineTo(21, -26).moveTo(21, -38).lineTo(9, -26).strokePath();
    }
    const sprite: CrystalSprite = { body: this.add.container(0, 0, [shadow, glow, outline, gem, label, dots, cross]), gem, outline, glow, cross, dots };
    this.crystals.set(id, sprite);
    return sprite;
  }

  private drawDots({ dots }: CrystalSprite, { values }: Row): void {
    const count = Object.values(values).find((value) => Array.isArray(value))?.length ?? 0;
    dots.clear().fillStyle(0x0b2233);
    for (let i = 0; i < count; i++) dots.fillCircle((i - (count - 1) / 2) * 6.5, -4.5, 2.3);
  }

  private dress({ gem, outline, glow, cross }: CrystalSprite, { look, state }: Crystal & { look: Look }): void {
    const frame = look === 'broken' ? 'gem_broken' : look === 'wrong' ? 'gem_wrong' : 'gem';
    gem.setFrame(frame);
    outline.setFrame(frame);
    glow.setTint(look === 'broken' ? 0xff8a2b : look === 'wrong' ? 0xa066ff : 0x35c8ff).setAlpha(state === 'dropped' ? 0 : 0.55);
    cross.setVisible(look === 'lost' || state === 'refused' || state === 'error');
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
    this.trail = this.add.particles(0, 0, 'glow', { ...flying, lifespan: 420, alpha: { start: 0.45, end: 0 }, tint: 0x6fe3f5 }).setDepth(-800);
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

  private drawRoad(): Phaser.GameObjects.Graphics {
    const road = this.add.graphics().setDepth(-900);
    for (const { color, half } of ROAD_LAYERS) {
      for (const [from, to] of this.roads.flatMap((road) => road.slice(1).map((to, i) => [road[i], to]))) {
        const cols = [from.col, to.col].sort((a, b) => a - b);
        const rows = [from.row, to.row].sort((a, b) => a - b);
        const corners = [
          { col: cols[0] - half, row: rows[0] - half },
          { col: cols[1] + half, row: rows[0] - half },
          { col: cols[1] + half, row: rows[1] + half },
          { col: cols[0] - half, row: rows[1] + half },
        ].map((tile) => tileToWorld(tile));
        road.fillStyle(color).fillPoints(corners.map(({ x, y }) => new Phaser.Math.Vector2(x, y)), true);
      }
    }
    // Always the same pebbles in the same places.
    const chance = new Phaser.Math.RandomDataGenerator(['road']);
    for (const stops of this.roads) {
      for (let distance = 0.1; distance < stops.length - 1; distance += 0.035) {
        const { x, y } = pointOnRoad(stops, distance);
        const size = chance.realInRange(2, 5);
        road.fillStyle(chance.pick(PEBBLES), 0.9).fillEllipse(x + chance.realInRange(-18, 18), y + chance.realInRange(-10, 10), size * 2, size);
      }
    }
    return road;
  }
}

interface Building {
  art: Art;
  image: Phaser.GameObjects.Image;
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

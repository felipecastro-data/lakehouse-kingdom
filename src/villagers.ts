// The people and animals that live on the maps. Nothing here changes the game: they only make the kingdom look alive.
// Like the runs, they are worked out from the time alone, so the board and the maps of the menu can both draw them.
import type { LifeArt } from './art';
import { type Heading, type Tile, distanceToLine, headingOf } from './iso';

type Walker = 'farmer' | 'maid' | 'cow';

/** Someone who walks around a loop, works on one spot, grazes and now and then takes a few steps, or a field that just lies there. */
type Villager =
  | { does: 'walks'; who: Walker; loop: Tile[]; behind: number }
  | { does: 'works'; who: 'farmer' | 'maid'; at: Tile; faces: 'se' | 'sw' }
  | { does: 'grazes'; who: 'cow' | 'sheep'; at: Tile; faces: Heading }
  | { does: 'lies'; at: Tile };

export type Villagers = Villager[];

/** One picture, and the tile that it stands on. */
export interface Figure {
  art: LifeArt;
  at: Tile;
}

/** Tiles from the middle of a road or a building that stay free. */
export const CLEARANCE = 0.55;
const TILES_PER_SECOND = 0.28;
const STEPS_PER_TILE = 22;
/** The pictures of two steps, and of one swing of a scythe. */
const WALK = [0, 2, 1, 2, 0, 4, 3, 4] as const;
const SWING = [0, 1, 2, 3, 4, 3, 2, 1] as const;
const SWINGS_PER_SECOND = 7;
/** An animal grazes, walks this far, grazes there, and walks back. */
const AMBLE = 0.3;
const GRAZES_FOR = 3.2;
const BITES_PER_SECOND = 2.2;
const BACK: Record<Heading, Heading> = { se: 'nw', nw: 'se', sw: 'ne', ne: 'sw' };

const tile = (col: number, row: number): Tile => ({ col, row });

function harvest(col: number, row: number): Villager[] {
  return [
    { does: 'lies', at: tile(col, row) },
    { does: 'works', who: 'farmer', at: tile(col - 0.25, row + 0.06), faces: 'se' },
    { does: 'works', who: 'maid', at: tile(col + 0.42, row + 0.2), faces: 'sw' },
  ];
}

/** A farmer who drives two cows around a rectangle. */
function herd(col: number, row: number, wide: number, high: number): Villager[] {
  const loop = [tile(col - wide / 2, row - high / 2), tile(col + wide / 2, row - high / 2), tile(col + wide / 2, row + high / 2), tile(col - wide / 2, row + high / 2)];
  return [
    { does: 'walks', who: 'cow', loop, behind: 0 },
    { does: 'walks', who: 'cow', loop, behind: 0.45 },
    { does: 'walks', who: 'farmer', loop, behind: 0.85 },
  ];
}

function flock(col: number, row: number): Villager[] {
  return [
    { does: 'grazes', who: 'sheep', at: tile(col - 0.4, row - 0.1), faces: 'se' },
    { does: 'grazes', who: 'sheep', at: tile(col + 0.1, row - 0.4), faces: 'sw' },
    { does: 'grazes', who: 'sheep', at: tile(col + 0.35, row + 0.25), faces: 'nw' },
  ];
}

/** A maid who carries her basket up and down a path, past a cow that grazes. */
function stroll(col: number, row: number, wide: number, high: number): Villager[] {
  const loop = [tile(col - wide / 2, row - high / 2), tile(col + wide / 2, row - high / 2), tile(col + wide / 2, row + high / 2), tile(col - wide / 2, row + high / 2)];
  return [
    { does: 'walks', who: 'maid', loop, behind: 0 },
    { does: 'grazes', who: 'cow', at: tile(col + wide / 2 - 0.3, row - high / 2 + 0.35), faces: 'sw' },
  ];
}

/** Every case board has the same four meadows between its places. The rocks and props of art/render.py stand in their middle. */
const MEADOWS = [harvest(3.2, 2.5), herd(6, 3, 1.5, 1.5), flock(3, 5.6), stroll(6, 6, 1.5, 1.5), herd(4.5, 4.5, 1.2, 1.2)];
const GROUPS: Record<string, Villager[][]> = {
  marketplace: [harvest(2.1, 2.6), flock(5.3, 1.5), flock(1, 4.4), herd(6.6, 7.5, 1.1, 0.8), stroll(5.4, 8, 1, 0.8), herd(3.4, 3.4, 1, 0.8), flock(7.9, 5.6)],
  /** The map of a region, where a road winds between its levels. */
  path: [harvest(2.9, 6.3), herd(6.2, 2.7, 1.1, 0.7), flock(4.4, 5.2), stroll(6.9, 8, 1, 0.8), flock(1.3, 7.9)],
  world: [harvest(2.1, 7), herd(6.3, 6, 1, 0.7), flock(6.2, 3.2), stroll(4.5, 2.7, 0.9, 0.7), flock(2.9, 5)],
};

/** The groups that have room between these roads and buildings. */
export function villagersFor(map: string, roads: Tile[][], places: Tile[]): Villager[] {
  const lines = [...places.map((place) => [place, place]), ...roads.flatMap((road) => road.slice(1).map((to, i) => [road[i], to]))];
  return (GROUPS[map] ?? MEADOWS).filter((group) => group.flatMap(spotsOf).every((spot) => lines.every(([from, to]) => distanceToLine(spot, from, to) >= CLEARANCE))).flat();
}

export function villagersAt(villagers: Villager[], seconds: number): Figure[] {
  return villagers.map((villager, i): Figure => {
    if (villager.does === 'lies') return { art: 'field', at: villager.at };
    if (villager.does === 'works') return { art: `${villager.who}_${villager.faces}_work_${SWING[Math.floor(seconds * SWINGS_PER_SECOND + i * 3) % SWING.length]}` as LifeArt, at: villager.at };
    if (villager.does === 'grazes') {
      const walksFor = AMBLE / TILES_PER_SECOND;
      const round = (seconds + i * 1.7) % (2 * (GRAZES_FOR + walksFor));
      const isBack = round >= GRAZES_FOR + walksFor;
      const walked = Math.max(0, (round % (GRAZES_FOR + walksFor)) - GRAZES_FOR) * TILES_PER_SECOND;
      const at = amble(villager.at, villager.faces, isBack ? AMBLE - walked : walked);
      const pose = walked ? WALK[Math.floor(walked * STEPS_PER_TILE) % WALK.length] : (`graze_${(Math.floor(seconds * BITES_PER_SECOND + i / 2) % 2) as 0 | 1}` as const);
      return { art: `${villager.who}_${isBack ? BACK[villager.faces] : villager.faces}_${pose}`, at };
    }
    const { at, heading, distance } = walk(villager.loop, seconds * TILES_PER_SECOND - villager.behind);
    return { art: `${villager.who}_${heading}_${WALK[Math.floor(distance * STEPS_PER_TILE) % WALK.length]}`, at };
  });
}

function amble({ col, row }: Tile, heading: Heading, far: number): Tile {
  const [cols, rows] = { se: [1, 0], nw: [-1, 0], sw: [0, 1], ne: [0, -1] }[heading];
  return tile(col + cols * far, row + rows * far);
}

/** Where a loop leads after this many tiles. */
function walk(loop: Tile[], tiles: number): { at: Tile; heading: Heading; distance: number } {
  const sides = loop.map((from, i) => ({ from, to: loop[(i + 1) % loop.length] })).map(({ from, to }) => ({ from, to, length: Math.abs(to.col - from.col) + Math.abs(to.row - from.row) }));
  const around = sides.reduce((sum, { length }) => sum + length, 0);
  const distance = ((tiles % around) + around) % around;
  let left = distance;
  for (const { from, to, length } of sides) {
    if (left <= length) return { at: tile(from.col + ((to.col - from.col) * left) / length, from.row + ((to.row - from.row) * left) / length), heading: headingOf(from, to), distance };
    left -= length;
  }
  throw new Error('A loop ends where it started');
}

/** Where a villager can be. For a loop also points between its corners, because a road can cross it there. */
export function spotsOf(villager: Villager): Tile[] {
  if (villager.does === 'grazes') return [villager.at, amble(villager.at, villager.faces, AMBLE)];
  if (villager.does !== 'walks') return [villager.at];
  const { loop } = villager;
  return loop.flatMap((from, i) => {
    const to = loop[(i + 1) % loop.length];
    return Array.from({ length: 10 }, (_, step) => tile(from.col + ((to.col - from.col) * step) / 10, from.row + ((to.row - from.row) * step) / 10));
  });
}

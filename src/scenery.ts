// The mountains, forests and rocks between the roads. Every level has other roads, so they are placed where there is room.
// The same level always looks the same.
import { type NatureArt, SHEETS } from './art';
import { GRID, TILE_H, TILE_W, type Tile, distanceToLine } from './iso';
import { REGIONS } from './levels';

export interface Thing {
  art: NatureArt;
  at: Tile;
  size: number;
}

/** How large a group is, how many of it fit on a board at most, how far apart they stay, and how much of the ground it takes, in tiles. */
interface Group {
  arts: NatureArt[];
  most: number;
  apart: number;
  radius: number;
  /** How much rather it stands at the edge of the board than between the roads. Mountains also stay at the back. */
  edge: number;
  back?: number;
  /** Tiles to the nearest building of the level and to its name, so that nobody takes a farmhouse for one of them. */
  away?: number;
}

/** Tiles from the middle of a road to its side. */
const ROAD = 0.45;
/** Where the name of a building is, in world units from its middle. */
const NAME_SPOTS = [-60, 0, 60].flatMap((x) => [40, 66, 90].map((y) => ({ col: (x / (TILE_W / 2) + y / (TILE_H / 2)) / 2, row: (y / (TILE_H / 2) - x / (TILE_W / 2)) / 2 })));

type Wood = 'pines' | 'oaks';
const SINGLE = { pines: 'pine', oaks: 'oak' } as const;

/** From large to small, because the small ones fit in the room that is left. */
function groups(peaks: NatureArt[], hills: NatureArt[], wood: Wood, rocks: NatureArt[], homes: NatureArt[], props: NatureArt[]): Group[] {
  return [
    { arts: peaks, most: 6, apart: 1.25, radius: 0.62, edge: 1, back: 1 },
    { arts: homes, most: homes.length, apart: 3, radius: 0.36, edge: 0.3, away: 1.9 },
    { arts: props, most: 4, apart: 1.6, radius: 0.3, edge: 0 },
    { arts: hills, most: 4, apart: 2, radius: 0.55, edge: 0.6 },
    { arts: [`${wood}_large`, `${wood}_medium`], most: 24, apart: 0.9, radius: 0.46, edge: 0.7 },
    { arts: [`${wood}_small`], most: 20, apart: 0.75, radius: 0.36, edge: 0.3 },
    { arts: rocks, most: 12, apart: 1.1, radius: 0.18, edge: 0 },
    { arts: [SINGLE[wood]], most: 36, apart: 0.5, radius: 0.16, edge: 0 },
  ];
}

const GREEN_PEAKS: NatureArt[] = ['green_peak_a', 'peak_b', 'green_peak_c', 'green_peak_b'];
const PEAKS: NatureArt[] = ['peak_b', 'peak_c', 'peak_a'];
const ROCKS: NatureArt[] = ['rock_c', 'rock_d', 'rock_e', 'rock_b'];
const THEMES: Record<string, Group[]> = {
  marketplace: groups(GREEN_PEAKS, ['hills_a', 'hills_c'], 'oaks', ROCKS, ['mill', 'cottage', 'well'], ['logs', 'barrow']),
  'town-keep': groups(GREEN_PEAKS, ['hills_a', 'hills_b'], 'pines', ROCKS, ['cottage', 'well'], ['barrow', 'logs']),
  harbor: groups(PEAKS, ['hills_c'], 'oaks', ROCKS, ['cottage'], ['casks', 'boxes']),
  'clock-tower': groups(['peak_b', 'green_peak_b', 'peak_c'], ['hills_b', 'hills_a'], 'oaks', ROCKS, ['cottage'], ['barrow']),
  shipyard: groups(['peak_c', 'peak_a', 'peak_b'], ['hills_b'], 'pines', ROCKS, [], ['logs', 'blocks', 'boxes']),
  // Nothing grows here but what the fire left.
  volcano: [
    { arts: ['dark_peak_a', 'dark_peak_c', 'dark_peak_b'], most: 12, apart: 1.25, radius: 0.62, edge: 0.8, back: 0.7 },
    { arts: ['stumps'], most: 12, apart: 1.2, radius: 0.36, edge: 0.2 },
    { arts: ['dark_rock_a', 'dark_rock_d', 'dark_rock_e'], most: 26, apart: 0.7, radius: 0.18, edge: 0 },
  ],
  treasury: groups(['green_peak_b', 'peak_c', 'green_peak_a'], ['hills_c', 'hills_a'], 'pines', ROCKS, ['well'], ['boxes', 'blocks', 'casks']),
};

/** What stands on a board or a map with these roads, buildings, people and animals. `region` is "world" for the map of the island. */
export function sceneryFor(region: string, roads: Tile[][], places: Tile[], villagers: Tile[]): Thing[] {
  const chance = random(places.reduce((sum, { col, row }) => sum * 31 + col * 7 + row, region.length));
  const lines = [...places.map((place) => [place, place]), ...roads.flatMap((road) => road.slice(1).map((to, i) => [road[i], to]))];
  const names = places.flatMap(({ col, row }) => NAME_SPOTS.map((spot) => ({ col: col + spot.col, row: row + spot.row })));
  const things: (Thing & { radius: number })[] = [];

  /** Nothing stands on a road, a name or a villager, or hides what is behind it. */
  const isFree = (at: Tile, radius: number, height: number) => {
    if (things.some((thing) => distance(thing.at, at) < (thing.radius + radius) * 0.85)) return false;
    if (names.some((name) => distance(name, at) < radius * 0.6 + 0.1)) return false;
    // A point this many tiles further back is behind a part of it that is this high.
    for (let behind = 0; behind <= height / TILE_H; behind += 0.15) {
      const spot = { col: at.col - behind, row: at.row - behind };
      const wide = behind ? radius * 0.7 : radius;
      if (lines.some(([from, to]) => distanceToLine(spot, from, to) < wide + ROAD)) return false;
      if (villagers.some((villager) => distance(villager, spot) < wide + 0.3)) return false;
    }
    return true;
  };

  const themes = region === 'world' ? REGIONS.map(({ id }) => id) : [region];
  for (const theme of themes) {
    for (const { arts, most, apart, radius, edge, back = 0, away = 0 } of THEMES[theme]) {
      const spots = Array.from({ length: 700 }, () => {
        // Shadows fall along the columns, and should not fall off the board.
        const shadow = radius * 0.9;
        const at = { col: radius - 0.45 + chance() * (GRID - 0.1 - 2 * radius - shadow), row: radius - 0.45 + chance() * (GRID - 0.1 - 2 * radius) };
        const inside = Math.min(at.col, at.row, GRID - 1 - at.col, GRID - 1 - at.row);
        return { at, rank: chance() * 1.5 + edge * inside + back * (at.col + at.row) * 0.5 };
      }).sort((a, b) => a.rank - b.rank);
      let count = 0;
      for (const { at } of spots) {
        if (count >= most / (region === 'world' ? 2 : 1)) break; // on the island a region is small
        if (region === 'world' && nearestRegion(at) !== theme) continue;
        if (places.some(({ col, row }) => distance({ col, row }, at) < away || distance({ col: col + 1.5, row: row + 1.5 }, at) < away)) continue;
        const art = arts[count % arts.length];
        const size = 0.85 + chance() * 0.3;
        if (things.some((thing) => arts.includes(thing.art) && distance(thing.at, at) < apart)) continue;
        if (!isFree(at, radius * size, SHEETS.nature.data.frames[art].height * size)) continue;
        things.push({ art, at, size, radius: radius * size });
        count++;
      }
    }
  }
  return things.map(({ art, at, size }) => ({ art, at, size }));
}

function nearestRegion(tile: Tile): string {
  return REGIONS.reduce((nearest, region) => (distance(region.at, tile) < distance(nearest.at, tile) ? region : nearest)).id;
}

function distance(a: Tile, b: Tile): number {
  return Math.hypot(a.col - b.col, a.row - b.row);
}

/** Random numbers from 0 to 1 that are the same every time (mulberry32). */
export function random(seed: number): () => number {
  let state = Math.round(seed * 1000) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

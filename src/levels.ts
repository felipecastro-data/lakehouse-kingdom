import type { CaseLevel } from './case';
import type { Level } from './simulation';
import type { Tile } from './iso';

/** A builder level, where the player builds a road, or a case, where the player reads clues and chooses settings. */
export type AnyLevel = Level | CaseLevel;

export interface Region {
  /** Its levels are the files in src/levels whose names start with it, and its board is src/assets/<id>-board.webp. */
  id: string;
  name: string;
  /** The exam section it teaches, and how much of the exam that is. */
  exam: string;
  about: string;
  /** Its building on the map of the island. */
  building: string;
  /** Where it is on that map. The same spots color the ground in art/render.py. */
  at: Tile;
  levels: AnyLevel[];
}

// TypeScript reads the JSON's words as plain text, not as station types. The level tests cover the content.
const files = import.meta.glob<AnyLevel>('./levels/*.json', { eager: true, import: 'default' });

/** In the order of the path. "01" sorts before "boss", so the boss comes last. */
function levelsOf(region: string): AnyLevel[] {
  return Object.keys(files).filter((path) => path.startsWith(`./levels/${region}-`)).sort().map((path) => files[path]);
}

/** In the order of the exam guide, which is also the order of the road on the map. */
export const REGIONS: Region[] = [
  { id: 'town-keep', name: 'Town Keep', exam: 'Databricks Intelligence Platform, 6% of the exam', about: 'The heart of the kingdom. Learn what the platform is made of, and which workers to hire for which job.', building: 'castle', at: { col: 4.5, row: 4.7 } },
  { id: 'harbor', name: 'The Harbor', exam: 'Data Ingestion and Loading, 21% of the exam', about: 'Ships bring raw data from everywhere. Land every crate exactly once.', building: 'ship', at: { col: 3.2, row: 8.2 } },
  { id: 'marketplace', name: 'The Marketplace', exam: 'Data Transformation and Modeling, 22% of the exam', about: 'Raw ore arrives from the mines (bronze), is refined in workshops (silver) and is sold to customers (gold).', building: 'market', at: { col: 6.3, row: 7.6 } },
  { id: 'clock-tower', name: 'The Clock Tower', exam: 'Working with Lakeflow Jobs, 16% of the exam', about: 'Every job in the kingdom starts here: in the right order, at the right time, and again when it fails.', building: 'clock', at: { col: 8.4, row: 5 } },
  { id: 'shipyard', name: 'The Shipyard', exam: 'Implementing CI/CD, 10% of the exam', about: 'Pipelines are built on one slipway, tested on the next, and launched from the last.', building: 'distinct', at: { col: 8.2, row: 1.6 } },
  { id: 'volcano', name: 'The Volcano', exam: 'Troubleshooting, Monitoring, and Optimization, 10% of the exam', about: 'Things overheat here. Read the signs, find the cause and cool it down.', building: 'volcano', at: { col: 5, row: 0.9 } },
  { id: 'treasury', name: 'The Treasury', exam: 'Governance and Security, 15% of the exam', about: 'Who may see what, and who may touch it.', building: 'vault', at: { col: 1.2, row: 3 } },
].map((region) => ({ ...region, levels: levelsOf(region.id) }));

export function isCase(level: AnyLevel): level is CaseLevel {
  return 'engine' in level && level.engine === 'case';
}

/** The builder levels, for their tests. */
export const LEVELS = REGIONS.find(({ id }) => id === 'marketplace')!.levels as Level[];
export const [MARKETPLACE_01, MARKETPLACE_02, MARKETPLACE_03, MARKETPLACE_04, MARKETPLACE_05, MARKETPLACE_06, MARKETPLACE_07, MARKETPLACE_BOSS] = LEVELS;

// The counters of level 6: each customer reads a query through a view, a materialized view, a streaming table or a table.
// It replays the events of a day and records what silver and every counter hold after each one.
import { GRID, type Tile } from './iso';
import type { CodeLine, Input, Issue, Level, Round, Row, Run, Station, Value } from './simulation';

export type GoldObject = 'view' | 'materialized view' | 'streaming table' | 'table';

/** The query behind a counter, and what its customer needs from the answer. */
export interface Gold {
  type: 'gold';
  /** Not chosen yet when it is missing. */
  object?: GoldObject;
  /** Its name in Unity Catalog. */
  target: string;
  from: string;
  /** The first column identifies a row of the answer. */
  select: string[];
  where?: { column: string; value: Value };
  /** One row per value of the first column, with the total of the second. */
  sum?: string;
  join?: { table: string; on: string };
  /** Current to the second, current to the last bell, every row that ever came, or as it was at the opening. */
  needs: 'now' | 'bell' | 'ever' | 'opening';
}

/** Something that happens during a day. Tables are named as in the round's inputs. */
export interface Happens {
  time: string;
  name: string;
  /** The objects are created. */
  open?: boolean;
  add?: Record<string, Value[][]>;
  /** Changes one row, found by its first column. */
  update?: { table: string; key: Value; set: Record<string, Value> }[];
  /** The files of these tables are deleted. */
  sweep?: string[];
  /** Materialized views and streaming tables refresh. */
  bell?: boolean;
  /** The customers who need this kind of answer ask for it. */
  ask?: ('now' | 'bell')[];
}

export interface Counter {
  /** What the object stores, or a view's answer while it is given. */
  rows: Row[];
  /** Set by the last question: rows with a wrong value, and rows that should have been there. */
  wrong: Set<string>;
  missing: Row[];
  /** What a wrong or missing row should be. */
  needed: Map<string, Row>;
  answer?: 'right' | 'wrong';
  /** The changed row that made the refresh of a streaming table fail. */
  failedOn?: Row;
}

/** Everything on the board after an event. `sources` follows the round's inputs, and `counters` the build. */
export interface Scene {
  time: string;
  name: string;
  sources: Row[][];
  counters: Counter[];
}

export function hasCounters(round: Round): boolean {
  return round.shipments[0].day !== undefined;
}

export function goldOf(station: Station): Gold {
  return station.op as Gold;
}

/** Runs every day up to and including `day`, because the objects keep what they stored. Only the last day is recorded. */
export function goldRun(round: Round, stations: Station[], day: number): Run {
  const { inputs, shipments } = round;
  const sources = new Map(inputs.map((input, i) => [input.table, shipments[0].rows[i].map((values) => toRow(input, values))]));
  /** Every row that ever came in, for the customer who wants them all. */
  const ever = new Map([...sources].map(([table, rows]) => [table, [...rows]]));
  let opening = sources;
  let lastBell = '';
  /** Tables whose existing rows changed, with the changed row. */
  const changed = new Map<string, Row>();
  /** What each streaming table has read. */
  const seen = stations.map((): Row[] => []);
  let counters = stations.map(emptyCounter);
  const issues: Issue[] = [];
  const steps: Run['steps'] = [];
  const snapshot = (time: string, name: string): Scene => ({ time, name, sources: inputs.map(({ table }) => [...sources.get(table)!]), counters: counters.map((counter) => ({ ...counter })) });
  let start = snapshot('', '');

  if (stations.every((station) => goldOf(station).object)) {
    for (const [index, { day: events }] of shipments.slice(0, day + 1).entries()) {
      if (index > 0) counters = counters.map(({ rows, failedOn }, i) => ({ ...emptyCounter(), rows: goldOf(stations[i]).object === 'view' ? [] : rows, failedOn }));
      const recording = index === day;
      start = snapshot('', '');
      for (const event of events!) {
        const step = steps.length;
        // A view stores nothing, so its answer is gone after the question. Only its mistakes stay in sight.
        counters = counters.map((counter, i) => (goldOf(stations[i]).object === 'view' ? { ...counter, rows: counter.rows.filter(({ id }) => counter.wrong.has(id)) } : counter));

        for (const [table, rows] of Object.entries(event.add ?? {})) {
          const added = rows.map((values) => toRow(inputs.find((input) => input.table === table)!, values));
          sources.set(table, [...sources.get(table)!, ...added]);
          ever.set(table, [...ever.get(table)!, ...added]);
        }
        for (const { table, key, set } of event.update ?? []) {
          const [column] = inputs.find((input) => input.table === table)!.columns;
          const replace = (row: Row) => (row.values[column.name] === key ? { ...row, values: { ...row.values, ...set } } : row);
          sources.set(table, sources.get(table)!.map(replace));
          changed.set(table, sources.get(table)!.find(({ values }) => values[column.name] === key)!);
        }
        for (const table of event.sweep ?? []) sources.set(table, []);

        if (event.open) opening = new Map(sources);
        if (event.bell) lastBell = event.time;
        if (event.open || event.bell) {
          counters = counters.map((counter, i) => {
            const query = goldOf(stations[i]);
            const { object, from } = query;
            if (object === 'view' || (object === 'table' && !event.open) || counter.failedOn) return counter;
            if (object !== 'streaming table') return { ...counter, rows: keep(counter.rows, answer(query, i, sources)) };
            const problem = changed.get(from);
            if (problem) {
              if (recording) issues.push({ kind: 'error', step, plot: i, row: problem.id, rowName: problem.name, message: `${stations[i].name}: the refresh failed. A row that was already in ${from} changed, and a stream only accepts new rows.` });
              return { ...counter, failedOn: problem };
            }
            const fresh = sources.get(from)!.filter(({ id }) => !seen[i].some((row) => row.id === id));
            seen[i].push(...fresh);
            // A total is kept up to date. Every other row is finished once it is written.
            const rows = query.sum ? answer(query, i, new Map([[from, seen[i]]])) : [...counter.rows, ...answer(query, i, new Map([...sources, [from, fresh]]))];
            return { ...counter, rows: keep(counter.rows, rows) };
          });
        }

        if (event.ask) {
          counters = counters.map((counter, i) => {
            const query = goldOf(stations[i]);
            if (!event.ask!.includes(query.needs === 'now' ? 'now' : 'bell')) return counter;
            const rows = query.object === 'view' ? answer(query, i, sources) : counter.rows;
            const needed = answer(query, i, query.needs === 'ever' ? new Map([...sources, [query.from, ever.get(query.from)!]]) : query.needs === 'opening' ? opening : sources);
            const missing = needed.filter(({ id }) => !rows.some((row) => row.id === id));
            const wrong = rows.filter((row) => !needed.some((other) => isSame(row, other)));
            if (recording && !counter.failedOn) {
              const message = `${stations[i].name}: ${reason(query, lastBell)}`;
              for (const row of wrong) issues.push({ kind: 'changed', step, plot: i, row: row.id, rowName: row.name, message });
              for (const row of missing) issues.push({ kind: 'lost', step, plot: i, row: row.id, rowName: row.name, message });
            }
            return { ...counter, rows, missing, wrong: new Set(wrong.map(({ id }) => id)), needed: new Map(needed.map((row) => [row.id, row])), answer: missing.length || wrong.length || counter.failedOn ? 'wrong' : 'right' };
          });
        }
        if (recording) steps.push({ plot: -1, station: stations[0], outcomes: [], types: {}, scene: snapshot(event.time, event.name) });
      }
    }
  }
  return { inputs: [], steps, output: [], stopped: false, issues, start };
}

function emptyCounter(): Counter {
  return { rows: [], wrong: new Set(), missing: [], needed: new Map() };
}

function toRow({ table, noun, nameColumn, columns, goods }: Input, values: Value[]): Row {
  const label = String(values[columns.findIndex(({ name }) => name === nameColumn)]);
  return { id: `${table} ${label}`, name: `${noun} ${label}`, tag: tagOf(label), goods, values: Object.fromEntries(columns.map(({ name }, i) => [name, values[i]])) };
}

/** Short enough for the sign of a wagon: a whole number, or a first letter. */
function tagOf(label: string): string {
  return Number(label) ? label : label[0];
}

/** What the query returns from these tables. Its rows get ids of their own, because several counters can show the same order. */
function answer({ from, select, where, sum, join }: Gold, plot: number, tables: Map<string, Row[]>): Row[] {
  const [key] = select;
  const rows = tables.get(from)!.filter(({ values }) => !where || values[where.column] === where.value);
  const others = join && tables.get(join.table)!;
  const joined = rows.map(({ name, values }) => ({ name, values: { ...others?.find((other) => other.values[join!.on] === values[join!.on])?.values, ...values } as Row['values'] }));
  if (!sum) return joined.map(({ name, values }) => ({ id: `${plot} ${values[key]}`, name, tag: tagOf(String(values[key])), goods: 'gold', values: Object.fromEntries(select.map((column) => [column, values[column]])) }));
  return [...Map.groupBy(joined, ({ values }) => values[key])].map(([group, members]) => ({
    id: `${plot} ${group}`,
    name: String(group),
    tag: tagOf(String(group)),
    goods: 'gold',
    values: { [key]: group, [sum]: members.reduce((total, { values }) => total + (values[sum] as number), 0) },
  }));
}

function isSame(a: Row, b: Row): boolean {
  return a.id === b.id && Object.keys(a.values).every((column) => a.values[column] === b.values[column]);
}

/** The new rows, but the very same object for a row that did not change, so the board only shows real changes. */
function keep(old: Row[], rows: Row[]): Row[] {
  return rows.map((row) => old.find((other) => isSame(other, row)) ?? row);
}

/** Why an answer is wrong. Only objects that can fail a customer get here. */
function reason({ object, needs, from }: Gold, lastBell: string): string {
  if (object === 'table') return 'the table was written at the opening, and nobody wrote to it again. It does not know what came later.';
  if (needs === 'ever') return `the ${object} takes its result from the files that are there now, and these scrolls were swept away.`;
  if (needs === 'opening') return `the ${object} follows every change in ${from}, so the closed book changed too.`;
  if (needs === 'now') return `the ${object} was last refreshed at ${lastBell}, and this came later.`;
  return 'the streaming table handled these rows once, when they arrived. It did not go back when a customer moved.';
}

/** The SQL that creates every counter's object. */
export function goldCode(level: Level, stations: Station[]): CodeLine[] {
  return stations.flatMap((station, plot) => {
    const { object, target, from, select, where, sum, join } = goldOf(station);
    const { inputs } = level.rounds.at(-1)!;
    const source = inputs.find(({ table }) => table === from)!.path ? `read_files(\n  '${inputs.find(({ table }) => table === from)!.path}',\n  format => 'json')` : from;
    const text = !object
      ? `-- "${station.name}" still needs its object`
      : [
          `CREATE ${object === 'streaming table' ? 'OR REFRESH ' : ''}${object.toUpperCase()} ${target}`,
          ...(object === 'materialized view' || object === 'streaming table' ? ['  SCHEDULE EVERY 1 HOUR'] : []),
          `AS SELECT ${select.join(', ')}${sum ? `, sum(${sum}) AS ${sum}` : ''}`,
          `FROM ${object === 'streaming table' ? 'STREAM ' : ''}${source}`,
          ...(join ? [`JOIN ${join.table} USING (${join.on})`] : []),
          ...(where ? [`WHERE ${where.column} = '${where.value}'`] : []),
          ...(sum ? [`GROUP BY ${select[0]}`] : []),
        ].join('\n') + ';';
    return [...text.split('\n').map((line) => ({ text: line, plot })), { text: '' }];
  });
}

/** Tiles between the roads of two counters. */
const LANE = 2.1;

/**
 * Where the tables stand, in the order of the inputs, and the road to every counter.
 * Counters that read the same table share its road until they branch off. A table that is joined stands beside the road, on the way.
 */
export function counterRoads(round: Round, stations: Station[]): { sources: Tile[]; roads: Tile[][] } {
  const queries = stations.map(goldOf);
  const rowOf = (lane: number) => (GRID - 1 - (stations.length - 1) * LANE) / 2 + lane * LANE;
  const sources = round.inputs.map(({ table }): Tile => {
    const joined = queries.findIndex(({ join }) => join?.table === table);
    if (joined >= 0) return { col: 3.25, row: rowOf(joined) };
    const lanes = queries.flatMap(({ from }, lane) => (from === table ? [lane] : []));
    return { col: 1, row: rowOf((lanes[0] + lanes.at(-1)!) / 2) };
  });
  const roads = queries.map(({ from }, lane) => {
    const source = sources[round.inputs.findIndex(({ table }) => table === from)];
    const row = rowOf(lane);
    return [source, { col: source.row === row ? 4.25 : source.col, row }, { col: 7.5, row }];
  });
  return { sources, roads };
}

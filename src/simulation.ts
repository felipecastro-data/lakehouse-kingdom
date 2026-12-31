// Runs a pipeline on a shipment and records every step. Nothing here uses Phaser or the page.
// It copies Spark's behaviour with ANSI mode on, the default from Databricks Runtime 17.
import { type Gold, type Happens, type Scene, goldCode, goldRun, hasCounters } from './gold';
import { type SummaryObject, findMedallionIssues, gateStep, goldProblem, isMedallion, lazyInGold, medallionCode } from './medallion';
import { type Expect, hasRules, qualityCode, qualityRun } from './quality';
import { type Load, type Stage, type Tuning, tunedRun, tuningCode } from './tuning';

export type ColumnType = 'INT' | 'STRING' | 'BIGINT' | 'DECIMAL(10,2)' | 'DOUBLE' | 'ARRAY<STRING>';
export type Value = string | number | string[] | null;
export type Types = Record<string, ColumnType>;

/** What a wagon carries, so that different kinds of data look different. The pictures are made in art/render.py. */
export type Goods = 'ore' | 'gold' | 'stone' | 'lumber' | 'crates' | 'sacks' | 'barrels' | 'scrolls';

/** One wagon. The id stays the same from the mine to the store, and a copy made on the way gets its own. */
export interface Row {
  id: string;
  /** For sentences, such as "Order 101". */
  name: string;
  /** Short enough to write on the sign of a wagon. */
  tag: string;
  goods: Goods;
  values: Record<string, Value>;
}

export type Op =
  | { type: 'cast'; column: string; to: ColumnType; strict: boolean }
  /** Without a column, a null in any column drops the row. */
  | { type: 'drop_nulls'; column?: string }
  /** `orNull` also keeps the rows where the column is empty. */
  | { type: 'not_equal'; column: string; value: string; orNull?: boolean }
  | { type: 'rename'; column: string; to: string }
  | { type: 'drop_column'; column: string }
  /** Text with commas becomes a list. */
  | { type: 'split'; column: string }
  | { type: 'array_remove'; column: string; value: string }
  /** One row per item of a list, in a new column. `outer` keeps rows whose list is empty or missing. */
  | { type: 'explode'; column: string; as: string; outer: boolean }
  | { type: 'fill_null'; column: string; value: number }
  /** Rows are repeats when they agree on every column, or only on the columns in `on`. */
  | { type: 'distinct'; on?: string[] }
  /** One row per group. `aggs` holds the SQL of each new column, such as "count(*)". */
  | { type: 'aggregate'; by: string[]; aggs: Record<string, string>; object?: SummaryObject }
  /** Gates bring in the table of their side road. */
  | { type: 'union'; as: string; byName: boolean }
  | { type: 'join'; as: string; how: JoinType; left: 'road' | 'side'; on: string[]; take: string[] }
  /** Only on the fixed road of a tuning round. */
  | { type: 'read' }
  | Tuning
  /** Only behind a counter. */
  | Gold
  /** Only at the gate of a round with rules. */
  | Expect;

export type JoinType = 'inner' | 'left' | 'right' | 'full' | 'cross';

/** Something the player chooses on a station. Each option fills in a part of the operation. */
export interface Setting {
  name: string;
  /** `cost` is added to the cost of the station. */
  options: { id: string; name: string; set: Record<string, unknown>; cost?: number }[];
  /** The option of the first setting that makes this one meaningless: a cross join has no key. */
  notFor?: string;
}

export interface Station {
  id: string;
  name: string;
  cost: number;
  op: Op;
  settings?: Setting[];
}

/** A table that comes in from a mine or a town. The first one starts the road, and the others join it at a gate. */
export interface Input {
  table: string;
  /** Its name in the code. */
  variable: string;
  /** Its name on the board. */
  name: string;
  /** What one row is, such as "Order", and the column that names it. */
  noun: string;
  nameColumn: string;
  columns: { name: string; type: ColumnType }[];
  /** The building it comes from. */
  art: 'mine' | 'mine_south' | 'town';
  goods: Goods;
  /** The folder it is read from, when it is a set of files and not a table. */
  path?: string;
  /** The plot where its road meets the main one. */
  gate?: number;
}

export interface StoreColumn {
  name: string;
  type: ColumnType;
  required: boolean;
}

export interface Shipment {
  name: string;
  /** The rows of every input, with values in the order of its columns. */
  rows: Value[][][];
  /** Values in the order of the store's columns. The first one identifies the row. */
  expected: Value[][];
  /** Instead of rows, in a tuning round. */
  load?: Load;
  /** What happens during this day, in a round with counters. The next day goes on where this one ended. */
  day?: Happens[];
  /** In a round with rules: the keys of the rows that each rule has to report, or null when nobody asked. */
  report?: (Value[] | null)[];
  /** The right result of this shipment is a stopped update. */
  stops?: boolean;
}

export interface Round {
  name: string;
  intro: string;
  goals: string[];
  inputs: Input[];
  start: Build;
  stations: string[];
  /** The plot of the silver gate, on a road that goes on to gold. */
  silver?: number;
  /** In a tuning round these stations stay on the road, and the build holds only the foreman's desk. */
  road?: string[];
  budget?: number;
  hints?: string[];
  /** What the store at the end of the road accepts. */
  store: StoreColumn[];
  shipments: Shipment[];
}

export interface Level {
  id: string;
  region: string;
  /** Its building on the region's path, by its name in the art. */
  building: string;
  title: string;
  target: string;
  stations: Station[];
  rounds: Round[];
  /** Read before the level starts. It explains the job and what is new, but not the trap. */
  briefing: { story: string; learn: string; tips: string[] };
  /** The third star: what would one change do to the last shipment of the last round? */
  prediction: { question: string; options: string[]; answer: number; explanation: string; build: Build };
  recap: { text: string[]; code: string; docs: { name: string; url: string }[] };
}

/**
 * One station id per plot, or null for an empty plot.
 * A station with settings has the chosen options after its id, as in "join:left,orders,both". An empty one is not chosen yet.
 */
export type Build = (string | null)[];

/** `stopped` rows were fine, but another row's error ended the run. */
export type Status = 'passed' | 'changed' | 'dropped' | 'error' | 'stopped' | 'copied' | 'used' | 'merged' | 'counted';

/** `copied` rows are extra copies made here. `used` rows came in from the side, and only their values travel on. `merged` rows became part of the group in `after`. `counted` rows broke a rule and went on. */
export interface Outcome {
  status: Status;
  /** The input it comes from, when it enters the road here. */
  side?: number;
  before: Row;
  after: Row;
}

export interface Step {
  plot: number;
  station: Station;
  outcomes: Outcome[];
  /** Column types when the rows leave the station. */
  types: Types;
  /** In a tuning round: how long the work took, and how it was shared out. */
  stage?: Stage;
  /** In a round with counters: everything on the board after this event. */
  scene?: Scene;
  /** In a round with rules: every row that broke this one. */
  broke?: Row[];
}

export interface Issue {
  kind: 'error' | 'type' | 'lost' | 'empty' | 'invented' | 'unexpected' | 'changed' | 'repeated' | 'no_order' | 'late' | 'slow' | 'refused_broadcast' | 'count' | 'stale';
  /** The step that caused it. A number equal to `steps.length` means the store. */
  step: number;
  /** The counter it is about. */
  plot?: number;
  row?: string;
  rowName?: string;
  /** The same for every row with the same problem, so they can be listed together. */
  message: string;
}

export interface Run {
  inputs: { rows: Row[]; types: Types; gate?: number }[];
  steps: Step[];
  /** The rows at the store. Empty when an error stopped the run. */
  output: Row[];
  stopped: boolean;
  /** The plot whose station Spark refused before any row moved, because its column is missing or has the wrong type. */
  refusedAt?: number;
  /** In the order they happened. No issues means the shipment is correct. */
  issues: Issue[];
  /** In a round with counters: the board before the first event. */
  start?: Scene;
}

/** The station on a plot, with the chosen settings filled in. */
export function stationById(level: Level, id: string): Station {
  const [name, choices = ''] = id.split(':');
  const station = level.stations.find((candidate) => candidate.id === name);
  if (!station) throw new Error(`Level ${level.id} has no station "${name}"`);
  if (!station.settings) return station;
  const chosen = choices.split(',');
  const options = station.settings.map((setting, i) => setting.options.find((option) => option.id === chosen[i]));
  const op = Object.assign({}, station.op, ...options.map((option) => option?.set)) as Op;
  // Each aggregate is its own setting, so together they fill one list.
  if (op.type === 'aggregate') op.aggs = Object.assign({}, (station.op as typeof op).aggs, ...options.map((option) => option?.set.aggs));
  // Every worker costs credits, so the number of workers and their size count together.
  if (op.type === 'tune') return { ...station, op, cost: (op.workers || 0) * (op.credits || 0) };
  return { ...station, op, cost: options.reduce((sum, option) => sum + (option?.cost ?? 0), station.cost) };
}

/** Where the pipeline ends, for sentences: "Silver" or "Gold". */
export function storeName({ target }: Level): string {
  return target[0].toUpperCase() + target.slice(1, target.indexOf('.'));
}

/** Whether every setting on this plot has been chosen. */
export function isReady(level: Level, id: string | null): boolean {
  if (id === null) return true;
  const chosen = (id.split(':')[1] ?? '').split(',');
  return (stationById(level, id).settings ?? []).every(({ notFor }, i) => (notFor !== undefined && chosen[0] === notFor) || Boolean(chosen[i]));
}

/** Whether a station belongs to its plot, so the player can only change its settings. */
export function isFixed({ start, stations }: Round, plot: number): boolean {
  const id = start[plot];
  return Boolean(id) && !stations.includes(id!.split(':')[0]);
}

/** The same station with one setting changed. */
export function choose(level: Level, id: string, setting: number, option: string): string {
  const [name, choices = ''] = id.split(':');
  const { settings = [] } = stationById(level, id);
  const chosen = settings.map((_, i) => (i === setting ? option : choices.split(',')[i] ?? ''));
  return `${name}:${chosen.map((choice, i) => (settings[i].notFor === chosen[0] ? '' : choice)).join(',')}`;
}

export function run(level: Level, round: Round, build: Build, shipment: Shipment): Run {
  if (round.road && shipment.load && isReady(level, build[0])) {
    return tunedRun(stationById(level, build[0]!).op as Tuning, shipment.load, round.road.map((id) => stationById(level, id)));
  }
  if (hasCounters(round)) return goldRun(round, build.map((id) => stationById(level, id!)), round.shipments.indexOf(shipment));
  const inputs = round.inputs.map((input, i) => ({ rows: toRows(input, shipment.rows[i], i), types: typesOf(input.columns), gate: input.gate }));
  // A station without its settings can't run yet, so everything waits at the start.
  if (!build.every((id) => isReady(level, id))) return { inputs, steps: [], output: [], stopped: false, issues: [] };
  if (hasRules(round)) return qualityRun(round, build.map((id) => stationById(level, id!)), shipment, inputs);

  const steps: Step[] = [];
  let { rows, types } = inputs[0];
  let stopped = false;
  for (const [plot, id] of build.entries()) {
    if (id === null) continue;
    const side = inputs.findIndex(({ gate }) => gate === plot);
    const isGold = isMedallion(round) && plot > round.silver!;
    const station = isGold ? lazyInGold(stationById(level, id)) : stationById(level, id);
    const problem = planProblem(station, types) ?? (isGold ? goldProblem(station, types, stationById(level, build.at(-1)!).op) : undefined);
    if (problem) {
      // Spark checks the whole plan first, so not even the stations before this one do any work.
      return { inputs, steps: [], output: [], stopped: true, refusedAt: plot, issues: [{ kind: 'error', step: 0, message: problem }] };
    }
    const step = side < 0 ? work(station, plot, rows, types) : meet(station, plot, rows, types, inputs[side], side);
    steps.push(step);
    types = step.types;
    // A set, because all the rows of a group leave as the same row.
    rows = [...new Set(step.outcomes.filter(({ status }) => status !== 'dropped' && status !== 'used').map(({ after }) => after))];
    stopped = step.outcomes.some(({ status }) => status === 'error');
    if (stopped) break;
  }

  const day = round.shipments.indexOf(shipment);
  const last = steps.at(-1)?.station.op;
  // A table keeps the result of the day it was made.
  const isStale = isMedallion(round) && day > 0 && last?.type === 'aggregate' && last.object === 'table';
  const result = { inputs, steps, output: stopped ? [] : isStale ? run(level, round, build, round.shipments[0]).output : rows, stopped };
  if (isMedallion(round) && !stopped) return { ...result, issues: findMedallionIssues(round, result, shipment, isStale) };
  return { ...result, issues: findIssues(level, round, result, types, shipment.expected) };
}

/**
 * The way of one wagon back to where it came from: its source, and what each step did to it.
 * A group starts at the step that made it, and `parts` are the rows it was made of.
 */
export function trace(run: Omit<Run, 'issues'>, id: string): { input: number; source: Row; parts?: Row[]; visits: { step: number; outcome: Outcome }[] } {
  const visits: { step: number; outcome: Outcome }[] = [];
  let current = id;
  for (let step = run.steps.length - 1; step >= 0; step--) {
    const { outcomes } = run.steps[step];
    const outcome = outcomes.find(({ status, before, after }) => (status === 'merged' ? before : after).id === current);
    const parts = outcomes.filter(({ status, after }) => status === 'merged' && after.id === current);
    if (parts.length) return { input: 0, source: parts[0].after, parts: parts.map(({ before }) => before), visits };
    if (!outcome) continue;
    visits.unshift({ step, outcome });
    current = outcome.before.id;
  }
  const input = run.inputs.findIndex(({ rows }) => rows.some((row) => row.id === current));
  return { input, source: run.inputs[input].rows.find((row) => row.id === current)!, visits };
}

export function costOf(level: Level, build: Build): number {
  return build.reduce((sum, id) => sum + (id === null ? 0 : stationById(level, id).cost), 0);
}

function typesOf(columns: { name: string; type: ColumnType }[]): Types {
  return Object.fromEntries(columns.map(({ name, type }) => [name, type]));
}

function toRows({ noun, nameColumn, columns, goods }: Input, rows: Value[][], input: number): Row[] {
  const seen: string[] = [];
  return rows.map((row) => {
    const values = Object.fromEntries(columns.map(({ name }, i) => [name, row[i]]));
    const label = String(values[nameColumn]);
    const repeats = seen.filter((other) => other === label).length;
    seen.push(label);
    return {
      // Two mines can send the same order, so the later tables need their own ids. One mine can also send it twice.
      id: `${label}${repeats ? `#${repeats + 1}` : ''}${input ? `@${input}` : ''}`,
      name: `${noun} ${label}${repeats ? ' (again)' : ''}`,
      tag: typeof values[nameColumn] === 'number' ? label : label[0],
      goods,
      values,
    };
  });
}

function work(station: Station, plot: number, rows: Row[], types: Types): Step {
  const { op } = station;
  if (op.type === 'distinct') {
    const seen = new Set<string>();
    const outcomes = rows.map((row): Outcome => {
      const content = JSON.stringify((op.on ?? Object.keys(types)).map((column) => row.values[column]));
      const repeat = seen.has(content);
      seen.add(content);
      return { status: repeat ? 'dropped' : 'passed', before: row, after: row };
    });
    return { plot, station, outcomes, types };
  }
  if (op.type === 'aggregate') {
    const groups = Map.groupBy(rows, ({ values }) => JSON.stringify(op.by.map((column) => values[column])));
    const outcomes = new Map<Row, Outcome>(); // by row, to keep the order in which they arrive
    for (const row of rows) outcomes.set(row, { status: 'merged', before: row, after: row });
    for (const members of groups.values()) {
      const keys = op.by.map((column) => members[0].values[column]);
      const values = Object.fromEntries([
        ...op.by.map((column, i) => [column, keys[i]]),
        ...Object.entries(op.aggs).map(([name, expression]) => [name, aggregate(expression, members)]),
      ]);
      const name = keys.map((key, i) => key ?? `no ${op.by[i]}`).join(', ');
      const group = { id: `group ${name}`, name, tag: keys.map((key) => (key === null ? '–' : String(key)[0])).join(''), goods: 'gold' as const, values };
      for (const member of members) outcomes.get(member)!.after = group;
    }
    return { plot, station, outcomes: [...outcomes.values()], types: typesAfter(op, types) };
  }
  if (op.type === 'union' || op.type === 'join') throw new Error(`"${station.id}" needs a second road`);
  if (op.type === 'read' || op.type === 'tune') throw new Error(`"${station.id}" only works in a tuning round`);
  if (op.type === 'gold') throw new Error(`"${station.id}" only works behind a counter`);
  if (op.type === 'expect') return gateStep(station, plot, rows, types);
  if (op.type === 'explode') {
    const outcomes = rows.flatMap((row): Outcome[] => {
      const list = row.values[op.column] as string[] | null;
      const items: Value[] = list?.length ? list : op.outer ? [null] : [];
      if (!items.length) return [{ status: 'dropped', before: row, after: row }];
      const [name] = row.name.split(': ');
      return items.map((item, i) => ({
        status: i ? 'copied' : 'changed',
        before: row,
        // The plot is part of the id, because a list can be exploded twice.
        after: { ...row, id: i ? `${row.id}*${plot + 1}.${i + 1}` : row.id, name: item === null ? name : `${name}: ${item}`, values: { ...row.values, [op.as]: item } },
      }));
    });
    return { plot, station, outcomes, types: typesAfter(op, types) };
  }
  const outcomes = rows.map((row) => workOnRow(op, row, types));
  if (outcomes.some(({ status }) => status === 'error')) {
    // Spark fails the whole write, so no row moves on.
    for (const outcome of outcomes) {
      if (outcome.status !== 'error') Object.assign(outcome, { status: 'stopped', after: outcome.before });
    }
    return { plot, station, outcomes, types };
  }
  return { plot, station, outcomes, types: typesAfter(op, types) };
}

/** The function and the column of an aggregate such as "count(DISTINCT customer)". */
function readAggregate(expression: string): { name: string; distinct: boolean; column: string } {
  const [, name, distinct, column] = /^(\w+)\((DISTINCT )?(\*|\w+)\)$/.exec(expression)!;
  return { name, distinct: Boolean(distinct), column };
}

function aggregate(expression: string, rows: Row[]): number | null {
  const { name, distinct, column } = readAggregate(expression);
  if (column === '*') return rows.length;
  // Every aggregate of a column skips its NULLs.
  const values = rows.map((row) => row.values[column]).filter((value) => value !== null);
  // The estimate is exact on a handful of rows.
  if (name === 'approx_count_distinct' || distinct) return new Set(values).size;
  if (name === 'count') return values.length;
  const sum = (values as number[]).reduce((total, value) => total + value, 0);
  return !values.length ? null : name === 'avg' ? sum / values.length : sum;
}

/** What Spark would say about a station before it moves any row. */
function planProblem({ name, op }: Station, types: Types): string | undefined {
  if (op.type === 'distinct') {
    const missing = op.on?.find((column) => !types[column]);
    // Spark's own error code here is an internal one, so there is none to show.
    return missing && `"${name}" compares the column ${missing}, which does not exist at that point.`;
  }
  if (op.type === 'aggregate') {
    const missing = Object.values(op.aggs).map((expression) => readAggregate(expression).column).find((column) => column !== '*' && !types[column]);
    return missing && `UNRESOLVED_COLUMN: "${name}" needs the column ${missing}, which does not exist at that point.`;
  }
  if (op.type !== 'split' && op.type !== 'array_remove' && op.type !== 'explode' && op.type !== 'not_equal' && op.type !== 'fill_null') return undefined;
  const type = types[op.column];
  if (!type) return `UNRESOLVED_COLUMN: "${name}" needs the column ${op.column}, which does not exist at that point.`;
  const needsList = op.type === 'array_remove' || op.type === 'explode';
  if (needsList && type !== 'ARRAY<STRING>') return `DATATYPE_MISMATCH: "${name}" needs ${op.column} to be a list, but at that point it is still ${type}.`;
  if (op.type === 'split' && type !== 'STRING') return `DATATYPE_MISMATCH: "${name}" needs ${op.column} to be text, but at that point it is ${type}.`;
  return undefined;
}

function typesAfter(op: Op, types: Types): Types {
  switch (op.type) {
    case 'cast':
      return { ...types, [op.column]: op.to };
    case 'split':
      return { ...types, [op.column]: 'ARRAY<STRING>' };
    case 'explode':
      return { ...types, [op.as]: 'STRING' };
    case 'rename':
      return renamed(types, op.column, op.to);
    case 'drop_column':
      return without(types, op.column);
    case 'aggregate':
      return Object.fromEntries([
        ...op.by.map((column) => [column, types[column]]),
        ...Object.entries(op.aggs).map(([name, expression]) => [name, readAggregate(expression).name === 'avg' ? 'DOUBLE' : 'BIGINT']),
      ]);
    default:
      return types;
  }
}

/** Keeps the order of the columns, as Spark does. */
function renamed<T>(columns: Record<string, T>, from: string, to: string): Record<string, T> {
  return Object.fromEntries(Object.entries(columns).map(([name, value]) => [name === from ? to : name, value]));
}

function without<T>(columns: Record<string, T>, column: string): Record<string, T> {
  return Object.fromEntries(Object.entries(columns).filter(([name]) => name !== column));
}

/** A gate: the rows on the road meet the rows of a side road. */
function meet(station: Station, plot: number, rows: Row[], types: Types, other: { rows: Row[]; types: Types }, side: number): Step {
  const { op } = station;
  const passed = (row: Row): Outcome => ({ status: 'passed', before: row, after: row });

  if (op.type === 'union') {
    const columns = Object.keys(types);
    const from = op.byName ? columns : Object.keys(other.types);
    if (columns.length !== from.length || columns.some((column, i) => types[column] !== other.types[from[i]])) {
      throw new Error('A union of different column types is not simulated');
    }
    const added = other.rows.map((row): Outcome => {
      const values = Object.fromEntries(columns.map((column, i) => [column, row.values[from[i]]]));
      const same = columns.every((column) => values[column] === row.values[column]);
      return { status: same ? 'passed' : 'changed', side, before: row, after: { ...row, values } };
    });
    return { plot, station, outcomes: [...rows.map(passed), ...added], types };
  }

  if (op.type !== 'join') throw new Error(`"${station.id}" can't stand where two roads meet`);
  const keepsRoad = op.how === 'full' || op.how === (op.left === 'road' ? 'left' : 'right');
  const keepsSide = op.how === 'full' || op.how === (op.left === 'road' ? 'right' : 'left');
  const taken = (row?: Row) => Object.fromEntries(op.take.map((column) => [column, row ? row.values[column] : null]));
  const matched = new Set<Row>();

  const outcomes = rows.flatMap((row): Outcome[] => {
    // NULL never equals anything, not even another NULL.
    const matches = other.rows.filter(({ values }) => op.how === 'cross' || op.on.every((key) => row.values[key] !== null && row.values[key] === values[key]));
    for (const match of matches) matched.add(match);
    if (!matches.length && !keepsRoad) return [{ status: 'dropped', before: row, after: row }];
    return (matches.length ? matches : [undefined]).map((match, i) => ({
      status: i ? 'copied' : 'changed',
      before: row,
      after: { ...row, id: i ? `${row.id}*${i + 1}` : row.id, values: { ...row.values, ...taken(match) } },
    }));
  });
  const empty = Object.fromEntries(Object.keys(types).map((column) => [column, null]));
  for (const row of other.rows) {
    const travels = keepsSide && !matched.has(row);
    outcomes.push({ status: travels ? 'changed' : 'used', side, before: row, after: travels ? { ...row, values: { ...empty, ...taken(row) } } : row });
  }
  return { plot, station, outcomes, types: { ...types, ...Object.fromEntries(op.take.map((column) => [column, other.types[column]])) } };
}

function workOnRow(op: Exclude<Op, { type: 'distinct' | 'aggregate' | 'union' | 'join' | 'explode' | 'read' | 'tune' | 'gold' | 'expect' }>, row: Row, types: Types): Outcome {
  const keep: Outcome = { status: 'passed', before: row, after: row };
  const set = (column: string, value: Value): Outcome =>
    value === row.values[column]
      ? keep
      : { status: 'changed', before: row, after: { ...row, values: { ...row.values, [column]: value } } };

  switch (op.type) {
    case 'cast': {
      const value = row.values[op.column];
      if (value === null || types[op.column] === op.to) return keep;
      if (typeof value !== 'string') throw new Error(`Converting ${types[op.column]} to ${op.to} is not simulated`);
      const converted = parse(value, op.to);
      return converted === null && op.strict ? { ...keep, status: 'error' } : set(op.column, converted);
    }
    case 'drop_nulls': {
      const checked = op.column === undefined ? Object.values(row.values) : [row.values[op.column]];
      return checked.includes(null) ? { ...keep, status: 'dropped' } : keep;
    }
    case 'not_equal': {
      const value = row.values[op.column];
      // Comparing with NULL is never true, so a filter drops the row.
      if (value === null) return op.orNull ? keep : { ...keep, status: 'dropped' };
      // Against a number column, Spark converts the text to a number first.
      const other = typeof value === 'number' ? parse(op.value, 'DECIMAL(10,2)') : op.value;
      if (other === null) return { ...keep, status: 'error' };
      return value === other ? { ...keep, status: 'dropped' } : keep;
    }
    case 'fill_null': {
      if (row.values[op.column] !== null) return keep;
      return set(op.column, types[op.column] === 'STRING' ? String(op.value) : op.value);
    }
    case 'rename':
      return { status: 'changed', before: row, after: { ...row, values: renamed(row.values, op.column, op.to) } };
    case 'drop_column':
      return { status: 'changed', before: row, after: { ...row, values: without(row.values, op.column) } };
    case 'split': {
      const text = row.values[op.column] as string | null;
      return set(op.column, text === null ? null : text.split(','));
    }
    case 'array_remove': {
      const list = row.values[op.column] as string[] | null;
      return list?.includes(op.value) ? set(op.column, list.filter((item) => item !== op.value)) : keep;
    }
  }
}

function parse(text: string, type: ColumnType): Value {
  if (type === 'STRING') return text;
  if (type === 'INT') return /^\s*[+-]?\d+\s*$/.test(text) ? Number(text) : null;
  return /^\s*[+-]?\d+(\.\d+)?\s*$/.test(text) ? Number(Number(text).toFixed(2)) : null;
}

/** Compares what reached the store with what should have, and finds the station behind each difference. */
function findIssues(level: Level, round: Round, result: Omit<Run, 'issues'>, types: Types, expected: Value[][]): Issue[] {
  const { steps, output, stopped } = result;
  const gate = steps.length;
  const store = storeName(level);

  if (stopped) {
    const step = gate - 1;
    const { station, outcomes } = steps[step];
    const { before } = outcomes.find(({ status }) => status === 'error')!;
    if (station.op.type === 'expect') {
      return [{ kind: 'error', step, row: before.id, rowName: before.name, message: `EXPECTATION_VIOLATION: "${station.name}" stopped the whole update at the first order that broke its rule. The good orders did not get through either.` }];
    }
    const column = 'column' in station.op ? station.op.column! : '';
    const bad = station.op.type === 'not_equal' ? station.op.value : before.values[column];
    return [
      {
        kind: 'error',
        step,
        row: before.id,
        rowName: before.name,
        message: `CAST_INVALID_INPUT: "${station.name}" could not turn '${bad}' into a number, so the whole run stopped. No rows reached ${store.toLowerCase()}.`,
      },
    ];
  }

  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], step: number, row: Row, message: string) => issues.push({ kind, step, row: row.id, rowName: row.name, message });

  for (const { name, type } of round.store) {
    if (!types[name]) {
      issues.push({ kind: 'type', step: gate, message: `${store} expects a column ${name}, and it did not arrive.` });
    } else if (types[name] !== type) {
      issues.push({ kind: 'type', step: gate, message: `${store} expects ${name} as ${type}, but it is still ${types[name]}.` });
    }
  }

  const grouping = steps.find(({ station }) => station.op.type === 'aggregate')?.station;
  for (const name of Object.keys(types)) {
    if (round.store.some((column) => column.name === name)) continue;
    const message =
      grouping?.op.type === 'aggregate' && grouping.op.by.includes(name)
        ? `${store} wants one row per ${round.store[0].name}, but "${grouping.name}" made one per ${grouping.op.by.join(' and ')}.`
        : `${store} has no column ${name}, but it is still there.`;
    issues.push({ kind: 'type', step: gate, message });
  }
  if (grouping) return issues.length ? issues : findGroupIssues(level, round, result, expected);
  // Without all of the store's columns there is nothing to compare the rows by.
  if (round.store.some(({ name }) => !types[name])) return issues;
  if (steps.some(({ station }) => station.op.type === 'explode')) return [...findItemIssues(round, result, expected), ...issues];

  const key = round.store[0].name;
  const columns = round.store.filter(({ name, type }) => types[name] === type).map(({ name }) => name);

  /** The last step that changed this value, or undefined when it is as the mine sent it. */
  const lastChange = (id: string, column: string): number | undefined =>
    trace(result, id).visits.findLast(({ outcome: { before, after } }) => before.values[column] !== after.values[column])?.step;

  const expectedKeys = new Set(expected.map(([value]) => value));
  for (const values of expected) {
    const wanted = Object.fromEntries(round.store.map(({ name }, i) => [name, values[i]]));
    const arrived = output.filter((row) => row.values[key] === wanted[key]);
    if (!arrived.length) {
      const step = steps.findIndex(({ outcomes }) => outcomes.some(({ status, before }) => status === 'dropped' && before.values[key] === wanted[key]));
      const { station, outcomes } = steps[step];
      const { before } = outcomes.find((outcome) => outcome.status === 'dropped' && outcome.before.values[key] === wanted[key])!;
      add('lost', step, before, station.op.type === 'join' ? `"${station.name}" lost orders that have no matching customer.` : `"${station.name}" dropped valid orders.`);
      continue;
    }

    const wrongColumns = (row: Row) => columns.filter((column) => row.values[column] !== wanted[column]);
    const right = arrived.find((row) => !wrongColumns(row).length);
    for (const row of arrived) {
      if (row === right) continue;
      const { visits } = trace(result, row.id);
      const union = visits.find(({ step, outcome }) => steps[step].station.op.type === 'union' && outcome.status === 'changed');
      const copy = visits.find(({ outcome }) => outcome.status === 'copied');
      if (union) {
        add('changed', union.step, row, `"${steps[union.step].station.name}" matched the columns by position, so ${swapped(union.outcome)}.`);
      } else if (arrived.length > 1 && steps.some(({ station, outcomes }) => station.op.type === 'join' && outcomes.some(({ status, before }) => status === 'copied' && before.values[key] === wanted[key]))) {
        const step = copy?.step ?? steps.findIndex(({ station }) => station.op.type === 'join');
        add('repeated', step, row, `"${steps[step].station.name}" matched these orders with more than one customer, so they arrived more than once.`);
      } else if (wrongColumns(row).length) {
        for (const column of wrongColumns(row)) add('changed', lastChange(row.id, column) ?? gate, row, `The ${column} that arrived is not the real one.`);
      } else {
        add('repeated', gate, row, 'These orders were sent twice, and nothing removed the repeat.');
      }
    }
  }

  const required = round.store.filter((column) => column.required).map(({ name }) => name);
  for (const row of output) {
    if (expectedKeys.has(row.values[key])) continue;
    const { id } = row;
    const empty = required.find((name) => row.values[name] === null);
    const changed = required.find((name) => lastChange(id, name) !== undefined);
    const joined = trace(result, id).visits.find(({ step, outcome }) => steps[step].station.op.type === 'join' && outcome.side !== undefined);
    if (joined) {
      add('no_order', joined.step, row, `"${steps[joined.step].station.name}" kept customers who ordered nothing.`);
    } else if (empty) {
      const step = lastChange(id, empty);
      add(
        'empty',
        step ?? gate,
        row,
        step === undefined
          ? `Nothing removed orders that came with no ${empty}.`
          : `"${steps[step].station.name}" turned text into NULL, and nothing after it removed those orders.`,
      );
    } else if (changed) {
      const step = steps.findIndex(({ station, outcomes }) =>
        station.op.type === 'fill_null' && outcomes.some((o) => o.before.id === id && o.status === 'changed'),
      );
      add('invented', step < 0 ? gate : step, row, `Orders with no real ${changed} arrived with an invented ${changed} of ${row.values[changed]}.`);
    } else {
      const word = round.store.find(({ name, type }) => type !== 'STRING' && typeof row.values[name] === 'string' && Number.isNaN(Number(row.values[name])))?.name;
      add('unexpected', gate, row, `These orders should not have reached ${store.toLowerCase()}${word ? `: their ${word} is the word "${row.values[word]}"` : ''}.`);
    }
  }
  return issues.sort((a, b) => a.step - b.step);
}

/** After an aggregation, a wrong value comes from the rows behind it: some were repeated, lost or filled in, or the function counts them differently. */
function findGroupIssues(level: Level, round: Round, { inputs, steps, output }: Omit<Run, 'issues'>, expected: Value[][]): Issue[] {
  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], step: number, row: Row, message: string) => issues.push({ kind, step, row: row.id, rowName: row.name, message });
  const store = storeName(level);
  const key = round.store[0].name;
  const identity = round.inputs[0].nameColumn;
  const at = steps.findIndex(({ station }) => station.op.type === 'aggregate');
  const { station, outcomes } = steps[at];
  const { aggs } = station.op as Extract<Op, { type: 'aggregate' }>;

  for (const row of output) {
    if (!expected.some(([value]) => value === row.values[key])) add('unexpected', steps.length, row, `${store} did not ask for these rows.`);
  }
  for (const values of expected) {
    const group = output.find((row) => row.values[key] === values[0]);
    if (!group) {
      issues.push({ kind: 'lost', step: steps.length, message: `No row arrived for the ${key} ${values[0]}.` });
      continue;
    }
    const wrong = round.store.filter(({ name }, i) => group.values[name] !== values[i]).map(({ name }) => name);
    if (!wrong.length) continue;

    const members = outcomes.filter(({ after }) => after.id === group.id).map(({ before }) => before);
    const found = issues.length;
    for (const [i, member] of members.entries()) {
      if (members.findIndex((other) => other.values[identity] === member.values[identity]) < i) {
        add('repeated', at, member, `"${station.name}" counted these orders more than once, because they were delivered twice.`);
      }
      const step = steps.findIndex(({ station: { op }, outcomes }) => op.type === 'fill_null' && outcomes.some(({ status, before }) => status === 'changed' && before.id === member.id));
      if (step >= 0) {
        const { name, op } = steps[step].station as Station & { op: Extract<Op, { type: 'fill_null' }> };
        add('invented', step, member, `"${name}" wrote ${op.value} where ${op.column} was empty, and the average counts that as a real value.`);
      }
    }
    const gone = new Map<Value, Row>();
    for (const source of inputs[0].rows) {
      if (source.values[key] === values[0] && !members.some((member) => member.values[identity] === source.values[identity]) && !gone.has(source.values[identity])) gone.set(source.values[identity], source);
    }
    for (const { id } of gone.values()) {
      const step = steps.findIndex(({ outcomes }) => outcomes.some(({ status, before }) => status === 'dropped' && before.id === id));
      add('lost', step, steps[step].outcomes.find(({ before }) => before.id === id)!.before, `"${steps[step].station.name}" removed orders that ${store.toLowerCase()} still has to count.`);
    }
    if (issues.length === found) {
      // The right rows were counted, so the function is the wrong one.
      for (const name of wrong) {
        const { column } = readAggregate(aggs[name]);
        const tooMany = (group.values[name] as number) > (values[round.store.findIndex((other) => other.name === name)] as number);
        add('changed', at, group, `${aggs[name]} ${tooMany ? `counts every row, even when the ${column} is the same` : `skips the rows where ${column} is NULL`}. That is not what ${name} means.`);
      }
    } else {
      add('changed', at, group, `In the end, ${wrong.join(' and ')} came out wrong.`);
    }
  }
  return issues.sort((a, b) => a.step - b.step);
}

/** After an explode several rows share a key, so whole rows are compared. */
function findItemIssues(round: Round, { steps, output }: Omit<Run, 'issues'>, expected: Value[][]): Issue[] {
  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], step: number, row: Row, message: string) => issues.push({ kind, step, row: row.id, rowName: row.name, message });
  const content = (values: Value[]) => JSON.stringify(values);
  const wanted = expected.map(content);
  const missing = [...wanted];
  const sourceOf = ({ id }: Row) => id.split('*')[0];
  const explodes = steps.flatMap(({ station }, i) => (station.op.type === 'explode' ? [i] : []));
  const itemColumn = round.store.at(-1)!.name;
  const extras = new Set<string>();

  for (const row of output) {
    const arrived = content(round.store.map(({ name }) => row.values[name]));
    const place = missing.indexOf(arrived);
    if (place >= 0) {
      missing.splice(place, 1);
      continue;
    }
    extras.add(sourceOf(row));
    if (wanted.includes(arrived)) add('repeated', explodes.at(-1)!, row, `"${steps[explodes.at(-1)!].station.name}" opened the same list a second time, so items arrived more than once.`);
    else add('unexpected', steps.length, row, `Silver does not want rows with the ${itemColumn} '${row.values[itemColumn]}'.`);
  }

  for (const source of new Set(expected.filter((values) => missing.includes(content(values))).map(([key]) => String(key)))) {
    // An unwanted item that arrived in its place is already reported.
    if (extras.has(source)) continue;
    const step = steps.findLastIndex(({ outcomes }) => outcomes.some(({ status, before }) => status === 'dropped' && sourceOf(before) === source));
    const { station, outcomes } = steps[step];
    const { before } = outcomes.find((outcome) => outcome.status === 'dropped' && sourceOf(outcome.before) === source)!;
    const { op } = station;
    add('lost', step, before,
      op.type === 'explode' ? `"${station.name}" made no row for crates with nothing in their list, so they are gone.`
      : op.type === 'not_equal' && before.values[op.column] === null ? `"${station.name}" dropped crates with an empty ${op.column}, because comparing with NULL is never true.`
      : `"${station.name}" dropped the last row these crates had.`);
  }
  return issues.sort((a, b) => a.step - b.step);
}

/** Which columns a union by position mixed up: "crates landed in customer_no, and customer_no in crates". */
export function swapped({ before, after }: Outcome): string {
  const from = Object.keys(before.values);
  const moves = Object.keys(after.values).flatMap((column, i) => (from[i] === column ? [] : [[from[i], column]]));
  return moves.map(([source, column], i) => `${source}${i ? '' : ' landed'} in ${column}`).join(', and ');
}

/** Whether two lists hold the same values, in any order. */
export function sameValues(some: Value[], others: Value[]): boolean {
  return some.length === others.length && some.every((value) => others.includes(value)) && others.every((value) => some.includes(value));
}

/** A value as Spark would print it. */
export function show(value: Value | undefined, type: ColumnType): string {
  if (value === undefined) return '';
  if (value === null) return 'NULL';
  if (Array.isArray(value)) return `[${value.join(', ')}]`;
  if (typeof value !== 'number') return value;
  // Two decimals are enough to read an average.
  if (type === 'DOUBLE') return Number.isInteger(value) ? value.toFixed(1) : String(Number(value.toFixed(2)));
  return type === 'DECIMAL(10,2)' ? value.toFixed(2) : String(value);
}

export interface CodeLine {
  text: string;
  plot?: number;
}

/** The pipeline as PySpark, one line or block per station. */
export function toCode(level: Level, round: Round, build: Build): CodeLine[] {
  if (round.road) return tuningCode(isReady(level, build[0]) ? (stationById(level, build[0]!).op as Tuning) : undefined, level.target, round.inputs.length > 1);
  if (hasCounters(round)) return goldCode(level, build.map((id) => stationById(level, id!)));
  if (isMedallion(round)) return medallionCode(level, round, build);
  if (hasRules(round)) return qualityCode(level, round, build.map((id) => stationById(level, id!)));
  const write = (variable: string) => ({ text: `${variable}.write.mode("overwrite").saveAsTable("${level.target}")` });
  const { inputs } = round;
  if (inputs.length === 1) {
    const variable = storeName(level).toLowerCase();
    return [
      { text: `${variable} = (` },
      { text: `    spark.read.table("${inputs[0].table}")` },
      ...build.flatMap((id, plot) => {
        if (id === null) return [];
        const { name, op } = stationById(level, id);
        const code = isReady(level, id) ? methodFor(op) : `# "${name}" still needs its settings`;
        return code.split('\n').map((line) => ({ text: `    ${line}`, plot }));
      }),
      { text: ')' },
      write(variable),
    ];
  }

  const lines: CodeLine[] = inputs.map(({ variable, table }) => ({ text: `${variable} = spark.read.table("${table}")` }));
  let current = inputs[0].variable;
  for (const [plot, id] of build.entries()) {
    if (id === null) continue;
    const { name, op } = stationById(level, id);
    if (!isReady(level, id)) {
      lines.push({ text: `# "${name}" still needs its settings`, plot });
    } else if (op.type === 'union') {
      const { variable } = inputs.find(({ gate }) => gate === plot)!;
      lines.push({ text: `${op.as} = ${current}.${op.byName ? 'unionByName' : 'union'}(${variable})`, plot });
    } else if (op.type === 'join') {
      const { variable } = inputs.find(({ gate }) => gate === plot)!;
      const [road, side] = [current, variable].map((table) => `${table}.alias("${table[0]}")`);
      const [left, right] = op.left === 'road' ? [road, side] : [side, road];
      const on = op.on?.map((column) => `${current[0]}.${column} = ${variable[0]}.${column}`).join(' AND ');
      for (const text of [
        `${op.as} = (`,
        `    ${left}`,
        op.how === 'cross' ? `    .crossJoin(${right})` : `    .join(${right}, expr("${on}"), "${op.how}")`,
        `    .select("${current[0]}.*", ${op.take.map((column) => `"${variable[0]}.${column}"`).join(', ')})`,
        ')',
      ]) lines.push({ text, plot });
    } else {
      lines.push({ text: `${current} = ${current}${methodFor(op)}`, plot });
    }
    if (op.type === 'union' || op.type === 'join') current = op.as;
  }
  return [...lines, write(current)];
}

/** The code of one station, without the names around it. */
export function codeFor(op: Op): string {
  // The wrapper around a new column would push the part that matters off the card.
  if (op.type === 'cast') return castFor(op);
  if (op.type === 'aggregate' && !Object.values(op.aggs).every(Boolean)) return '.groupBy(…).agg(…)';
  return op.type === 'split' || op.type === 'array_remove' || op.type === 'explode' ? listFunctionFor(op) : methodFor(op);
}

export function methodFor(op: Op): string {
  switch (op.type) {
    case 'cast':
      return `.withColumn("${op.column}", expr("${castFor(op)}"))`;
    case 'drop_nulls':
      return op.column === undefined ? '.na.drop()' : `.filter("${op.column} IS NOT NULL")`;
    case 'not_equal':
      return `.filter("${op.orNull ? `${op.column} IS NULL OR ` : ''}${op.column} <> '${op.value}'")`;
    case 'fill_null':
      return `.na.fill({"${op.column}": ${op.value}})`;
    case 'rename':
      return `.withColumnRenamed("${op.column}", "${op.to}")`;
    case 'drop_column':
      return `.drop("${op.column}")`;
    case 'split':
    case 'array_remove':
      return `.withColumn("${op.column}", ${listFunctionFor(op)})`;
    case 'explode':
      return `.withColumn("${op.as}", ${listFunctionFor(op)})`;
    case 'distinct':
      return op.on ? `.dropDuplicates([${quoted(op.on)}])` : '.distinct()';
    case 'aggregate': {
      const columns = Object.entries(op.aggs).map(([name, expression]) => `expr("${expression} AS ${name}")`);
      return `.groupBy(${quoted(op.by)}).agg(${columns.length > 1 ? `\n${columns.map((column) => `    ${column},\n`).join('')}` : columns[0]})`;
    }
    case 'union':
      return op.byName ? '.unionByName(…)' : '.union(…)';
    case 'join':
      return '.join(…)';
    case 'read':
      return 'spark.read.table(…)';
    case 'tune':
      return 'spark.conf.set(…)';
    case 'gold':
      return 'CREATE …';
    case 'expect':
      return 'EXPECT (…)';
  }
}

function quoted(names: string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}

function listFunctionFor(op: Extract<Op, { type: 'split' | 'array_remove' | 'explode' }>): string {
  if (op.type === 'split') return `split("${op.column}", ",")`;
  if (op.type === 'array_remove') return `array_remove("${op.column}", "${op.value}")`;
  return `${op.outer ? 'explode_outer' : 'explode'}("${op.column}")`;
}

function castFor({ column, to, strict }: Extract<Op, { type: 'cast' }>): string {
  return `${strict ? 'cast' : 'try_cast'}(${column} AS ${to})`;
}

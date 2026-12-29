// Runs a pipeline on a shipment and records every step. Nothing here uses Phaser or the page.
// It copies Spark's behaviour with ANSI mode on, the default from Databricks Runtime 17.

export type ColumnType = 'INT' | 'STRING' | 'DECIMAL(10,2)';
export type Value = string | number | null;
export type Types = Record<string, ColumnType>;

export interface Row {
  id: number;
  values: Record<string, Value>;
}

export type Op =
  | { type: 'cast'; column: string; to: ColumnType; strict: boolean }
  /** Without a column, a null in any column drops the row. */
  | { type: 'drop_nulls'; column?: string }
  | { type: 'not_equal'; column: string; value: string }
  | { type: 'fill_null'; column: string; value: number };

export interface Station {
  id: string;
  name: string;
  cost: number;
  op: Op;
}

export interface SilverColumn {
  name: string;
  type: ColumnType;
  required: boolean;
}

export interface Shipment {
  name: string;
  /** Values in the order of the round's columns. The first column is the row's id. */
  rows: Value[][];
  expected: Value[][];
}

export interface Round {
  name: string;
  intro: string;
  goals: string[];
  columns: string[];
  start: Build;
  stations: string[];
  budget?: number;
  silver: SilverColumn[];
  shipments: Shipment[];
}

export interface Level {
  id: string;
  region: string;
  title: string;
  source: string;
  target: string;
  columns: { name: string; type: ColumnType }[];
  stations: Station[];
  rounds: Round[];
}

/** One station id per plot, or null for an empty plot. */
export type Build = (string | null)[];

/** `stopped` rows were fine, but another row's error ended the run. */
export type Status = 'passed' | 'changed' | 'dropped' | 'error' | 'stopped';

export interface Outcome {
  status: Status;
  before: Row;
  after: Row;
}

export interface Step {
  plot: number;
  station: Station;
  outcomes: Outcome[];
  /** Column types when the rows leave the station. */
  types: Types;
}

export interface Issue {
  kind: 'error' | 'type' | 'lost' | 'empty' | 'invented' | 'unexpected' | 'changed';
  /** The step that caused it. A number equal to `steps.length` means the silver gate. */
  step: number;
  row?: number;
  /** The same for every row with the same problem, so they can be listed together. */
  message: string;
}

export interface Run {
  source: Row[];
  sourceTypes: Types;
  steps: Step[];
  /** The rows at the silver gate. Empty when an error stopped the run. */
  output: Row[];
  stopped: boolean;
  /** In the order they happened. No issues means the shipment is correct. */
  issues: Issue[];
}

export function stationById(level: Level, id: string): Station {
  const station = level.stations.find((candidate) => candidate.id === id);
  if (!station) throw new Error(`Level ${level.id} has no station "${id}"`);
  return station;
}

export function run(level: Level, round: Round, build: Build, shipment: Shipment): Run {
  const source = toRows(round, shipment.rows);
  const sourceTypes: Types = {};
  for (const { name, type } of level.columns) if (round.columns.includes(name)) sourceTypes[name] = type;

  const steps: Step[] = [];
  let rows = source;
  let types = sourceTypes;
  let stopped = false;
  for (const [plot, id] of build.entries()) {
    if (id === null) continue;
    const step = work(stationById(level, id), plot, rows, types);
    steps.push(step);
    types = step.types;
    rows = step.outcomes.filter(({ status }) => status !== 'dropped').map(({ after }) => after);
    stopped = step.outcomes.some(({ status }) => status === 'error');
    if (stopped) break;
  }

  const result = { source, sourceTypes, steps, output: stopped ? [] : rows, stopped };
  return { ...result, issues: findIssues(round, result, types, toRows(round, shipment.expected)) };
}

export function costOf(level: Level, build: Build): number {
  return build.reduce((sum, id) => sum + (id === null ? 0 : stationById(level, id).cost), 0);
}

function toRows(round: Round, rows: Value[][]): Row[] {
  return rows.map((values) => ({
    id: values[0] as number,
    values: Object.fromEntries(round.columns.map((column, i) => [column, values[i]])),
  }));
}

function work(station: Station, plot: number, rows: Row[], types: Types): Step {
  const { op } = station;
  const outcomes = rows.map((row) => workOnRow(op, row, types));
  if (outcomes.some(({ status }) => status === 'error')) {
    // Spark fails the whole write, so no row moves on.
    for (const outcome of outcomes) {
      if (outcome.status !== 'error') Object.assign(outcome, { status: 'stopped', after: outcome.before });
    }
    return { plot, station, outcomes, types };
  }
  return { plot, station, outcomes, types: op.type === 'cast' ? { ...types, [op.column]: op.to } : types };
}

function workOnRow(op: Op, row: Row, types: Types): Outcome {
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
      if (value === null) return { ...keep, status: 'dropped' };
      // Against a number column, Spark converts the text to a number first.
      const other = typeof value === 'number' ? parse(op.value, 'DECIMAL(10,2)') : op.value;
      if (other === null) return { ...keep, status: 'error' };
      return value === other ? { ...keep, status: 'dropped' } : keep;
    }
    case 'fill_null': {
      if (row.values[op.column] !== null) return keep;
      return set(op.column, types[op.column] === 'STRING' ? String(op.value) : op.value);
    }
  }
}

function parse(text: string, type: ColumnType): Value {
  if (type === 'STRING') return text;
  if (type === 'INT') return /^\s*[+-]?\d+\s*$/.test(text) ? Number(text) : null;
  return /^\s*[+-]?\d+(\.\d+)?\s*$/.test(text) ? Number(Number(text).toFixed(2)) : null;
}

/** Compares what reached silver with what should have, and finds the station behind each difference. */
function findIssues(round: Round, { steps, output, stopped }: Omit<Run, 'issues'>, types: Types, expected: Row[]): Issue[] {
  const gate = steps.length;

  if (stopped) {
    const step = gate - 1;
    const { station, outcomes } = steps[step];
    const { before } = outcomes.find(({ status }) => status === 'error')!;
    const column = 'column' in station.op ? station.op.column! : '';
    const bad = station.op.type === 'not_equal' ? station.op.value : before.values[column];
    return [
      {
        kind: 'error',
        step,
        row: before.id,
        message: `CAST_INVALID_INPUT: "${station.name}" could not turn '${bad}' into a number, so the whole run stopped. No rows reached silver.`,
      },
    ];
  }

  const issues: Issue[] = [];
  for (const { name, type } of round.silver) {
    if (types[name] !== type) {
      issues.push({ kind: 'type', step: gate, message: `Silver expects ${name} as ${type}, but it is still ${types[name]}.` });
    }
  }

  const outputById = new Map(output.map((row) => [row.id, row]));
  const expectedIds = new Set(expected.map(({ id }) => id));

  /** The last step that changed this value, or undefined when it is as the mine sent it. */
  const lastChange = (id: number, column: string): number | undefined => {
    const step = steps.findLastIndex(({ outcomes }) =>
      outcomes.some(({ before, after }) => before.id === id && before.values[column] !== after.values[column]),
    );
    return step < 0 ? undefined : step;
  };

  for (const row of expected) {
    const arrived = outputById.get(row.id);
    if (!arrived) {
      const step = steps.findIndex(({ outcomes }) => outcomes.some((o) => o.before.id === row.id && o.status === 'dropped'));
      issues.push({ kind: 'lost', step, row: row.id, message: `"${steps[step].station.name}" dropped valid orders.` });
      continue;
    }
    for (const { name, type } of round.silver) {
      if (types[name] === type && arrived.values[name] !== row.values[name]) {
        issues.push({
          kind: 'changed',
          step: lastChange(row.id, name) ?? gate,
          row: row.id,
          message: `The ${name} that arrived is not the real one.`,
        });
      }
    }
  }

  const required = round.silver.filter((column) => column.required).map(({ name }) => name);
  for (const row of output) {
    if (expectedIds.has(row.id)) continue;
    const { id } = row;
    const empty = required.find((name) => row.values[name] === null);
    const changed = required.find((name) => lastChange(id, name) !== undefined);
    if (empty) {
      const step = lastChange(id, empty);
      issues.push({
        kind: 'empty',
        step: step ?? gate,
        row: id,
        message:
          step === undefined
            ? `Nothing removed orders that came with no ${empty}.`
            : `"${steps[step].station.name}" turned text into NULL, and nothing after it removed those orders.`,
      });
    } else if (changed) {
      const step = steps.findIndex(({ station, outcomes }) =>
        station.op.type === 'fill_null' && outcomes.some((o) => o.before.id === id && o.status === 'changed'),
      );
      issues.push({
        kind: 'invented',
        step: step < 0 ? gate : step,
        row: id,
        message: `Orders with no real ${changed} arrived with an invented ${changed} of ${row.values[changed]}.`,
      });
    } else {
      issues.push({ kind: 'unexpected', step: gate, row: id, message: 'These orders should not have reached silver.' });
    }
  }
  return issues.sort((a, b) => a.step - b.step);
}

/** A value as Spark would print it. */
export function show(value: Value, type: ColumnType): string {
  if (value === null) return 'NULL';
  return typeof value === 'number' && type === 'DECIMAL(10,2)' ? value.toFixed(2) : String(value);
}

export interface CodeLine {
  text: string;
  plot?: number;
}

/** The pipeline as PySpark, one line per station. */
export function toCode(level: Level, build: Build): CodeLine[] {
  const lines = build.flatMap((id, plot) => (id === null ? [] : [{ text: `    ${methodFor(stationById(level, id).op)}`, plot }]));
  return [
    { text: 'silver = (' },
    { text: `    spark.read.table("${level.source}")` },
    ...lines,
    { text: ')' },
    { text: `silver.write.mode("overwrite").saveAsTable("${level.target}")` },
  ];
}

function methodFor(op: Op): string {
  switch (op.type) {
    case 'cast':
      return `.withColumn("${op.column}", expr("${castFor(op)}"))`;
    case 'drop_nulls':
      return op.column === undefined ? '.na.drop()' : `.filter("${op.column} IS NOT NULL")`;
    case 'not_equal':
      return `.filter("${op.column} <> '${op.value}'")`;
    case 'fill_null':
      return `.na.fill({"${op.column}": ${op.value}})`;
  }
}

export function castFor({ column, to, strict }: Extract<Op, { type: 'cast' }>): string {
  return `${strict ? 'cast' : 'try_cast'}(${column} AS ${to})`;
}

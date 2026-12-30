// Runs a pipeline on a shipment and records every step. Nothing here uses Phaser or the page.
// It copies Spark's behaviour with ANSI mode on, the default from Databricks Runtime 17.

export type ColumnType = 'INT' | 'STRING' | 'DECIMAL(10,2)';
export type Value = string | number | null;
export type Types = Record<string, ColumnType>;

/** One crystal. The id stays the same from the mine to the store, and a copy made on the way gets its own. */
export interface Row {
  id: string;
  /** For sentences, such as "Order 101". */
  name: string;
  /** Short enough to write on a crystal. */
  tag: string;
  values: Record<string, Value>;
}

export type Op =
  | { type: 'cast'; column: string; to: ColumnType; strict: boolean }
  /** Without a column, a null in any column drops the row. */
  | { type: 'drop_nulls'; column?: string }
  | { type: 'not_equal'; column: string; value: string }
  | { type: 'fill_null'; column: string; value: number }
  | { type: 'distinct' }
  /** Gates bring in the table of their side road. */
  | { type: 'union'; as: string; byName: boolean }
  | { type: 'join'; as: string; how: JoinType; left: 'road' | 'side'; on: string[]; take: string[] };

export type JoinType = 'inner' | 'left' | 'right' | 'full' | 'cross';

/** Something the player chooses on a station. Each option fills in a part of the operation. */
export interface Setting {
  name: string;
  options: { id: string; name: string; set: Record<string, unknown> }[];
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
  /** The plot where its road meets the main one. */
  gate?: number;
}

export interface SilverColumn {
  name: string;
  type: ColumnType;
  required: boolean;
}

export interface Shipment {
  name: string;
  /** The rows of every input, with values in the order of its columns. */
  rows: Value[][][];
  /** Values in the order of the silver columns. The first one identifies the row. */
  expected: Value[][];
}

export interface Round {
  name: string;
  intro: string;
  goals: string[];
  inputs: Input[];
  start: Build;
  stations: string[];
  budget?: number;
  hints?: string[];
  silver: SilverColumn[];
  shipments: Shipment[];
}

export interface Level {
  id: string;
  region: string;
  title: string;
  target: string;
  stations: Station[];
  rounds: Round[];
  /** The third star: what would one change do to the last shipment of the last round? */
  prediction: { question: string; options: string[]; answer: number; explanation: string; build: Build };
  recap: { text: string[]; code: string; docs: { name: string; url: string }[]; exercise: string };
}

/**
 * One station id per plot, or null for an empty plot.
 * A station with settings has the chosen options after its id, as in "join:left,orders,both". An empty one is not chosen yet.
 */
export type Build = (string | null)[];

/** `stopped` rows were fine, but another row's error ended the run. */
export type Status = 'passed' | 'changed' | 'dropped' | 'error' | 'stopped' | 'copied' | 'used';

/** `copied` rows are extra copies made here. `used` rows came in from the side, and only their values travel on. */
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
}

export interface Issue {
  kind: 'error' | 'type' | 'lost' | 'empty' | 'invented' | 'unexpected' | 'changed' | 'repeated' | 'no_order';
  /** The step that caused it. A number equal to `steps.length` means the silver gate. */
  step: number;
  row?: string;
  rowName?: string;
  /** The same for every row with the same problem, so they can be listed together. */
  message: string;
}

export interface Run {
  inputs: { rows: Row[]; types: Types; gate?: number }[];
  steps: Step[];
  /** The rows at the silver gate. Empty when an error stopped the run. */
  output: Row[];
  stopped: boolean;
  /** In the order they happened. No issues means the shipment is correct. */
  issues: Issue[];
}

/** The station on a plot, with the chosen settings filled in. */
export function stationById(level: Level, id: string): Station {
  const [name, choices = ''] = id.split(':');
  const station = level.stations.find((candidate) => candidate.id === name);
  if (!station) throw new Error(`Level ${level.id} has no station "${name}"`);
  if (!station.settings) return station;
  const chosen = choices.split(',');
  const sets = station.settings.map(({ options }, i) => options.find((option) => option.id === chosen[i])?.set);
  return { ...station, op: Object.assign({}, station.op, ...sets) as Op };
}

/** Whether every setting on this plot has been chosen. */
export function isReady(level: Level, id: string | null): boolean {
  if (id === null) return true;
  const chosen = (id.split(':')[1] ?? '').split(',');
  return (stationById(level, id).settings ?? []).every(({ notFor }, i) => (notFor !== undefined && chosen[0] === notFor) || Boolean(chosen[i]));
}

/** The same station with one setting changed. */
export function choose(level: Level, id: string, setting: number, option: string): string {
  const [name, choices = ''] = id.split(':');
  const { settings = [] } = stationById(level, id);
  const chosen = settings.map((_, i) => (i === setting ? option : choices.split(',')[i] ?? ''));
  return `${name}:${chosen.map((choice, i) => (settings[i].notFor === chosen[0] ? '' : choice)).join(',')}`;
}

export function run(level: Level, round: Round, build: Build, shipment: Shipment): Run {
  const inputs = round.inputs.map((input, i) => ({ rows: toRows(input, shipment.rows[i], i), types: typesOf(input.columns), gate: input.gate }));
  // A gate without settings can't run yet, so everything waits at the start.
  if (!build.every((id) => isReady(level, id))) return { inputs, steps: [], output: [], stopped: false, issues: [] };

  const steps: Step[] = [];
  let { rows, types } = inputs[0];
  let stopped = false;
  for (const [plot, id] of build.entries()) {
    if (id === null) continue;
    const side = inputs.findIndex(({ gate }) => gate === plot);
    const station = stationById(level, id);
    const step = side < 0 ? work(station, plot, rows, types) : meet(station, plot, rows, types, inputs[side], side);
    steps.push(step);
    types = step.types;
    rows = step.outcomes.filter(({ status }) => status !== 'dropped' && status !== 'used').map(({ after }) => after);
    stopped = step.outcomes.some(({ status }) => status === 'error');
    if (stopped) break;
  }

  const result = { inputs, steps, output: stopped ? [] : rows, stopped };
  return { ...result, issues: findIssues(round, result, types, shipment.expected) };
}

/** The way of one crystal back to where it came from: its source, and what each step did to it. */
export function trace(run: Omit<Run, 'issues'>, id: string): { input: number; source: Row; visits: { step: number; outcome: Outcome }[] } {
  const visits: { step: number; outcome: Outcome }[] = [];
  let current = id;
  for (let step = run.steps.length - 1; step >= 0; step--) {
    const outcome = run.steps[step].outcomes.find(({ after }) => after.id === current);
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

function toRows({ noun, nameColumn, columns }: Input, rows: Value[][], input: number): Row[] {
  return rows.map((row) => {
    const values = Object.fromEntries(columns.map(({ name }, i) => [name, row[i]]));
    const label = String(values[nameColumn]);
    return {
      // Two mines can send the same order, so the later tables need their own ids.
      id: input === 0 ? label : `${label}@${input}`,
      name: `${noun} ${label}`,
      tag: typeof values[nameColumn] === 'number' ? label : label[0],
      values,
    };
  });
}

function work(station: Station, plot: number, rows: Row[], types: Types): Step {
  const { op } = station;
  if (op.type === 'distinct') {
    const seen = new Set<string>();
    const outcomes = rows.map((row): Outcome => {
      const content = JSON.stringify(Object.keys(types).map((column) => row.values[column]));
      const repeat = seen.has(content);
      seen.add(content);
      return { status: repeat ? 'dropped' : 'passed', before: row, after: row };
    });
    return { plot, station, outcomes, types };
  }
  if (op.type === 'union' || op.type === 'join') throw new Error(`"${station.id}" needs a second road`);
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

function workOnRow(op: Exclude<Op, { type: 'distinct' | 'union' | 'join' }>, row: Row, types: Types): Outcome {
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
function findIssues(round: Round, result: Omit<Run, 'issues'>, types: Types, expected: Value[][]): Issue[] {
  const { steps, output, stopped } = result;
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
        rowName: before.name,
        message: `CAST_INVALID_INPUT: "${station.name}" could not turn '${bad}' into a number, so the whole run stopped. No rows reached silver.`,
      },
    ];
  }

  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], step: number, row: Row, message: string) => issues.push({ kind, step, row: row.id, rowName: row.name, message });

  for (const { name, type } of round.silver) {
    if (types[name] !== type) {
      issues.push({ kind: 'type', step: gate, message: `Silver expects ${name} as ${type}, but it is still ${types[name]}.` });
    }
  }

  const key = round.silver[0].name;
  const columns = round.silver.filter(({ name, type }) => types[name] === type).map(({ name }) => name);

  /** The last step that changed this value, or undefined when it is as the mine sent it. */
  const lastChange = (id: string, column: string): number | undefined =>
    trace(result, id).visits.findLast(({ outcome: { before, after } }) => before.values[column] !== after.values[column])?.step;

  const expectedKeys = new Set(expected.map(([value]) => value));
  for (const values of expected) {
    const wanted = Object.fromEntries(round.silver.map(({ name }, i) => [name, values[i]]));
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

  const required = round.silver.filter((column) => column.required).map(({ name }) => name);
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
      add('unexpected', gate, row, 'These orders should not have reached silver.');
    }
  }
  return issues.sort((a, b) => a.step - b.step);
}

/** Which columns a union by position mixed up: "crates landed in customer_no, and customer_no in crates". */
function swapped({ before, after }: Outcome): string {
  const from = Object.keys(before.values);
  const moves = Object.keys(after.values).flatMap((column, i) => (from[i] === column ? [] : [[from[i], column]]));
  return moves.map(([source, column], i) => `${source}${i ? '' : ' landed'} in ${column}`).join(', and ');
}

/** A value as Spark would print it. */
export function show(value: Value | undefined, type: ColumnType): string {
  if (value === undefined) return '';
  if (value === null) return 'NULL';
  return typeof value === 'number' && type === 'DECIMAL(10,2)' ? value.toFixed(2) : String(value);
}

export interface CodeLine {
  text: string;
  plot?: number;
}

/** The pipeline as PySpark, one line or block per station. */
export function toCode(level: Level, round: Round, build: Build): CodeLine[] {
  const write = (variable: string) => ({ text: `${variable}.write.mode("overwrite").saveAsTable("${level.target}")` });
  const { inputs } = round;
  if (inputs.length === 1) {
    return [
      { text: 'silver = (' },
      { text: `    spark.read.table("${inputs[0].table}")` },
      ...build.flatMap((id, plot) => (id === null ? [] : [{ text: `    ${methodFor(stationById(level, id).op)}`, plot }])),
      { text: ')' },
      write('silver'),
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
  // The wrapper around a cast is the same for every column, and it would push the part that matters off the card.
  return op.type === 'cast' ? castFor(op) : methodFor(op);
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
    case 'distinct':
      return '.distinct()';
    case 'union':
      return op.byName ? '.unionByName(…)' : '.union(…)';
    case 'join':
      return '.join(…)';
  }
}

function castFor({ column, to, strict }: Extract<Op, { type: 'cast' }>): string {
  return `${strict ? 'cast' : 'try_cast'}(${column} AS ${to})`;
}

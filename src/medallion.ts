// The boss: one road from bronze to gold. The rule of the silver gate stands on one plot, and the last plot sums up the orders in a gold object.
// This file runs that rule, explains wrong numbers in gold, and writes the code.
import { type Expect, passes, ruleOf, sqlOf } from './quality';
import { type Build, type CodeLine, type Issue, type Level, type Op, type Outcome, type Round, type Row, type Run, type Shipment, type Station, type Step, type Types, type Value, isReady, methodFor, sameValues, stationById, swapped } from './simulation';

export type SummaryObject = 'view' | 'materialized view' | 'table';

/** Whether this round has a silver gate on its road. */
export function isMedallion(round: Round): boolean {
  return round.silver !== undefined;
}

/** The gold query never uses the price, so Spark leaves out its conversion there. Not even a strict one can fail. */
export function lazyInGold(station: Station): Station {
  return station.op.type === 'cast' ? { ...station, op: { ...station.op, strict: false } } : station;
}

/** In silver a second explode replaces the column of the first. In the gold query both exist, and Spark refuses to guess which one a count means. */
export function goldProblem({ name, op }: Station, types: Types, summary: Op): string | undefined {
  const isUsed = op.type === 'explode' && types[op.as] && summary.type === 'aggregate' && Object.values(summary.aggs).some((sql) => sql.includes(`(${op.as})`));
  return isUsed ? `AMBIGUOUS_REFERENCE: silver already has a column ${op.as}, and "${name}" makes another one, so Spark can't tell which one gold counts.` : undefined;
}

/** The silver gate: every row meets its rule, and one bad row can stop them all. */
export function gateStep(station: Station, plot: number, rows: Row[], types: Types): Step {
  const rule = ruleOf(station);
  const broke = rows.filter((row) => !passes(rule, row));
  const culprit = rule.action === 'fail' ? broke[0] : undefined;
  const statusOf = (row: Row): Outcome['status'] => {
    if (culprit) return row === culprit ? 'error' : 'stopped';
    return !broke.includes(row) ? 'passed' : rule.action === 'warn' ? 'counted' : 'dropped';
  };
  return { plot, station, outcomes: rows.map((row) => ({ status: statusOf(row), before: row, after: row })), types, broke };
}

/** Compares gold and the steward's report with what they should be. Every wrong order gets the first reason that explains it. */
export function findMedallionIssues(round: Round, { inputs, steps, output }: Omit<Run, 'issues'>, { expected, report }: Shipment, isStale: boolean): Issue[] {
  const issues: Issue[] = [];
  /** A crate goes by the name of its order, unless the crate itself is the problem. */
  const add = (kind: Issue['kind'], step: number, row: Row, message: string, rowName = row.name.split(': ')[0]) => issues.push({ kind, step, row: row.id, rowName, message });
  const place = (type: Op['type']) => steps.findIndex(({ station }) => station.op.type === type);
  const nameAt = (step: number) => `"${steps[step].station.name}"`;
  const columns = round.store.map(({ name }) => name);
  const [key] = columns;
  const { nameColumn: identity, columns: orderColumns } = round.inputs[0];
  const list = orderColumns.find(({ type }) => type === 'ARRAY<STRING>')!.name;

  const last = steps.length - 1;
  const gate = place('expect');
  const { action, checks } = ruleOf(steps[gate].station);
  const broke = steps[gate].broke!;
  const unwanted = report![0]!;
  const isSwapped = (id: Value) => steps[place('union')].outcomes.find(({ status, before }) => status === 'changed' && before.values[identity] === id);
  /** The last step that dropped a row of this order. */
  const lastDrop = (id: Value, type?: Op['type']) => {
    const isDrop = ({ status, before }: Outcome) => status === 'dropped' && before.values[identity] === id;
    const step = steps.findLastIndex(({ station, outcomes }) => (!type || station.op.type === type) && outcomes.some(isDrop));
    return { step, row: steps[step].outcomes.findLast(isDrop)!.before };
  };
  const timesIn = (rows: Row[], id: Value) => rows.filter(({ values }) => values[identity] === id).length;
  const groupOf = (values: Value[]) => output.find((row) => row.values[key] === values[0]);
  const wrongColumns = (values: Value[]) => columns.filter((column, i) => groupOf(values)?.values[column] !== values[i]);
  const isGoldRight = output.length === expected.length && expected.every((values) => !wrongColumns(values).length);
  const isReportRight = action !== 'where' && sameValues(broke.map(({ values }) => values[identity]), unwanted);

  if (isStale && !isGoldRight) {
    // Nobody ran the query again, so whatever happened on the road does not matter.
    for (const values of expected.filter((row) => wrongColumns(row).length)) {
      const group = steps[last].outcomes.map(({ after }) => after).find((row) => row.values[key] === values[0]);
      if (group) add('stale', steps.length, group, 'Gold is a table that was made once, on the first day. Nothing ran its query again, so it still holds the numbers of that day.');
    }
  } else if (!isGoldRight) {
    const union = place('union');
    const join = place('join');
    const explode = place('explode');
    const repeats = place('distinct');
    const members = steps[last].outcomes.map(({ before }) => before);

    const orders = Map.groupBy(inputs.filter(({ gate: at }) => at !== steps[join].plot).flatMap(({ rows }) => rows), ({ values }) => values[identity]);
    for (const [id, sent] of orders) {
      const lines = members.filter(({ values }) => values[identity] === id);
      const mixed = isSwapped(id);
      if (mixed) {
        add('changed', union, mixed.after, `${nameAt(union)} matched the columns by position, so ${swapped(mixed)}.`);
      } else if (unwanted.includes(id)) {
        if (!lines.length) continue;
        const { column } = checks![0];
        const isCounted = broke.some(({ values }) => values[identity] === id);
        add('unexpected', gate, lines[0], isCounted
          ? `${nameAt(gate)} counted these orders, but still let them into silver.`
          : `${nameAt(gate)} let these orders pass, because their ${column} was still text there. A word is not NULL.`);
      } else if (!lines.length) {
        const { step, row } = lastDrop(id);
        add('lost', step, row, step === join ? `${nameAt(join)} lost orders whose customer is not in the book.` : `${nameAt(step)} made no row for orders whose crates are not packed yet, so they are gone.`);
      } else if (explode >= 0) {
        const wanted = Math.max(1, (sent[0].values[list] as Value[]).length);
        if (lines.length < wanted) {
          const { step, row } = lastDrop(id, 'distinct');
          add('lost', step, row, `${nameAt(step)} came after the lists were opened. Every row was a crate by then, so it removed real crates.`, row.name);
        } else if (lines.length > wanted) {
          const isRepeat = sent.length > 1;
          const step = isRepeat && repeats >= 0 ? repeats : last;
          // The second copy, unless it left the road earlier.
          const copy = isRepeat ? lines.find((row) => row.id.startsWith(sent[1].id)) ?? lines[0] : lines[0];
          add('repeated', step, copy, !isRepeat ? 'Two stations opened the same lists, so crates arrived more than once.' : repeats >= 0 ? `${nameAt(repeats)} did not see these repeats. Both mines sent the order, but the rows were not identical at that point.` : 'Both mines sent these orders, and nothing removed the repeat.');
        }
      } else if (lines.length > 1) {
        add('repeated', repeats >= 0 ? repeats : last, lines[1], 'Both mines sent these orders, and the repeat was still there at the end.');
      }
    }
    for (const row of members) {
      // After a mix-up of columns the customers did order, so that is not worth saying.
      if (row.values[identity] === null && ![...orders.keys()].some(isSwapped)) add('no_order', join, row, `${nameAt(join)} kept customers who ordered nothing.`);
    }

    const { aggs } = steps[last].station.op as Extract<Op, { type: 'aggregate' }>;
    const [, ordersColumn, cratesColumn] = columns;
    if (explode < 0) issues.push({ kind: 'changed', step: last, message: `Nothing opened the lists, so ${aggs[cratesColumn]} counts orders and not crates.` });
    for (const values of expected) {
      const group = groupOf(values);
      if (!group) {
        issues.push({ kind: 'lost', step: steps.length, message: `No gold row arrived for ${values[0] === null ? `orders with no ${key}` : `the ${key} ${values[0]}`}.` });
        continue;
      }
      const wrong = wrongColumns(values);
      if (!wrong.length) continue;
      const own = members.filter(({ values: member }) => member[key] === values[0]);
      if (group.values[ordersColumn] !== new Set(own.map(({ values: member }) => member[identity]).filter((id) => id !== null)).size) {
        add('changed', last, group, `${aggs[ordersColumn]} counts rows. An order can have several rows here, so that is not the number of orders.`);
      }
      if (explode >= 0 && own.some(({ values: member }) => member[identity] !== null && (member[list] as Value[]).length === 0) && aggs[cratesColumn] === 'count(*)') {
        add('changed', last, group, 'count(*) also counts the row of an order that has no crates yet.');
      }
      add('changed', last, group, `In the end, ${wrong.join(' and ')} came out wrong.`);
    }
    for (const row of output) {
      if (!expected.some(([value]) => value === row.values[key])) add('unexpected', steps.length, row, 'Gold did not ask for these rows.');
    }
  }

  if (action === 'where') {
    issues.push({ kind: 'count', step: gate, message: `${nameAt(gate)} uses WHERE, which leaves nothing in the report. The steward does not know how many orders it met.` });
  } else if (!isReportRight) {
    for (const id of new Set([...unwanted, ...broke.map(({ values }) => values[identity])])) {
      const times = timesIn(broke, id);
      const right = unwanted.includes(id) ? 1 : 0;
      // An order with mixed up columns is already explained.
      if (times === right || isSwapped(id)) continue;
      const row = steps[gate].outcomes.find(({ before }) => before.values[identity] === id)!.before;
      add('count', gate, row, times > 1 ? `${nameAt(gate)} counted these orders more than once, because each had several rows there.` : times ? `${nameAt(gate)} counted orders that have a real price.` : `${nameAt(gate)} did not count orders that the steward asked about.`);
    }
  }
  return issues.sort((a, b) => a.step - b.step);
}

const DECORATOR: Partial<Record<NonNullable<Expect['action']>, string>> = { warn: 'expect', drop: 'expect_or_drop', fail: 'expect_or_fail' };
const CREATE: Record<SummaryObject, string[]> = {
  view: ['CREATE VIEW', 'AS'],
  'materialized view': ['CREATE MATERIALIZED VIEW', 'TRIGGER ON UPDATE AS'],
  table: ['CREATE TABLE', 'AS'],
};

/** Silver in Python, as a pipeline with an expectation, and gold in SQL. */
export function medallionCode(level: Level, round: Round, build: Build): CodeLine[] {
  const stations = build.flatMap((id, plot) => (id === null ? [] : [{ plot, ready: isReady(level, id), ...stationById(level, id) }]));
  const unset = ({ name, plot }: (typeof stations)[number], comment: string, indent = ''): CodeLine => ({ text: `${indent}${comment} "${name}" still needs its settings`, plot });
  const silver = stations.filter(({ plot }) => plot < round.silver!);
  const gate = stations.find(({ plot }) => plot === round.silver)!;
  const rule = ruleOf(gate);
  const [north, south, customers] = round.inputs;

  const lines: CodeLine[] = [{ text: 'from pyspark import pipelines as dp' }, { text: 'from pyspark.sql.functions import *' }, { text: '' }, { text: '@dp.materialized_view(name="silver.orders")' }];
  if (!gate.ready) lines.push(unset(gate, '#'));
  else if (rule.action !== 'where') lines.push({ text: `@dp.${DECORATOR[rule.action!]}("${rule.rule}", "${sqlOf(rule)}")`, plot: gate.plot });
  lines.push({ text: 'def silver_orders():' }, ...[north, south].map(({ variable, table }) => ({ text: `  ${variable} = spark.read.table("${table}")` })), { text: '  return (' });
  for (const station of silver) {
    const { op, plot, ready } = station;
    if (op.type === 'union') lines.push(ready ? { text: `    ${north.variable}.${op.byName ? 'unionByName' : 'union'}(${south.variable})`, plot } : unset(station, '#', '    '));
    else lines.push({ text: `    ${methodFor(op)}`, plot });
  }
  if (rule.action === 'where') lines.push({ text: `    .filter("${sqlOf(rule)}")`, plot: gate.plot });
  lines.push({ text: '  )' }, { text: '' });

  const desk = stations.at(-1)!;
  const { by, aggs, object } = desk.op as Extract<Op, { type: 'aggregate' }>;
  if (!desk.ready) lines.push(unset(desk, '--'));
  else {
    const [create, as] = CREATE[object!];
    lines.push({ text: `${create} ${level.target}`, plot: desk.plot }, { text: as, plot: desk.plot }, { text: `SELECT ${by},`, plot: desk.plot });
    for (const [i, [name, expression]] of Object.entries(aggs).entries()) lines.push({ text: `  ${expression} AS ${name}${i ? '' : ','}`, plot: desk.plot });
  }
  const joining = stations.find(({ op }) => op.type === 'join')!;
  const { how, on } = joining.op as Extract<Op, { type: 'join' }>;
  const middle = stations.find(({ plot }) => plot > joining.plot && plot < desk.plot);
  const wrapped = middle && middle.op.type !== 'explode' ? wrapperFor(middle.op) : undefined;
  const at = wrapped && middle!.plot;
  lines.push(wrapped ? { text: `FROM (${wrapped[0]}`, plot: at } : { text: 'FROM silver.orders' });
  if (wrapped) lines.push({ text: '  FROM silver.orders' });
  lines.push(joining.ready ? { text: `${wrapped ? '  ' : ''}${how.toUpperCase()} JOIN ${customers.table} USING (${on})`, plot: joining.plot } : unset(joining, '--'));
  if (wrapped) lines.push({ text: `${wrapped[1]})`, plot: at });
  if (middle?.op.type === 'explode') {
    const joined = lines.pop()!;
    lines.push({ ...joined, text: `${joined.text},` }, { text: `  LATERAL ${middle.op.outer ? 'explode_outer' : 'explode'}(${middle.op.column}) AS t(${middle.op.as})`, plot: middle.plot });
  }
  lines.push({ text: `GROUP BY ${by};`, plot: desk.plot });
  return lines;
}

/** A station between the join and the summary, as the start and the end of a query around the join. */
function wrapperFor(op: Op): [string, string] {
  if (op.type === 'cast') return [`SELECT * EXCEPT (${op.column}), ${op.strict ? 'cast' : 'try_cast'}(${op.column} AS ${op.to}) AS ${op.column}`, ''];
  if (op.type === 'distinct' && op.on) return ['SELECT *', `  QUALIFY row_number() OVER (PARTITION BY ${op.on} ORDER BY ${op.on}) = 1`];
  if (op.type === 'distinct') return ['SELECT DISTINCT *', ''];
  throw new Error(`"${op.type}" can't stand after the join`);
}

// The inspectors of level 7: expectations on one table, which count a bad row, drop it, or stop the whole update.
// The screen shows them one after another. The rules follow Databricks: all of them are checked in one pass, after any WHERE.
import type { CodeLine, Issue, Level, Outcome, Round, Row, Run, Shipment, Station, Value } from './simulation';

export type Action = 'warn' | 'drop' | 'fail' | 'where' | 'quarantine';

/** One comparison. `between` and the lists have more than one value, and `IS NOT NULL` has none. */
export interface Check {
  column: string;
  is: '>' | '<=' | '=' | '<>' | 'BETWEEN' | 'IN' | 'NOT IN' | 'IS NOT NULL';
  values: Value[];
}

export interface Expect {
  type: 'expect';
  /** Its name in the code. */
  rule: string;
  /** Not chosen yet when it is missing. */
  checks?: Check[];
  /** How two checks are combined. */
  combine?: 'AND' | 'OR';
  action?: Action;
}

/** Whether every plot is a rule. The boss has one rule on a longer road. */
export function hasRules(round: Round): boolean {
  return round.shipments[0].report !== undefined && round.silver === undefined;
}

export function ruleOf(station: Station): Expect {
  return station.op as Expect;
}

/** The condition as SQL. */
export function sqlOf({ checks, combine }: Expect): string {
  const literal = (value: Value) => (typeof value === 'string' ? `'${value}'` : String(value));
  return checks!
    .map(({ column, is, values }) => {
      const list = values.map(literal);
      return [column, is, ...(is === 'BETWEEN' ? [list.join(' AND ')] : is === 'IN' || is === 'NOT IN' ? [`(${list.join(', ')})`] : list)].join(' ');
    })
    .join(` ${combine} `);
}

export function passes({ checks, combine }: Expect, { values: row }: Row): boolean {
  const results = checks!.map(({ column, is, values }) => {
    const value = row[column];
    if (is === 'IS NOT NULL') return value !== null;
    // The docs don't say how a rule counts when it is neither true nor false.
    if (value === null) throw new Error(`Comparing an empty ${column} is not simulated`);
    switch (is) {
      case '>':
        return value > values[0]!;
      case '<=':
        return value <= values[0]!;
      case '=':
        return value === values[0];
      case '<>':
        return value !== values[0];
      case 'BETWEEN':
        return value >= values[0]! && value <= values[1]!;
      case 'IN':
        return values.includes(value);
      case 'NOT IN':
        return !values.includes(value);
    }
  });
  return combine === 'OR' ? results.some(Boolean) : results.every(Boolean);
}

/** One step per inspector. The rows enter the store together after the last one, or not at all. */
export function qualityRun(round: Round, stations: Station[], shipment: Shipment, inputs: Run['inputs']): Run {
  const rules = stations.map(ruleOf);
  const [{ rows, types }] = inputs;
  const breaks = (row: Row, rule: Expect) => !passes(rule, row);
  /** The inspector who takes this row off the road. WHERE comes first, because it is part of the query that the rules check. */
  const leavesAt = new Map(
    rows.map((row) => {
      const first = (...actions: Action[]) => rules.findIndex((rule) => actions.includes(rule.action!) && breaks(row, rule));
      return [row, [first('where'), first('fail'), first('drop', 'quarantine')].find((plot) => plot >= 0)];
    }),
  );
  const checked = rows.filter((row) => !rules.some((rule) => rule.action === 'where' && breaks(row, rule)));

  const steps: Run['steps'] = [];
  let left = rows;
  let stopped = false;
  for (const [plot, station] of stations.entries()) {
    const rule = rules[plot];
    const broke = (rule.action === 'where' ? rows : checked).filter((row) => breaks(row, rule));
    // The error names one row, even when more of them break the rule.
    const culprit = rule.action === 'fail' ? left.find((row) => leavesAt.get(row) === plot) : undefined;
    stopped = culprit !== undefined;
    const outcomes = left.map((row): Outcome => ({
      status: culprit ? (row === culprit ? 'error' : 'stopped') : leavesAt.get(row) === plot ? 'dropped' : rule.action === 'warn' && broke.includes(row) ? 'counted' : 'passed',
      before: row,
      after: row,
    }));
    steps.push({ plot, station, outcomes, types, broke });
    if (stopped) break;
    left = left.filter((row) => leavesAt.get(row) !== plot);
  }
  const output = stopped ? [] : left;
  return { inputs, steps, output, stopped, issues: findIssues(round, shipment, rows, steps, output, stopped) };
}

function findIssues(round: Round, { expected, report, stops }: Shipment, rows: Row[], steps: Run['steps'], output: Row[], stopped: boolean): Issue[] {
  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], step: number, row: Row, message: string) => issues.push({ kind, step, row: row.id, rowName: row.name, message });
  const key = round.store[0].name;

  if (stops) {
    for (const row of output) add('unexpected', steps.length, row, 'This cart was opened on the road, and nothing stopped the update. These orders entered silver.');
    return issues;
  }
  if (stopped) {
    const step = steps.length - 1;
    add('error', step, steps[step].outcomes.find(({ status }) => status === 'error')!.before, `EXPECTATION_VIOLATION: "${steps[step].station.name}" stopped the whole update at the first order that broke its rule. The good orders did not reach silver either.`);
    return issues;
  }

  const wanted = new Set(expected.map(([value]) => value));
  for (const row of rows) {
    const arrived = output.includes(row);
    if (arrived === wanted.has(row.values[key])) continue;
    if (arrived) {
      const counted = steps.find(({ broke }) => broke!.includes(row));
      add('unexpected', steps.length, row, counted ? `"${counted.station.name}" counted these orders, but still let them into silver.` : 'No rule kept these orders out of silver.');
    } else {
      const step = steps.findIndex(({ outcomes }) => outcomes.some(({ status, before }) => status === 'dropped' && before === row));
      add('lost', step, row, `"${steps[step].station.name}" kept good orders out of silver.`);
    }
  }

  for (const [step, { station, broke }] of steps.entries()) {
    const needed = report![step];
    // The steward did not ask for this number.
    if (!needed) continue;
    const { name } = station;
    if (ruleOf(station).action === 'where') {
      issues.push({ kind: 'count', step, message: `"${name}" uses WHERE, which leaves nothing in the report. The steward does not know how many orders it met.` });
      continue;
    }
    const isBad = (row: Row) => needed.includes(row.values[key]);
    const isReversed = rows.some(isBad) && rows.every((row) => broke!.includes(row) !== isBad(row));
    for (const row of rows) {
      if (broke!.includes(row) === isBad(row)) continue;
      add('count', step, row, isReversed ? `"${name}" is the wrong way round: it passes the bad orders and reports the good ones.` : isBad(row) ? `"${name}" did not count orders that the steward asked about.` : `"${name}" counted orders that the steward did not ask about.`);
    }
  }
  return issues;
}

const VIOLATION: Partial<Record<Action, string>> = { drop: 'DROP ROW', fail: 'FAIL UPDATE' };

/** The SQL of the table with its rules. Quarantine is not an action, so it needs a flag and two more tables. */
export function qualityCode(level: Level, round: Round, stations: Station[]): CodeLine[] {
  const [{ table }] = round.inputs;
  const rules = stations.map((station, plot) => ({ plot, name: station.name, ready: Boolean(ruleOf(station).checks && ruleOf(station).action), ...ruleOf(station) }));
  const ready = rules.filter((rule) => rule.ready);
  const constraints = rules.filter((rule) => rule.action !== 'where' || !rule.ready);
  const filters = ready.filter(({ action }) => action === 'where');
  const flagged = ready.filter(({ action }) => action === 'quarantine');
  const lastReady = constraints.findLast((rule) => rule.ready);

  const lines: CodeLine[] = [{ text: `CREATE OR REFRESH ${flagged.length ? 'PRIVATE STREAMING TABLE orders_checked' : `STREAMING TABLE ${level.target}`}${constraints.length ? ' (' : ''}` }];
  for (const rule of constraints) {
    const { plot, name, action } = rule;
    if (!rule.ready) {
      lines.push({ text: `  -- "${name}" still needs its settings`, plot });
      continue;
    }
    const violation = VIOLATION[action!];
    const comma = rule === lastReady ? '' : ',';
    lines.push({ text: `  CONSTRAINT ${rule.rule}`, plot }, { text: `    EXPECT (${sqlOf(rule)})${violation ? '' : comma}`, plot });
    if (violation) lines.push({ text: `    ON VIOLATION ${violation}${comma}`, plot });
  }
  lines.push({ text: `${constraints.length ? ') ' : ''}AS SELECT *${flagged.length ? ',' : ''}` });
  for (const [i, rule] of flagged.entries()) {
    lines.push({ text: `  ${i ? 'OR ' : ''}NOT (${sqlOf(rule)})${i === flagged.length - 1 ? ' AS is_quarantined' : ''}`, plot: rule.plot });
  }
  lines.push({ text: `FROM STREAM ${table}${filters.length ? '' : ';'}` });
  for (const [i, rule] of filters.entries()) {
    lines.push({ text: `${i ? '  AND' : 'WHERE'} (${sqlOf(rule)})${i === filters.length - 1 ? ';' : ''}`, plot: rule.plot });
  }
  if (flagged.length) {
    const { plot } = flagged[0];
    for (const [target, not] of [[level.target, 'NOT '], [`${level.target}_quarantine`, '']]) {
      lines.push({ text: '' }, { text: `CREATE OR REFRESH STREAMING TABLE ${target}`, plot }, { text: 'AS SELECT * EXCEPT (is_quarantined)', plot }, { text: `FROM STREAM orders_checked WHERE ${not}is_quarantined;`, plot });
    }
  }
  return lines;
}

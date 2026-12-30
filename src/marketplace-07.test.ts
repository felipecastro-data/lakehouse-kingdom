import { expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_07 as level } from './levels';
import { crystalsAt, lastMoment } from './playback';
import { ruleOf, sqlOf } from './quality';
import { type Build, choose, costOf, run, stationById, toCode } from './simulation';

const [repair, build] = level.rounds;
const WINNER = ['crates:positive,drop', 'price:gift,warn', 'ore:known,warn', 'seal:crown,fail'];
const ACTIONS = ['warn', 'drop', 'fail', 'where', 'quarantine'];

/** What goes wrong on each day. */
function problems(rules: Build): string[] {
  return build.shipments.map((shipment) => run(level, build, rules, shipment).issues.map(({ kind, rowName }) => `${kind} ${rowName ?? ''}`.trim()).join(', '));
}

it('opens with two rules that stop everything, and 1 of 9 builds repairs it', () => {
  const { output, issues } = run(level, repair, repair.start, repair.shipments[0]);
  expect(output).toEqual([]);
  expect(issues.map(({ kind, rowName }) => [kind, rowName])).toEqual([['error', 'Order 2']]);
  const { builds, winners } = checkRound(level, repair);
  expect(builds).toHaveLength(9);
  expect(winners).toEqual([['customer:drop', 'town:warn']]);
});

it('treats every action as the design says', () => {
  const outcomes = WINNER.map((id, plot) => ACTIONS.map((action) => problems(WINNER.with(plot, choose(level, id, 1, action)))));
  const opened = 'unexpected Order 701, unexpected Order 704';
  expect(outcomes).toEqual([
    [['unexpected Order 502', 'unexpected Order 604', ''], ['', '', ''], ['error Order 502', 'error Order 604', ''], ['count', 'count', ''], ['', '', '']],
    [['', '', ''], ['lost Order 503', 'lost Order 605', ''], ['error Order 503', 'error Order 605', ''], ['lost Order 503, count', 'lost Order 605, count', ''], ['lost Order 503', 'lost Order 605', '']],
    [['', '', ''], ['', 'lost Order 602', ''], ['', 'error Order 602', ''], ['count', 'lost Order 602, count', ''], ['', 'lost Order 602', '']],
    [['', '', 'unexpected Order 701, unexpected Order 702, unexpected Order 704'], ['', '', opened], ['', '', ''], ['', '', opened], ['', '', opened]],
  ]);
});

it('finds the wrong conditions, and says when a rule is the wrong way round', () => {
  expect(problems(WINNER.with(0, 'crates:range,drop'))).toEqual(['', 'lost Order 601, count Order 601', '']);
  expect(problems(WINNER.with(1, 'price:positive,warn'))).toEqual(['', 'count Order 603', '']);
  expect(problems(WINNER.with(2, 'ore:filled,warn'))).toEqual(['', 'count Order 602', '']);
  expect(problems(WINNER.with(3, 'seal:filled,fail'))).toEqual(['', '', 'unexpected Order 701, unexpected Order 702, unexpected Order 704']);
  const reversed = run(level, build, WINNER.with(0, 'crates:none,drop'), build.shipments[0]).issues;
  expect(reversed.some(({ message }) => message.includes('wrong way round'))).toBe(true);
});

it('passes the level checker: 2 of 50,625 builds win, and 1 fits the budget', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  expect([builds.length, todayOnly.length]).toEqual([50625, 702]);
  expect(winners).toEqual([WINNER, WINNER.with(0, 'crates:positive,quarantine')]);
  expect(inBudget).toEqual([WINNER]);
  expect(costOf(level, WINNER)).toBe(4);
}, 30000);

it('checks every rule in one pass, whatever the order of the inspectors', () => {
  // The first inspector drops order 502, and the last one still has to count it or stop for it.
  const twice = (action: string) => run(level, { ...build, start: [] }, ['crates:positive,drop', 'price:gift,warn', 'ore:known,warn', `crates:positive,${action}`], build.shipments[0]);
  expect(twice('warn').steps[3].broke!.map(({ name }) => name)).toEqual(['Order 502']);
  expect(twice('fail').stopped).toBe(true);
  // WHERE is part of the query, so the rules never see what it removed.
  const filtered = run(level, build, ['crates:positive,fail', 'price:gift,warn', 'ore:known,warn', 'crates:positive,where'], build.shipments[0]);
  expect(filtered.stopped).toBe(false);
  expect(filtered.steps[0].broke).toEqual([]);
});

it('answers the prediction: the rest of the opened cart enters silver', () => {
  const { output, stopped } = run(level, build, level.prediction.build, build.shipments[2]);
  expect(stopped).toBe(false);
  expect(output.map(({ name }) => name)).toEqual(['Order 701', 'Order 704']);
});

it('brings no row to the store when the update stops, and keeps quarantined rows in sight', () => {
  const states = (rules: Build, day: number) => {
    const recorded = run(level, build, rules, build.shipments[day]);
    return Object.fromEntries(crystalsAt(recorded, lastMoment(recorded), 5).map(({ row, state, distance }) => [row.id, `${state} ${Math.round(distance)}`]));
  };
  const stopped = states(WINNER, 2);
  expect(stopped['702']).toBe('error 4');
  expect(Object.values(stopped).some((state) => state.endsWith(' 5'))).toBe(false);
  expect(states(WINNER, 0)['502']).toBe('dropped 1');
  expect(states(WINNER.with(0, 'crates:positive,quarantine'), 0)['502']).toBe('accepted 1');
  // A wrong count does not make silver refuse the row.
  expect(states(WINNER.with(1, 'price:positive,warn'), 1)['603']).toBe('accepted 5');
});

it('shows every condition as the SQL that it runs', () => {
  for (const { id, settings } of level.stations) {
    if (settings!.length < 2) continue;
    for (const option of settings![0].options) expect(option.name).toBe(sqlOf(ruleOf(stationById(level, `${id}:${option.id},warn`))));
  }
});

it('writes the SQL of the rules, a filter and a quarantine', () => {
  const sql = (rules: Build) => toCode(level, build, rules).map(({ text }) => text).join('\n');
  expect(sql(WINNER)).toBe(`CREATE OR REFRESH STREAMING TABLE silver.orders (
  CONSTRAINT has_crates
    EXPECT (crates > 0)
    ON VIOLATION DROP ROW,
  CONSTRAINT has_price
    EXPECT (price > 0 OR kind = 'gift'),
  CONSTRAINT known_ore
    EXPECT (ore IN ('iron', 'coal', 'tin')),
  CONSTRAINT crown_seal
    EXPECT (seal = 'crown')
    ON VIOLATION FAIL UPDATE
) AS SELECT *
FROM STREAM bronze.orders;`);
  expect(sql(WINNER.with(3, 'seal:crown,where'))).toContain("    EXPECT (ore IN ('iron', 'coal', 'tin'))\n) AS SELECT *\nFROM STREAM bronze.orders\nWHERE (seal = 'crown');");
  const quarantine = sql(WINNER.with(0, 'crates:positive,quarantine'));
  expect(quarantine).toContain('CREATE OR REFRESH PRIVATE STREAMING TABLE orders_checked (');
  expect(quarantine).toContain(') AS SELECT *,\n  NOT (crates > 0) AS is_quarantined\nFROM STREAM bronze.orders;');
  expect(quarantine).toContain('CREATE OR REFRESH STREAMING TABLE silver.orders_quarantine\nAS SELECT * EXCEPT (is_quarantined)\nFROM STREAM orders_checked WHERE is_quarantined;');
  expect(sql(build.start)).toContain('-- "Crates" still needs its settings');
});

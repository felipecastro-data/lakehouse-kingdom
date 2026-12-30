import { expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_BOSS as level } from './levels';
import { crystalsAt, lastMoment } from './playback';
import { type Build, type Shipment, type Value, costOf, isFixed, run, toCode, trace } from './simulation';

const [round] = level.rounds;
const [today, tomorrow] = round.shipments;
const WINNER: Build = ['union:name', 'try_cast', 'one_per_order', 'silver:drop', 'join:left', 'explode_outer', 'gold:distinct,ore,mv'];

const goldOf = (build: Build, shipment: Shipment): Value[][] => run(level, round, build, shipment).output.map(({ values }) => round.store.map(({ name }) => values[name]));

/** What goes wrong on each day, without the closing line of every wrong gold row. */
function problems(build: Build): string[] {
  return round.shipments.map((shipment) =>
    run(level, round, build, shipment).issues.filter(({ message }) => !message.startsWith('In the end, ')).map(({ kind, rowName, step }) => `${step} ${kind} ${rowName ?? ''}`.trim()).join(', '),
  );
}

it('wins with a clean pipeline, on both days', () => {
  expect(problems(WINNER)).toEqual(['', '']);
  expect(goldOf(WINNER, tomorrow)).toHaveLength(3);
  expect(costOf(level, WINNER)).toBe(24);
});

it('passes the level checker: 6 of 131,904 builds win, and 3 fit the budget', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, round);
  expect([builds.length, winners.length, todayOnly.length]).toEqual([131904, 6, 138]);
  expect(inBudget).toEqual([WINNER.with(2, 'distinct'), WINNER, WINNER.with(1, 'one_per_order').with(2, 'try_cast')]);
}, 60000);

it('lets the player move stations only between the three empty plots', () => {
  // The last one is past the end of the road, where the arrow keys can ask for it.
  expect([0, 1, 2, 3, 4, 5, 6, 7].map((plot) => isFixed(round, plot))).toEqual([true, false, false, true, true, false, true, false]);
});

it('names the orders and the station behind every mistake', () => {
  const mistakes: [string, Build][] = [
    ['union by position', WINNER.with(0, 'union:position')],
    ['no conversion', WINNER.with(1, null)],
    ['plain cast', WINNER.with(1, 'cast')],
    ['nothing for repeats', WINNER.with(2, null)],
    ['warn', WINNER.with(3, 'silver:warn')],
    ['stop', WINNER.with(3, 'silver:fail')],
    ['where', WINNER.with(3, 'silver:where')],
    ['inner join', WINNER.with(4, 'join:inner')],
    ['right join', WINNER.with(4, 'join:right')],
    ['full join', WINNER.with(4, 'join:full')],
    ['closed lists', WINNER.with(5, null).with(6, 'gold:distinct,rows,mv')],
    ['explode', WINNER.with(5, 'explode')],
    ['count(*) for orders', WINNER.with(6, 'gold:rows,ore,mv')],
    ['count(*) for crates', WINNER.with(6, 'gold:distinct,rows,mv')],
    ['table', WINNER.with(6, 'gold:distinct,ore,table')],
    ['distinct before the conversion', WINNER.with(1, 'distinct').with(2, 'try_cast')],
    ['repeats after the lists', level.prediction.build],
  ];
  expect(Object.fromEntries(mistakes.map(([name, build]) => [name, problems(build)]))).toMatchInlineSnapshot(`
    {
      "closed lists": [
        "5 changed",
        "5 changed",
      ],
      "count(*) for crates": [
        "",
        "6 changed Ashford",
      ],
      "count(*) for orders": [
        "6 changed Ashford",
        "6 changed Ashford, 6 changed Brim",
      ],
      "distinct before the conversion": [
        "",
        "1 repeated Order 901",
      ],
      "explode": [
        "",
        "5 lost Order 905",
      ],
      "full join": [
        "4 no_order Customer Wen, 7 unexpected Dunmoor",
        "4 no_order Customer Wen, 7 unexpected Dunmoor",
      ],
      "inner join": [
        "",
        "4 lost Order 903, 7 lost",
      ],
      "no conversion": [
        "2 unexpected Order 805, 2 count Order 805",
        "2 unexpected Order 902, 2 count Order 902",
      ],
      "nothing for repeats": [
        "5 repeated Order 802",
        "2 count Order 902, 5 repeated Order 901",
      ],
      "plain cast": [
        "1 error Order 805",
        "1 error Order 902",
      ],
      "repeats after the lists": [
        "3 count Order 803, 5 lost Order 801: iron, 5 lost Order 806: iron",
        "3 count Order 902, 5 lost Order 901: iron, 5 lost Order 904: coal",
      ],
      "right join": [
        "4 no_order Customer Wen, 7 unexpected Dunmoor",
        "4 lost Order 903, 4 no_order Customer Wen, 7 lost, 7 unexpected Dunmoor",
      ],
      "stop": [
        "3 error Order 803",
        "3 error Order 902",
      ],
      "table": [
        "",
        "7 stale Ashford, 7 stale Brim, 7 stale no town",
      ],
      "union by position": [
        "0 changed Order 802, 0 changed Order 805, 0 changed Order 806",
        "0 changed Order 901, 0 changed Order 902, 0 changed Order 905, 0 changed Order 906",
      ],
      "warn": [
        "3 unexpected Order 803, 3 unexpected Order 805",
        "3 unexpected Order 902",
      ],
      "where": [
        "3 count",
        "3 count",
      ],
    }
  `);
});

it('fails in the gold query only where Spark does', () => {
  // Checked on Spark 4.3: it leaves out the conversion of a price that nothing in gold uses, so nothing can fail.
  expect(run(level, round, WINNER.with(1, null).with(5, 'cast').with(6, 'gold:distinct,rows,mv'), today).stopped).toBe(false);
  expect(run(level, round, WINNER.with(1, 'cast'), today).stopped).toBe(true);
  expect(run(level, round, WINNER.with(2, 'explode'), today).issues[0].message).toContain('AMBIGUOUS_REFERENCE');
  // Both in silver is fine: the second one replaces the column.
  expect(run(level, round, WINNER.with(1, 'explode').with(2, 'explode_outer').with(5, null), today).stopped).toBe(false);
});

it('shows gold as a table that stopped at the first day', () => {
  const build = WINNER.with(6, 'gold:distinct,ore,table');
  expect(goldOf(build, tomorrow)).toEqual(goldOf(WINNER, today));
  const recorded = run(level, round, build, tomorrow);
  const atStore = crystalsAt(recorded, lastMoment(recorded), 8).filter(({ distance }) => distance > 7);
  expect(atStore.map(({ state }) => state)).toEqual(['refused', 'refused', 'refused']);
});

it('can follow every row that it reports back to a mine', () => {
  for (const build of [level.prediction.build, WINNER.with(4, 'join:full'), WINNER.with(3, 'silver:warn'), WINNER.with(1, 'distinct').with(2, 'try_cast')]) {
    for (const shipment of round.shipments) {
      const recorded = run(level, round, build, shipment);
      for (const { row } of recorded.issues) if (row) expect(trace(recorded, row).source).toBeDefined();
    }
  }
});

it('answers the prediction: right orders, too few crates, and no error', () => {
  const { stopped, steps } = run(level, round, level.prediction.build, tomorrow);
  expect(stopped).toBe(false);
  expect(goldOf(level.prediction.build, tomorrow)).toEqual(expect.arrayContaining([['Ashford', 3, 2], ['Brim', 1, 1], [null, 1, 1]]));
  expect(steps[3].broke).toHaveLength(4);
});

it('writes silver in Python and gold in SQL', () => {
  const code = (build: Build) => toCode(level, round, build).map(({ text }) => text).join('\n');
  // The recap leaves out how the tables are read.
  const lines = (text: string) => text.split('\n').filter(Boolean);
  expect(lines(code(WINNER))).toEqual(expect.arrayContaining(lines(level.recap.code)));
  expect(code(WINNER.with(3, 'silver:where'))).toContain('    .filter("price IS NOT NULL")\n  )');
  expect(code(level.prediction.build)).toContain(`FROM (SELECT *
  FROM silver.orders
  LEFT JOIN bronze.customers USING (customer)
  QUALIFY row_number() OVER (PARTITION BY order_id ORDER BY order_id) = 1)
GROUP BY town;`);
  expect(code(round.start)).toContain('# "Silver gate" still needs its settings');
});

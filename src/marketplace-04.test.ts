import { describe, expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_04 as level } from './levels';
import { crystalsAt, lastMoment } from './playback';
import { type Build, costOf, isReady, run, toCode, trace } from './simulation';

const [repair, build] = level.rounds;
const SUMMARY = 'summarise:ore,rows,estimate';
const CORRECT: Build = ['one_per_order', SUMMARY, null];
const today = (stations: Build) => run(level, build, stations, build.shipments[0]);
const tomorrow = (stations: Build) => run(level, build, stations, build.shipments[1]);
const summary = ({ issues }: ReturnType<typeof run>) => issues.map(({ kind, step, rowName }) => [kind, step, rowName]);

describe('round 1', () => {
  it('opens with two totals that counted a repeat', () => {
    const result = run(level, repair, repair.start, repair.shipments[0]);
    expect(result.output.map(({ values }) => Object.values(values))).toEqual([['iron', 22], ['coal', 8], ['tin', 5]]);
    expect(summary(result)).toEqual([
      ['repeated', 0, 'Order 3 (again)'],
      ['changed', 0, 'iron'],
      ['repeated', 0, 'Order 2 (again)'],
      ['changed', 0, 'coal'],
    ]);
  });

  it('is won by removing the repeats first', () => {
    const { builds, winners } = checkRound(level, repair);
    expect(builds).toHaveLength(5);
    expect(winners).toEqual([['distinct', 'total']]);
  });
});

describe('round 2', () => {
  it('accepts the correct pipeline on both shipments', () => {
    expect(today(CORRECT).issues).toEqual([]);
    expect(tomorrow(CORRECT).issues).toEqual([]);
  });

  it('passes today and fails tomorrow when a new scroll hides the repeat', () => {
    expect(today(['distinct', SUMMARY]).issues).toEqual([]);
    expect(summary(tomorrow(['distinct', SUMMARY]))).toEqual([
      ['repeated', 1, 'Order 601 (again)'],
      ['changed', 1, 'iron'],
      ['repeated', 1, 'Order 604 (again)'],
      ['changed', 1, 'coal'],
    ]);
  });

  it('names the orders that were lost or filled in', () => {
    expect(summary(today(['one_per_customer_ore', SUMMARY]))).toEqual([
      ['lost', 0, 'Order 503'],
      ['lost', 0, 'Order 507'],
      ['changed', 1, 'iron'],
      ['changed', 1, 'coal'],
    ]);
    expect(summary(tomorrow(['one_per_order', 'drop_any_null', SUMMARY]))).toEqual([['lost', 1, 'Order 603'], ['changed', 2, 'coal']]);
    expect(summary(tomorrow(['one_per_order', 'fill_crates', SUMMARY]))).toEqual([['invented', 1, 'Order 603'], ['changed', 2, 'coal']]);
  });

  it('blames the function when the right rows were counted', () => {
    const crates = tomorrow(['one_per_order', 'summarise:ore,crates,estimate']);
    expect(crates.issues.map(({ rowName, message }) => [rowName, message])).toEqual([
      ['coal', 'count(crates) skips the rows where crates is NULL. That is not what orders means.'],
    ]);
    expect(today(['one_per_order', 'summarise:ore,rows,count']).issues[0].message).toContain('counts every row, even when the customer is the same');
  });

  it('refuses the wrong level of detail', () => {
    expect(today(['one_per_order', 'summarise:ore_customer,rows,estimate']).issues.map(({ message }) => message)).toEqual([
      'Gold wants one row per ore, but "Summarise" made one per ore and customer.',
    ]);
  });

  it('waits for the settings of Summarise', () => {
    expect(isReady(level, 'summarise')).toBe(false);
    expect(today(['one_per_order', 'summarise']).steps).toEqual([]);
    expect(toCode(level, build, ['summarise'])[2].text.trim()).toBe('# "Summarise" still needs its settings');
  });
});

it('finds no wrong idea that wins, and fewer than 1 in 20 builds that do', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  // The counts in docs/levels/marketplace-04.md.
  expect([builds.length, winners.length, inBudget.length, todayOnly.length]).toEqual([938, 10, 1, 50]);
  expect(inBudget[0]).toEqual(CORRECT.slice(0, 2));
  expect(costOf(level, inBudget[0])).toBe(8);
  expect(costOf(level, ['one_per_order', 'summarise:ore,rows,exact'])).toBe(10);
});

it('answers the prediction question as the level says', () => {
  const result = tomorrow(level.prediction.build);
  expect([result.refusedAt, result.output]).toEqual([1, []]);
  expect(result.issues[0].message).toContain('order_id');
});

it('merges the crystals of a group, and remembers them', () => {
  const result = tomorrow(CORRECT);
  const ids = (moment: number) => crystalsAt(result, moment, 4).filter(({ state }) => state !== 'dropped').map(({ row }) => row.id);
  expect(ids(1)).toHaveLength(7);
  expect(ids(2)).toEqual(['group iron', 'group coal', 'group salt']);
  expect(crystalsAt(result, lastMoment(result), 4).filter(({ state }) => state === 'accepted')).toHaveLength(3);
  expect(trace(result, 'group coal').parts!.map(({ name }) => name)).toEqual(['Order 603', 'Order 604', 'Order 605']);
  expect(trace(result, '604').visits.map(({ outcome }) => outcome.status)).toEqual(['passed', 'merged']);
});

it('writes the code of both stations', () => {
  expect(toCode(level, build, CORRECT).map(({ text }) => text)).toEqual([
    'gold = (',
    '    spark.read.table("silver.orders")',
    '    .dropDuplicates(["order_id"])',
    '    .groupBy("ore").agg(',
    '        expr("count(*) AS orders"),',
    '        expr("approx_count_distinct(customer) AS buyers"),',
    '        expr("avg(crates) AS avg_crates"),',
    '    )',
    ')',
    'gold.write.mode("overwrite").saveAsTable("gold.ore_sales")',
  ]);
});

import { describe, expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_02 as level } from './levels';
import { type Build, choose, isReady, run, toCode, trace } from './simulation';

const [repair, build] = level.rounds;
const JOIN = 'join:left,orders,both';
const CORRECT: Build = ['union:name', 'distinct', JOIN, null];
const today = (stations: Build) => run(level, build, stations, build.shipments[0]);
const tomorrow = (stations: Build) => run(level, build, stations, build.shipments[1]);
const summary = ({ issues }: ReturnType<typeof run>) => issues.map(({ kind, step, row }) => [kind, step, row]);

describe('round 1', () => {
  it('opens with a lost order and copies of three others', () => {
    expect(summary(run(level, repair, repair.start, repair.shipments[0]))).toEqual([
      ['repeated', 0, '1*2'],
      ['repeated', 0, '2'],
      ['lost', 0, '4'],
      ['repeated', 0, '5*2'],
    ]);
  });

  it('is won by a left join, or its mirror image, on both key columns', () => {
    const { builds, winners } = checkRound(level, repair);
    expect(builds).toHaveLength(26);
    expect(winners).toEqual([['join:left,orders,both'], ['join:right,customers,both']]);
  });
});

describe('round 2', () => {
  it('accepts the correct pipeline on both shipments', () => {
    expect(today(CORRECT).issues).toEqual([]);
    expect(tomorrow(CORRECT).issues).toEqual([]);
  });

  it('shows what a union by position does to every South order', () => {
    const result = today(['union:position', 'distinct', JOIN, null]);
    expect(summary(result)).toEqual([105, 106, 107, 108].map((id) => ['changed', 0, `${id}@1`]));
    expect(result.issues[0].message).toContain('crates landed in customer_no, and customer_no in crates');
  });

  it('passes today and fails tomorrow without distinct, or with half a key', () => {
    const repeats: Build = ['union:name', null, JOIN, null];
    expect(today(repeats).issues).toEqual([]);
    expect(summary(tomorrow(repeats))).toEqual([['repeated', 2, '203@1']]);

    const halfKey: Build = ['union:name', 'distinct', 'join:left,orders,number', null];
    expect(today(halfKey).issues).toEqual([]);
    expect(tomorrow(halfKey).issues.map(({ kind, rowName }) => [kind, rowName])).toEqual([
      ['repeated', 'Order 201'],
      ['repeated', 'Order 202'],
      ['repeated', 'Order 207'],
    ]);
  });

  it('never matches an empty customer number', () => {
    expect(summary(tomorrow(['union:name', 'distinct', 'join:inner,orders,both', null]))).toEqual([
      ['lost', 2, '204'],
      ['lost', 2, '206@1'],
    ]);
  });

  it('follows a copy back to the mine', () => {
    const result = tomorrow(['union:name', null, 'join:left,orders,number', null]);
    const { input, visits } = trace(result, '207@1*2');
    expect([input, visits.map(({ step }) => step)]).toEqual([1, [0, 1]]);
  });

  it('waits until every gate has its settings', () => {
    expect(build.start.every((id) => isReady(level, id))).toBe(false);
    expect(today(build.start).steps).toEqual([]);
    expect(choose(level, JOIN, 0, 'cross')).toBe('join:cross,orders,');
    expect(isReady(level, 'join:cross,orders,')).toBe(true);
    expect(isReady(level, choose(level, 'join:cross,orders,', 0, 'left'))).toBe(false);
  });
});

it('finds no wrong idea that wins, and fewer than 1 in 20 builds that do', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  for (const [union, before, join, after] of winners) {
    expect(union).toBe('union:name');
    expect([before, after]).toContain('distinct');
    expect(join).toContain('both');
  }
  // The counts in docs/levels/marketplace-02.md.
  expect([builds.length, winners.length, inBudget.length, todayOnly.length]).toEqual([676, 10, 4, 42]);
});

it('answers the prediction question as the level says', () => {
  expect(tomorrow(level.prediction.build).issues.map(({ kind, rowName }) => [kind, rowName])).toEqual([
    ['lost', 'Order 204'],
    ['lost', 'Order 206'],
    ['no_order', 'Customer Wen'],
    ['no_order', 'Customer Ilse'],
  ]);
});

it('writes the code of both gates', () => {
  const code = toCode(level, build, CORRECT).map(({ text }) => text);
  expect(code).toContain('orders = north.unionByName(south)');
  expect(code).toContain('    .join(customers.alias("c"), expr("o.town = c.town AND o.customer_no = c.customer_no"), "left")');
});

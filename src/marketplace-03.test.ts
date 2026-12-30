import { describe, expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_03 as level } from './levels';
import { lastMoment } from './playback';
import { type Build, costOf, run, toCode } from './simulation';

const [repair, build] = level.rounds;
const CORRECT: Build = ['split', 'remove_straw', 'explode_outer', 'drop_items', null];
const today = (stations: Build) => run(level, build, stations, build.shipments[0]);
const tomorrow = (stations: Build) => run(level, build, stations, build.shipments[1]);
const summary = ({ issues }: ReturnType<typeof run>) => issues.map(({ kind, step, rowName }) => [kind, step, rowName]);

describe('round 1', () => {
  it('opens with a lost crate, at the explode', () => {
    expect(summary(run(level, repair, repair.start, repair.shipments[0]))).toEqual([['lost', 2, 'Crate 2']]);
  });

  it('is won by explode_outer, with the rename anywhere', () => {
    const { builds, winners } = checkRound(level, repair);
    expect(builds).toHaveLength(206);
    expect(winners).toHaveLength(4);
    for (const winner of winners) expect(winner.filter((id) => id !== 'rename')).toEqual(['split', 'explode_outer', 'drop_items']);
  });
});

describe('round 2', () => {
  it('accepts the correct pipeline on both shipments', () => {
    expect(today(CORRECT).issues).toEqual([]);
    expect(tomorrow(CORRECT).issues).toEqual([]);
  });

  it('names the crate a filter loses, and why', () => {
    const strict = today(['split', 'explode_outer', 'not_straw', 'drop_items']);
    expect(summary(strict)).toEqual([['lost', 2, 'Crate 303']]);
    expect(strict.issues[0].message).toContain('NULL is never true');

    const orEmpty: Build = ['split', 'explode_outer', 'not_straw_or_empty', 'drop_items'];
    expect(today(orEmpty).issues).toEqual([]);
    expect(summary(tomorrow(orEmpty))).toEqual([['lost', 2, 'Crate 402: straw']]);
  });

  it('refuses straw, and items that were opened twice', () => {
    expect(summary(today(['split', 'explode_outer', 'drop_items']))).toEqual([
      ['unexpected', 3, 'Crate 302: straw'],
      ['unexpected', 3, 'Crate 305: straw'],
    ]);
    const twice = today(['split', 'remove_straw', 'explode_outer', 'explode', 'drop_items']);
    expect(new Set(twice.output.map(({ id }) => id)).size).toBe(twice.output.length);
    expect(twice.issues.map(({ kind }) => kind)).toEqual(['repeated', 'repeated', 'repeated', 'repeated', 'lost']);
  });

  it('refuses a missing column and an extra one', () => {
    expect(today([]).issues.map(({ message }) => message)).toEqual([
      'Silver expects a column item, and it did not arrive.',
      'Silver has no column items, but it is still there.',
    ]);
  });

  it('stops before any row moves when a column is missing or has the wrong type', () => {
    for (const [stations, plot, code] of [
      [['split', 'drop_items', 'explode'], 2, 'UNRESOLVED_COLUMN'],
      [['explode', 'split'], 0, 'DATATYPE_MISMATCH'],
      [['split', null, 'not_straw'], 2, 'UNRESOLVED_COLUMN'],
    ] as [Build, number, string][]) {
      const result = today(stations);
      expect([result.refusedAt, result.steps, result.output, lastMoment(result)]).toEqual([plot, [], [], 0]);
      expect(result.issues[0].message).toContain(code);
    }
  });
});

it('finds no wrong idea that wins, and fewer than 1 in 20 builds that do', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  // The counts in docs/levels/marketplace-03.md.
  expect([builds.length, winners.length, inBudget.length, todayOnly.length]).toEqual([3620, 3, 1, 5]);
  expect(inBudget[0]).toEqual(CORRECT.slice(0, 4));
  expect(costOf(level, inBudget[0])).toBe(8);
});

it('answers the prediction question as the level says', () => {
  expect(summary(tomorrow(level.prediction.build))).toEqual([
    ['lost', 2, 'Crate 402'],
    ['lost', 2, 'Crate 403'],
  ]);
});

it('writes the code of the list stations', () => {
  expect(toCode(level, build, CORRECT).slice(2, 6).map(({ text }) => text.trim())).toEqual([
    '.withColumn("items", split("items", ","))',
    '.withColumn("items", array_remove("items", "straw"))',
    '.withColumn("item", explode_outer("items"))',
    '.drop("items")',
  ]);
});

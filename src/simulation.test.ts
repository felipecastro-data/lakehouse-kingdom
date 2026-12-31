import { describe, expect, it } from 'vitest';
import life from './assets/life.json';
import { checkRound } from './checker';
import { LEVELS, MARKETPLACE_01 as level } from './levels';
import { type Build, costOf, run, toCode } from './simulation';

const [repair, build] = level.rounds;
const today = (stations: Build) => run(level, build, stations, build.shipments[0]);
const tomorrow = (stations: Build) => run(level, build, stations, build.shipments[1]);
const summary = ({ issues }: ReturnType<typeof run>) => issues.map(({ kind, step, row }) => [kind, step, row && Number(row)]);

const CORRECT: Build = ['try_cast_price', 'try_cast_weight', 'drop_empty_price', null];

describe('round 1', () => {
  it('fails as it opens: the cast creates a null that nothing removes', () => {
    expect(summary(run(level, repair, repair.start, repair.shipments[0]))).toEqual([['empty', 1, 3]]);
  });

  it('is won only by converting before filtering', () => {
    expect(checkRound(level, repair).winners).toEqual([['try_cast_price', 'drop_empty_price']]);
  });
});

describe('round 2', () => {
  it('accepts the correct pipeline on both shipments, with empty plots anywhere', () => {
    expect(today(CORRECT).issues).toEqual([]);
    expect(tomorrow(CORRECT).issues).toEqual([]);
    expect(tomorrow([null, ...CORRECT.slice(0, 3)]).issues).toEqual([]);
  });

  it('refuses the answer to round 1, because weight is still text', () => {
    expect(summary(today(['try_cast_price', 'drop_empty_price']))).toEqual([['type', 2, undefined]]);
  });

  it('shows which valid orders a filter on any null loses, and where', () => {
    expect(summary(today(['try_cast_price', 'try_cast_weight', 'drop_any_null']))).toEqual([
      ['lost', 2, 102],
      ['lost', 2, 108],
    ]);
  });

  it("lets a filter on 'unknown' pass today and fail tomorrow", () => {
    const stations = ['not_unknown', 'try_cast_price', 'try_cast_weight'];
    expect(today(stations).issues).toEqual([]);
    expect(summary(tomorrow(stations))).toEqual([
      ['empty', 1, 202],
      ['empty', 1, 204],
      ['empty', 1, 206],
    ]);
  });

  it('points at the station that invented a price', () => {
    expect(summary(today(['try_cast_price', 'try_cast_weight', 'fill_price']))).toEqual([
      ['invented', 2, 103],
      ['invented', 2, 105],
      ['invented', 2, 110],
    ]);
  });

  it('stops the whole run when a plain cast meets text', () => {
    const result = today(['try_cast_weight', 'cast_price']);
    expect(summary(result)).toEqual([['error', 1, 103]]);
    expect(result.output).toEqual([]);
  });

  it('stops the run when a number is compared with text', () => {
    expect(summary(today(['try_cast_price', 'not_unknown']))).toEqual([['error', 1, 101]]);
  });
});

describe('level checker', () => {
  it('finds no wrong idea that wins, and fewer than 1 in 20 builds that do', () => {
    const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
    console.log(`${builds.length} builds, ${winners.length} win:\n${winners.map((winner) => winner.join(' > ')).join('\n')}`);

    expect(winners.length).toBeGreaterThan(0);
    expect(winners.length / builds.length).toBeLessThan(1 / 20);
    // The concept itself: every winner converts both columns, and checks the price after converting it.
    for (const winner of winners) {
      expect(winner).toContain('try_cast_weight');
      expect(winner).toContain('try_cast_price');
      expect(winner.indexOf('drop_empty_price')).toBeGreaterThan(winner.indexOf('try_cast_price'));
    }
    // The counts in docs/levels/marketplace-01.md.
    expect([builds.length, winners.length, inBudget.length, todayOnly.length]).toEqual([1100, 19, 3, 50]);
  });
});

it('adds up credits and writes the code in plot order', () => {
  expect(costOf(level, CORRECT)).toBe(6);
  expect(toCode(level, build, ['drop_empty_price', null, 'cast_price']).map(({ plot }) => plot)).toEqual([
    undefined,
    undefined,
    0,
    2,
    undefined,
    undefined,
  ]);
});

it('answers the prediction question as the level says', () => {
  expect(tomorrow(level.prediction.build)).toMatchObject({ stopped: true, output: [] });
});

it('has a picture for what every wagon of the Marketplace carries', () => {
  for (const { goods } of LEVELS.flatMap(({ rounds }) => rounds).flatMap(({ inputs }) => inputs)) expect(life.frames).toHaveProperty(goods);
});

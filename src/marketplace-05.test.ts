import { describe, expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_05 as level } from './levels';
import { crystalsAt } from './playback';
import { costOf, run, toCode } from './simulation';
import { minutesOf } from './tuning';

const [repair, build] = level.rounds;
const CORRECT = 'desk:256,100mb,8,4,16';
const both = (desk: string) => build.shipments.map((shipment) => run(level, build, [desk], shipment));
const minutes = ({ steps }: ReturnType<typeof run>) => Number(minutesOf(steps.map(({ stage }) => stage!)).toFixed(1));

describe('round 1', () => {
  const attempt = (desk: string) => run(level, repair, [desk], repair.shipments[0]);

  it('opens late, with idle cores and spill', () => {
    const { issues } = attempt(repair.start[0]!);
    expect(issues.map(({ message }) => message)).toEqual([
      'The orders arrived after 52.0 minutes. The deadline was 13.',
      '"Remove repeats" had only 8 tasks, so 8 of the 16 cores had nothing to do.',
      '"Remove repeats" gave each task 8 GB, but a task has 2.4 GB of memory. The rest spilled to disk.',
    ]);
  });

  it('is not saved by more workers, only by more partitions', () => {
    expect(['8,4', '8,8', '256,4', '256,8'].map((desk) => minutes(attempt(`small_desk:${desk}`)))).toEqual([52, 50, 12.3, 6.1]);
    expect(checkRound(level, repair).winners).toEqual([['small_desk:256,4'], ['small_desk:256,8']]);
  });
});

describe('round 2', () => {
  it('takes the minutes that the design promises', () => {
    const table = Object.fromEntries(['8,100mb,8,4,16', '32,100mb,8,4,16', '256,10mb,8,4,16', '256,10mb,8,6,16', '20000,100mb,8,4,16', '256,100mb,8,4,16'].map((desk) => [desk, both(`desk:${desk}`).map(minutes)]));
    expect(table).toEqual({
      '8,100mb,8,4,16': [52.1, 259],
      '32,100mb,8,4,16': [12.1, 134.6],
      '256,10mb,8,4,16': [20.5, 52],
      '256,10mb,8,6,16': [14, 35.6],
      '20000,100mb,8,4,16': [32.9, 93.2],
      '256,100mb,8,4,16': [12.3, 52],
    });
  });

  it('stops tomorrow when the broadcast is forced', () => {
    for (const choice of ['hint', '20gb']) {
      const [today, tomorrow] = both(`desk:256,${choice},8,4,16`);
      expect(today.issues).toEqual([]);
      expect([tomorrow.stopped, tomorrow.output, tomorrow.issues[0].kind]).toEqual([true, [], 'refused_broadcast']);
    }
  });

  it('blames what made the run late', () => {
    const causes = (desk: string, day: number) => both(desk)[day].issues.slice(1).map(({ message }) => message);
    expect(causes('desk:256,10mb,8,4,16', 0)).toEqual(['Customers is only 80 MB, but every order was shuffled again to meet it.']);
    expect(causes('desk:20000,100mb,8,4,16', 0)).toEqual(['"Remove repeats" cut the work into 20000 tiny tasks. Starting them took longer than the work.']);
    expect(causes('desk:256,100mb,8,2,16', 0)).toEqual(['Every core was busy and nothing spilled. There are too few of them for this much data.']);
  });
});

it('finds no wrong idea that wins, and fewer than 1 in 20 builds that do', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  // The counts in docs/levels/marketplace-05.md.
  expect([builds.length, winners.length, inBudget.length, todayOnly.length]).toEqual([192, 8, 2, 40]);
  expect(inBudget).toEqual([[CORRECT], ['desk:256,100mb,256,4,16']]);
  expect(costOf(level, [CORRECT])).toBe(8);
  expect(costOf(level, ['desk:256,100mb,8,6,32'])).toBe(18);
});

it('answers the prediction question as the level says', () => {
  const result = run(level, build, level.prediction.build, build.shipments[1]);
  expect(result.stopped).toBe(false);
  expect(result.issues.map(({ message }) => message).join()).toMatch(/had only 8 tasks, so 8 of the 16 cores.*spilled/);
  expect(result.steps[2].stage!.broadcast).toBeUndefined();
});

it('waits for the desk, and writes its settings as code', () => {
  expect(run(level, build, ['desk'], build.shipments[0]).steps).toEqual([]);
  expect(toCode(level, build, ['desk'])[0].text).toContain('still needs its settings');
  const code = toCode(level, build, ['desk:256,hint,8,4,16']).map(({ text }) => text);
  expect(code).toContain('spark.conf.set("spark.sql.shuffle.partitions", 256)');
  expect(code).toContain('silver = silver.join(broadcast(customers), "customer_id", "left")');
});

it('shows the blocks at work, in the yard and at the store', () => {
  const states = (desk: string, moment: number) => {
    const { shipments } = build;
    const crystals = crystalsAt(run(level, build, [desk], shipments[1]), moment, 4);
    return new Set(crystals.filter(({ row }) => row.id !== 'customers').map(({ state }) => state));
  };
  const seen = Array.from({ length: 50 }, (_, i) => states('desk:8,100mb,8,4,16', 1 + i / 50));
  expect(seen.some((state) => state.has('spilled') && state.has('working'))).toBe(true);
  expect(states(CORRECT, 1.5).has('spilled')).toBe(false);
  expect(states(CORRECT, 4)).toEqual(new Set(['accepted']));
  // The rows are right, but the market is already open.
  expect(states('desk:8,100mb,8,4,16', 4)).toEqual(new Set(['refused']));
  // A block never jumps along the road.
  const result = run(level, build, [CORRECT], build.shipments[1]);
  const at = (moment: number) => crystalsAt(result, moment, 4).slice(0, 20).map(({ distance }) => distance);
  for (let moment = 0; moment < 4; moment += 0.002) {
    const next = at(moment + 0.002);
    for (const [i, distance] of at(moment).entries()) expect(Math.abs(next[i] - distance)).toBeLessThan(0.15);
  }
});

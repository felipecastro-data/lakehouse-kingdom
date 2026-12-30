import { expect, it } from 'vitest';
import { checkRound } from './checker';
import { MARKETPLACE_06 as level } from './levels';
import { crystalsAt, lastMoment } from './playback';
import { choose, costOf, run, toCode } from './simulation';

const [repair, build] = level.rounds;
const WINNER = ['guard:view', 'score:mv', 'audit:table', 'board:mv', 'log:st'];

/** What goes wrong for one customer on each day, when everyone else gets the right object. */
function problems(plot: number, object: string): string[] {
  const changed = WINNER.with(plot, choose(level, WINNER[plot], 0, object));
  return build.shipments.map((shipment) => {
    const { issues } = run(level, build, changed, shipment);
    expect(issues.every((issue) => issue.plot === plot)).toBe(true);
    return issues.map(({ kind, rowName }) => `${kind} ${rowName}`).join(', ');
  });
}

it('opens with the same object for both customers, which fails the guard only', () => {
  const { issues } = run(level, repair, repair.start, repair.shipments[0]);
  expect(issues.map(({ plot, rowName }) => [plot, rowName])).toEqual([[0, 'Order 5']]);
  expect(issues[0].message).toContain('last refreshed at 10:00');
  const { builds, winners } = checkRound(level, repair);
  expect([builds.length, winners.length]).toEqual([4, 2]);
});

it('gives every customer the answer from the design', () => {
  const answers = WINNER.map((_, plot) => ['view', 'mv', 'st', 'table'].map((object) => problems(plot, object)));
  expect(answers).toEqual([
    [['', ''], ['lost Order 5', 'lost Order 7'], ['lost Order 5', 'error Order 2'], ['lost Order 4, lost Order 5', 'lost Order 4, lost Order 5, lost Order 6, lost Order 7']],
    [['', ''], ['', ''], ['', 'error Order 2'], ['lost tin', 'changed iron, changed coal, lost tin']],
    [['', 'changed Order 2'], ['', 'changed Order 2'], ['', 'error Order 2'], ['', '']],
    [['', ''], ['', ''], ['', 'changed Delivery 71, changed Delivery 73'], ['lost Delivery 73', 'changed Delivery 71, lost Delivery 73, lost Delivery 74']],
    [['', 'lost Scroll A, lost Scroll B, lost Scroll C'], ['', 'lost Scroll A, lost Scroll B, lost Scroll C'], ['', ''], ['lost Scroll C', 'lost Scroll C, lost Scroll D']],
  ]);
});

it('passes the level checker: 4 of 1,024 builds win, and 1 fits the budget', () => {
  const { builds, winners, inBudget, todayOnly } = checkRound(level, build);
  expect([builds.length, winners.length, todayOnly.length]).toEqual([1024, 4, 104]);
  expect(inBudget).toEqual([WINNER]);
  expect(costOf(level, WINNER)).toBe(10);
  // One object for everyone never wins.
  for (const object of ['view', 'mv', 'st', 'table']) expect(winners).not.toContainEqual(WINNER.map((id) => choose(level, id, 0, object)));
});

it('answers the prediction with the old town and no error', () => {
  const { issues } = run(level, build, level.prediction.build, build.shipments[1]);
  expect(issues.map(({ kind, rowName }) => [kind, rowName])).toEqual([['changed', 'Delivery 71'], ['changed', 'Delivery 73']]);
});

it('shows a view as empty until someone asks, and the stored rows from the opening on', () => {
  const recorded = run(level, build, WINNER, build.shipments[0]);
  const at = (moment: number, plot: number) => crystalsAt(recorded, moment, 0).filter(({ row }) => row.id.startsWith(`${plot} `)).map(({ row }) => row.tag);
  expect(at(1, 0)).toEqual([]);
  expect(at(lastMoment(recorded), 0)).toEqual(['1', '2', '3', '4', '5']);
  expect(at(1, 1)).toEqual(['i', 'c']);
  expect(at(3, 1)).toEqual(['i', 'c', 't']);
  // Nobody is drawn twice.
  for (let moment = 0; moment <= lastMoment(recorded); moment += 0.25) {
    const ids = crystalsAt(recorded, moment, 0).map(({ row }) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
});

it('waits with the rows in silver until every counter has its object', () => {
  const recorded = run(level, build, build.start, build.shipments[0]);
  expect(lastMoment(recorded)).toBe(0);
  expect(crystalsAt(recorded, 0, 0)).toHaveLength(3 + 2 + 2 + 2);
  expect(toCode(level, build, build.start)[0].text).toBe('-- "Gate guard" still needs its object');
});

it('writes the SQL of the chosen objects', () => {
  const sql = toCode(level, build, WINNER.with(3, 'board:st')).map(({ text }) => text).join('\n');
  expect(sql).toContain('CREATE VIEW gold.yard\nAS SELECT order_id, ore\nFROM silver.orders;');
  expect(sql).toContain('CREATE OR REFRESH STREAMING TABLE gold.delivery_board\n  SCHEDULE EVERY 1 HOUR\nAS SELECT delivery_id, customer, town\nFROM STREAM silver.deliveries\nJOIN silver.customers USING (customer);');
  expect(sql).toContain("FROM STREAM read_files(\n  '/Volumes/kingdom/landing/scrolls',\n  format => 'json');");
});

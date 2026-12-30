import { describe, expect, it } from 'vitest';
import { MARKETPLACE_01 as level, MARKETPLACE_02 } from './levels';
import { crystalsAt, lastMoment } from './playback';
import { type Build, run } from './simulation';

const round = level.rounds[1];
const GATE = 5;
const play = (build: Build) => run(level, round, build, round.shipments[0]);
const ids = (crystals: ReturnType<typeof crystalsAt>, state: string) =>
  crystals.filter((crystal) => crystal.state === state).map(({ row }) => Number(row.id));

it('ends with every crystal accepted or dropped', () => {
  const correct = play(['try_cast_price', null, 'try_cast_weight', 'drop_empty_price']);
  expect(lastMoment(correct)).toBe(4);
  const end = crystalsAt(correct, 99, GATE);
  expect(ids(end, 'accepted')).toEqual([101, 102, 104, 106, 107, 108, 109]);
  expect(ids(end, 'dropped')).toEqual([103, 105, 110]);
});

it('never jumps: a crystal on the road only moves a little between two close moments', () => {
  const correct = play(['try_cast_price', null, 'try_cast_weight', 'drop_empty_price']);
  for (let moment = 0; moment < 3.98; moment += 0.01) {
    const before = crystalsAt(correct, moment, GATE);
    const after = crystalsAt(correct, moment + 0.01, GATE);
    for (const [i, { distance, state }] of after.entries()) {
      if (state !== 'moving') continue;
      expect(distance).toBeGreaterThanOrEqual(before[i].distance);
      expect(distance - before[i].distance).toBeLessThan(0.06);
    }
  }
});

it('changes a crystal when it passes the station, not before', () => {
  const result = play(['try_cast_price']);
  const price = (moment: number) => crystalsAt(result, moment, GATE)[2].row.values.price;
  expect(price(0.2)).toBe('unknown');
  expect(price(1)).toBe(null);
});

it('stops at the station where the error happened', () => {
  const stopped = play([null, 'cast_price', 'drop_empty_price']);
  expect(lastMoment(stopped)).toBe(1);
  const end = crystalsAt(stopped, 1, GATE);
  expect(ids(end, 'error')).toEqual([103]);
  expect(ids(end, 'moving')).toHaveLength(9);
  expect(end[2].distance).toBe(2);
});

describe('gates', () => {
  const [repair, build] = MARKETPLACE_02.rounds;
  const at = (result: ReturnType<typeof run>, moment: number, gate: number) =>
    new Map(crystalsAt(result, moment, gate).map((crystal) => [crystal.row.id, crystal]));

  it('brings in side roads, makes copies at the gate and ends with every row the run gave', () => {
    const result = run(MARKETPLACE_02, repair, repair.start, repair.shipments[0]);
    expect([...at(result, 0, 2).values()].map(({ road }) => road)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1]);
    expect(at(result, 0.3, 2).has('1*2')).toBe(false);
    const end = at(result, 1, 2);
    expect([...end.values()].filter(({ state }) => state === 'moving').map(({ row }) => row.id).sort()).toEqual(result.output.map(({ id }) => id).sort());
    expect(end.get('4')!.state).toBe('dropped');
    expect(end.has('Mara@1')).toBe(false);
  });

  it('never jumps on the way from a side road through both gates', () => {
    const result = run(MARKETPLACE_02, build, ['union:name', 'distinct', 'join:left,customers,both', null], build.shipments[1]);
    /** Distance to the store, on whichever road. */
    const position = (road: number, distance: number) => (road === 0 ? distance : [0, 2][road - 1] + distance);
    for (let moment = 0; moment < 3.98; moment += 0.01) {
      const before = at(result, moment, 5);
      for (const [id, { state, road, distance, lane }] of at(result, moment + 0.01, 5)) {
        const old = before.get(id);
        if (state !== 'moving' || !old) continue;
        expect(position(road, distance) - position(old.road, old.distance)).toBeGreaterThan(-1e-9);
        expect(position(road, distance) - position(old.road, old.distance)).toBeLessThan(0.06);
        expect(Math.abs(lane - old.lane)).toBeLessThan(0.1);
      }
    }
  });
});

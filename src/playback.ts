// Where every crystal is at one moment of a recorded run. The screen only draws the answer,
// so pausing, stepping and jumping are just a different moment.
import type { Counter } from './gold';
import type { Row, Run, Step } from './simulation';
import type { Stage } from './tuning';

/** How a crystal looks. Damage changes its shape as well as its color. */
export type Look = 'whole' | 'broken' | 'lost' | 'wrong';

export interface Crystal {
  row: Row;
  /** `working` and `spilled` blocks are in a station of a tuning round: in memory, or out in the yard. */
  state: 'moving' | 'dropped' | 'error' | 'accepted' | 'refused' | 'working' | 'spilled';
  /** 0 is the main road, and the others are the side roads of the later inputs, which are one stop long. */
  road: number;
  /** Distance along the road, in stops: 0 is the mine, 1 the first plot, and so on up to the store. */
  distance: number;
  /** Which side of the road it keeps to, from -1 to 1. */
  lane: number;
  /** Their place in the pile beside the road. */
  pile: number;
  /** 1 when left out. */
  size?: number;
  /** Set in a round with counters: the crystal lies at this input, and not on a road. */
  source?: number;
  /** Set in a round with counters, where a row can be right for one customer and wrong for another. */
  look?: Look;
}

/** A place in the line of crystals on the road. */
interface Place {
  row: Row;
  /** The input whose side road it waits on, or 0 on the main road. */
  road: number;
  /** The stop it waits after. */
  stop: number;
  index: number;
  count: number;
}

/** Moments of a run: 0 is before it starts, and each step ends on a whole number. The store is the last step. */
export function lastMoment(run: Run): number {
  return run.steps.length + (run.stopped || run.start ? 0 : 1);
}

export function crystalsAt(run: Run, moment: number, gateStop: number): Crystal[] {
  const time = Math.min(Math.max(moment, 0), lastMoment(run));
  if (run.start) return countersAt(run, time);
  if (run.steps[0]?.stage) return blocksAt(run, time, gateStop);
  const done = Math.floor(time);
  const progress = smooth(time - done);
  const piles = new Map<number, number>();
  const nextInPile = (stop: number) => {
    const place = piles.get(stop) ?? 0;
    piles.set(stop, place + 1);
    return place;
  };

  // Crystals still in the run, by id. A crystal that dropped out keeps its spot in the drawing order.
  const places = new Map<string, Place>();
  const out = new Map<string, Crystal>();
  const order: string[] = [];
  const enter = (id: string, place: Place) => {
    places.set(id, place);
    if (!order.includes(id)) order.push(id);
  };
  for (const [road, { rows }] of run.inputs.entries()) {
    for (const [index, row] of rows.entries()) enter(row.id, { row, road, stop: 0, index, count: rows.length });
  }

  for (const [index, step] of run.steps.entries()) {
    if (index > done) break;
    const stop = step.plot + 1;
    // At a gate the line forms again, because rows are added or merged. Everywhere else each crystal keeps its place.
    const isGate = step.outcomes.some(({ side, status }) => side !== undefined || status === 'copied' || status === 'merged');
    // The rows of a group leave as one.
    const leaving = [...new Set(step.outcomes.filter(({ status }) => status !== 'dropped' && status !== 'used').map(({ after }) => after.id))];
    const arrivals: [string, Place][] = [];

    for (const outcome of step.outcomes) {
      const { before, after, status } = outcome;
      const from = places.get(before.id)!;
      const target = isGate ? Math.max(0, leaving.indexOf(after.id)) : from.index;
      const to: Place = { row: after, road: 0, stop, index: target, count: isGate ? leaving.length : from.count };
      const goal = distanceOf(to);
      const start = from.road ? stop - 1 + distanceOf(from) : distanceOf(from);
      const distance = index < done ? goal : start + (goal - start) * progress;
      const reached = distance >= stop;

      if (status === 'error' || status === 'stopped') {
        // The failing crystal goes into the station and breaks there. The others never leave the road.
        const failing = status === 'error';
        const at = failing ? Math.min(distance, stop) : start;
        out.set(before.id, { row: before, road: 0, distance: at, lane: laneOf(from), pile: 0, state: failing && reached ? 'error' : 'moving' });
      } else if (status === 'dropped' && reached) {
        out.set(before.id, { row: before, road: 0, distance: stop, lane: 0, pile: nextInPile(stop), state: isShelf(step) ? 'accepted' : 'dropped' });
      } else if (index < done) {
        if (status !== 'used') arrivals.push([after.id, to]);
      } else if (reached ? status !== 'used' : status !== 'copied') {
        const lane = laneOf(from) + (laneOf(to) - laneOf(from)) * progress;
        const onSide = from.road > 0 && !reached;
        const row = reached ? after : before;
        // The first of a group to arrive becomes the group, and the others disappear into it.
        if (status === 'merged' && out.has(row.id)) continue;
        out.set(row.id, {
          row,
          road: onSide ? from.road : 0,
          distance: onSide ? distance - (stop - 1) : distance,
          lane,
          pile: 0,
          state: 'moving',
        });
        if (!order.includes(row.id)) order.push(row.id);
      }
    }
    for (const { before } of step.outcomes) places.delete(before.id);
    for (const [id, place] of arrivals) enter(id, place);
    if (index === done || step.outcomes.some(({ status }) => status === 'error')) break;
  }

  // Everything that is not in a step right now waits on its road, or is on its way to the store.
  const toStore = done >= run.steps.length && !run.stopped;
  for (const id of order) {
    const place = places.get(id);
    if (!place) continue;
    const { row, road } = place;
    const from = distanceOf(place);
    if (!toStore || road) {
      out.set(id, { row, road, distance: from, lane: laneOf(place), pile: 0, state: 'moving' });
      continue;
    }
    const accepted = isAccepted(run, id);
    const to = accepted ? gateStop : distanceOf({ ...place, stop: gateStop - 1 });
    const arrived = done > run.steps.length;
    out.set(id, {
      row,
      road: 0,
      distance: arrived ? to : from + (to - from) * progress,
      lane: laneOf(place),
      pile: arrived && accepted ? nextInPile(gateStop) : 0,
      state: !arrived ? 'moving' : accepted ? 'accepted' : 'refused',
    });
  }
  return order.flatMap((id) => out.get(id) ?? []);
}

/** A round with counters: the rows in silver, those that each counter holds, and those on their way between them. */
function countersAt(run: Run, time: number): Crystal[] {
  const done = Math.floor(time);
  const part = time - done;
  const before = done ? run.steps[done - 1].scene! : run.start!;
  const now = part ? run.steps[done].scene! : before;
  // As large as five in a row can be without reaching the next counter.
  const size = 1.2;
  const crystals = now.sources.flatMap((rows, source) => rows.map((row, pile): Crystal => ({ row, state: 'accepted', road: 0, distance: 0, lane: 0, pile, size, source, look: 'whole' })));

  for (const [road, counter] of now.counters.entries()) {
    const old = before.counters[road];
    const goals = held(counter, road);
    const there = new Map(held(old, road).map((item) => [item.row.id, item]));
    // Mistakes only show once the answer is given.
    const arriving = goals.filter(({ row, look }) => !there.has(row.id) && look !== 'lost');
    for (const [pile, goal] of goals.entries()) {
      const at = { road, lane: 0, pile, size };
      const stays = there.get(goal.row.id);
      if (stays) {
        crystals.push({ ...at, ...stays, distance: 2 });
      } else if (goal.look !== 'lost') {
        const wait = arriving.indexOf(goal) / arriving.length / 3;
        const progress = Math.min(1, Math.max(0, part * 1.4 - wait));
        const { row } = goal;
        crystals.push({ ...at, row, distance: 2 * smooth(progress), look: 'whole', state: progress < 1 ? 'moving' : goal.state });
      }
    }
  }
  return crystals;
}

/** What lies on a counter, with the rows that should have been there and the one that broke its refresh. */
function held({ rows, wrong, missing, failedOn }: Counter, road: number): Pick<Required<Crystal>, 'row' | 'state' | 'look'>[] {
  return [
    ...rows.map((row) => ({ row, state: 'accepted' as const, look: wrong.has(row.id) ? ('wrong' as const) : ('whole' as const) })),
    ...missing.map((row) => ({ row, state: 'accepted' as const, look: 'lost' as const })),
    ...(failedOn ? [{ row: { ...failedOn, id: `${road} failed` }, state: 'error' as const, look: 'whole' as const }] : []),
  ];
}

/** How often a block that does not fit goes out to the yard and back. */
const SPILL_TRIPS = 3;

/** A tuning round: the blocks wait before a station until a wave of tasks has room for them. */
function blocksAt(run: Run, time: number, storeStop: number): Crystal[] {
  const [{ rows }, side] = run.inputs;
  const done = Math.floor(time);
  const part = time - done;
  const step = run.steps.at(done);
  const isLate = run.issues.length > 0;

  // Five deep and as wide as needed, so a big shipment fits on one stretch of road.
  const wide = Math.ceil(rows.length / 5);

  const blocks = rows.map((row, i): Crystal => {
    const wait = (stop: number) => ({ distance: stop + 0.78 - 0.13 * Math.floor(i / wide), lane: ((i % wide) - (wide - 1) / 2) * (4 / wide) * 0.9 });
    const at = (from: { distance: number; lane: number }, to: { distance: number; lane: number }, progress: number, state: Crystal['state'] = 'moving'): Crystal => ({
      row,
      state,
      road: 0,
      distance: from.distance + (to.distance - from.distance) * smooth(progress),
      lane: from.lane + (to.lane - from.lane) * smooth(progress),
      pile: i,
      size: 0.7,
    });

    if (!step) {
      const last = wait(run.steps.length);
      if (isLate || run.stopped) return at(last, last, 0, done > run.steps.length ? 'refused' : 'moving');
      return at(last, { distance: storeStop, lane: 0 }, done > run.steps.length ? 1 : part, done > run.steps.length ? 'accepted' : 'moving');
    }
    const stop = step.plot + 1;
    if (step.outcomes[i].status === 'stopped') return at(wait(stop - 1), wait(stop - 1), 0);
    const [start, end] = workOf(step.stage!, i, rows.length);
    const travel = Math.min(0.12, (end - start) / 3);
    const inside = { distance: stop, lane: 0 };
    if (part < start + travel) return at(wait(stop - 1), inside, Math.max(0, part - start) / travel);
    if (part > end - travel) return at(inside, wait(stop), Math.min(1, (part - end + travel) / travel));
    const worked = (part - start - travel) / (end - start - 2 * travel);
    const isOut = step.stage!.spills && (worked * SPILL_TRIPS + (i / rows.length) * 0.4) % 1 > 0.5;
    return { ...at(inside, inside, 0, isOut ? 'spilled' : 'working'), pile: end - start > 1.5 / rows.length ? i : i % 5 };
  });

  if (side) {
    const { status } = run.steps.at(-1)!.outcomes.at(-1)!;
    const joins = done >= run.steps.length ? 1 : done === run.steps.length - 1 ? Math.min(1, part / 0.3) : 0;
    const crystal: Crystal = { row: side.rows[0], state: 'moving', road: 1, distance: 0.55 + 0.45 * smooth(joins), lane: 0, pile: 0 };
    // It becomes a part of the orders, unless it is too big to send.
    if (joins < 1) blocks.push(crystal);
    else if (status === 'error') blocks.push({ ...crystal, road: 0, distance: run.steps.length, state: 'error' });
  }
  return blocks;
}

/** When the first task on a block starts and the last one ends, as parts of the stage. */
function workOf({ tasks, cores, waves, broadcast }: Stage, block: number, blocks: number): [number, number] {
  if (broadcast) return [block / blocks, (block + 1) / blocks];
  const first = Math.floor((block * tasks) / blocks);
  const last = Math.max(first, Math.ceil(((block + 1) * tasks) / blocks) - 1);
  return [Math.floor(first / cores) / waves, (Math.floor(last / cores) + 1) / waves];
}

/** A wrong column type makes the store refuse the whole shipment. Other problems only affect their own row, and a wrong count none. */
function isAccepted(run: Run, id: string): boolean {
  return !run.issues.some(({ kind, row }) => kind === 'type' || (row === id && kind !== 'count'));
}

/** Quarantined rows are kept, on top of the inspector's storehouse. */
function isShelf({ station: { op } }: Step): boolean {
  return op.type === 'expect' && op.action === 'quarantine';
}

/** Crystals wait in line on the road after a stop, the first one furthest ahead. */
function distanceOf({ stop, index, count }: Place): number {
  return stop + 0.75 - (0.52 * index) / Math.max(1, count - 1);
}

/** Two lanes, so ten crystals fit on one stretch of road. */
function laneOf({ index }: Place): number {
  return index % 2 ? 1 : -1;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

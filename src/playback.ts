// Where every crystal is at one moment of a recorded run. The screen only draws the answer,
// so pausing, stepping and jumping are just a different moment.
import type { Row, Run } from './simulation';

export interface Crystal {
  row: Row;
  state: 'moving' | 'dropped' | 'error' | 'accepted' | 'refused';
  /** 0 is the main road, and the others are the side roads of the later inputs, which are one stop long. */
  road: number;
  /** Distance along the road, in stops: 0 is the mine, 1 the first plot, and so on up to the store. */
  distance: number;
  /** Which side of the road it keeps to, from -1 to 1. */
  lane: number;
  /** Their place in the pile beside the road. */
  pile: number;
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
  return run.steps.length + (run.stopped ? 0 : 1);
}

export function crystalsAt(run: Run, moment: number, gateStop: number): Crystal[] {
  const time = Math.min(Math.max(moment, 0), lastMoment(run));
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
        out.set(before.id, { row: before, road: 0, distance: stop, lane: 0, pile: nextInPile(stop), state: 'dropped' });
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

/** A wrong column type makes the store refuse the whole shipment. Other problems only affect their own row. */
function isAccepted(run: Run, id: string): boolean {
  return !run.issues.some(({ kind, row }) => kind === 'type' || row === id);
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

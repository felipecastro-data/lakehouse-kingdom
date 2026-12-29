// Where every crystal is at one moment of a recorded run. The screen only draws the answer,
// so pausing, stepping and jumping are just a different moment.
import type { Row, Run } from './simulation';

export interface Crystal {
  row: Row;
  state: 'moving' | 'dropped' | 'error' | 'accepted' | 'refused';
  /** Distance along the road, in stops: 0 is the mine, 1 the first plot, and so on up to the silver gate. */
  distance: number;
  /** Their place in the line on the road, or in the pile beside it. */
  pile: number;
}

/** Moments of a run: 0 is before it starts, and each step ends on a whole number. The silver gate is the last step. */
export function lastMoment(run: Run): number {
  return run.steps.length + (run.stopped ? 0 : 1);
}

export function crystalsAt(run: Run, moment: number, gateStop: number): Crystal[] {
  const time = Math.min(Math.max(moment, 0), lastMoment(run));
  const done = Math.floor(time);
  const progress = time - done;
  const stops = [0, ...run.steps.map(({ plot }) => plot + 1), gateStop];
  const piles = new Map<number, number>();
  const nextInPile = (stop: number) => {
    const place = piles.get(stop) ?? 0;
    piles.set(stop, place + 1);
    return place;
  };

  return run.source.map((source, i) => {
    let row = source;
    for (const [index, step] of run.steps.entries()) {
      if (index > done) break;
      const outcome = step.outcomes.find(({ before }) => before.id === source.id)!;
      const stop = stops[index + 1];
      const from = queue(stops[index], i, run.source.length);
      const to = queue(stop, i, run.source.length);
      const distance = index < done ? to : from + (to - from) * smooth(progress);
      const reached = distance >= stop;

      if (outcome.status === 'error' || outcome.status === 'stopped') {
        // The failing crystal goes into the station and breaks there. The others never leave the road.
        const failing = outcome.status === 'error';
        const at = failing ? Math.min(distance, stop) : from;
        return { row, distance: at, pile: i, state: failing && reached ? 'error' : 'moving' };
      }
      if (outcome.status === 'dropped' && reached) return { row, distance: stop, pile: nextInPile(stop), state: 'dropped' };
      if (reached) row = outcome.after;
      if (index === done) return { row, distance, pile: i, state: 'moving' };
    }

    const from = queue(stops[run.steps.length], i, run.source.length);
    const accepted = isAccepted(run, row.id);
    const to = accepted ? gateStop : queue(gateStop - 1, i, run.source.length);
    if (done <= run.steps.length) return { row, distance: from + (to - from) * smooth(progress), pile: i, state: 'moving' };
    return { row, distance: to, pile: accepted ? nextInPile(gateStop) : i, state: accepted ? 'accepted' : 'refused' };
  });
}

/** A wrong column type makes silver refuse the whole shipment. Other problems only affect their own row. */
function isAccepted(run: Run, id: number): boolean {
  return !run.issues.some(({ kind, row }) => kind === 'type' || row === id);
}

/** Crystals wait in line on the road after a stop, the first one furthest ahead. */
function queue(stop: number, place: number, count: number): number {
  return stop + 0.75 - (0.52 * place) / Math.max(1, count - 1);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

// The case engine: places on a board, clues to read, settings to choose, and a day of events that shows what those settings do.
// A level is only data. Every event lists its possible outcomes, and the first one that fits the settings happens.
import type { Tile } from './iso';
import type { Look } from './playback';
import type { Goods } from './simulation';

/** The nine spots of a board. The outer ones are three tiles from the middle, and W is on the left of the screen. */
export const SPOTS = {
  N: { col: 1.5, row: 1.5 },
  NE: { col: 4.5, row: 1.5 },
  E: { col: 7.5, row: 1.5 },
  SE: { col: 7.5, row: 4.5 },
  S: { col: 7.5, row: 7.5 },
  SW: { col: 4.5, row: 7.5 },
  W: { col: 1.5, row: 7.5 },
  NW: { col: 1.5, row: 4.5 },
  C: { col: 4.5, row: 4.5 },
} satisfies Record<string, Tile>;

/** Something to read at a place: text, a table, or a log or config file. */
export interface Clue {
  title: string;
  text?: string;
  /** The first row is the header. */
  table?: string[][];
  code?: string;
}

export interface Place {
  id: string;
  name: string;
  art: string;
  at: keyof typeof SPOTS;
  clue?: Clue;
}

export interface Control {
  id: string;
  name: string;
  /** `code` fills in "{id}" in the level's code. */
  options: { id: string; name: string; cost?: number; code?: string }[];
}

/** The options of a control that fit, as "a|b", or "!a|b" for all the others. */
export type When = Record<string, string>;

export interface Outcome {
  /** Left out for the outcome that happens when no other one fits. */
  when?: When;
  /** What happened, for the log of the day. */
  text: string;
  /** Why this is wrong. An outcome without it is right. */
  problem?: string;
  /** The wagons of this outcome, when they differ from the event's. */
  rows?: string;
  /** The rest of the day does not happen. */
  stop?: boolean;
}

export interface CaseEvent {
  time: string;
  name: string;
  /** The places that the wagons pass, from the first to the last. One place alone is where something happens. */
  route: string[];
  /**
   * The wagons, by what is written on them, such as "101 102! 103? 104x".
   * A "!" is broken, a "?" is wrong, and an "x" gets lost at the last place but one.
   */
  rows?: string;
  /** What these wagons are: a key of the level's `wagons`. */
  wagon?: string;
  outcomes: Outcome[];
}

export interface CaseLevel {
  engine: 'case';
  id: string;
  region: string;
  building: string;
  title: string;
  briefing: { story: string; learn: string; tips: string[] };
  intro: string;
  goals: string[];
  budget: number;
  places: Place[];
  /** Every kind of wagon in the level, for the legend: what it carries, what it stands for and what its sign says. */
  wagons: Record<string, { goods: Goods; name: string; sign: string }>;
  controls: Control[];
  /** The settings that the level opens with, if any. */
  start?: Choices;
  days: { name: string; events: CaseEvent[] }[];
  hints: string[];
  codeTitle: string;
  code: string;
  /** The third star: what would this one change do on the last day? */
  prediction: { question: string; options: string[]; answer: number; explanation: string; choices: Choices };
  recap: { text: string[]; code: string; docs: { name: string; url: string }[] };
}

/** The chosen option of every control, by id. */
export type Choices = Record<string, string>;

/** One wagon of an event. The object stays the same during a run, because the board compares it. */
export interface CaseWagon {
  row: { id: string; name: string; tag: string; goods: Goods; values: Record<string, never> };
  look: Look;
  /** How far along the route it gets, in places. */
  end: number;
}

export interface CaseStep {
  event: CaseEvent;
  outcome: Outcome;
  wagons: CaseWagon[];
}

const MARKS: Record<string, Look> = { '!': 'broken', '?': 'wrong', x: 'lost' };

function fits(when: When, choices: Choices): boolean {
  return Object.entries(when).every(([control, options]) => {
    const isNot = options.startsWith('!');
    return options.slice(isNot ? 1 : 0).split('|').includes(choices[control]) !== isNot;
  });
}

export function isComplete({ controls }: CaseLevel, choices: Choices): boolean {
  return controls.every(({ id }) => choices[id]);
}

/** Everything that happens on one day with these settings. */
export function runDay(level: CaseLevel, choices: Choices, day: number): CaseStep[] {
  const steps: CaseStep[] = [];
  if (!isComplete(level, choices)) return steps;
  for (const [index, event] of level.days[day].events.entries()) {
    const outcome = event.outcomes.find(({ when }) => !when || fits(when, choices));
    if (!outcome) throw new Error(`${level.id}: "${event.name}" has no outcome for ${JSON.stringify(choices)}`);
    const words = (outcome.rows ?? event.rows ?? '').split(' ').filter(Boolean);
    const last = event.route.length - 1;
    steps.push({
      event,
      outcome,
      wagons: words.map((word, i) => {
        const look = MARKS[word.at(-1)!];
        const tag = look ? word.slice(0, -1) : word;
        return { row: { id: `${day}-${index}-${i}`, name: tag, tag, goods: level.wagons[event.wagon!].goods, values: {} }, look: look ?? 'whole', end: look === 'lost' ? Math.max(0, last - 1) : last };
      }),
    });
    if (outcome.stop) break;
  }
  return steps;
}

export function costOfChoices({ controls }: CaseLevel, choices: Choices): number {
  return controls.reduce((sum, { id, options }) => sum + (options.find((option) => option.id === choices[id])?.cost ?? 0), 0);
}

/** The level's code with the chosen settings. A setting that is not chosen yet shows its name, and lines that end up empty go away. */
export function codeOf({ code, controls }: CaseLevel, choices: Choices): string {
  return code
    .split('\n')
    .flatMap((line) => {
      const filled = controls.reduce((text, { id, name, options }) => {
        const option = options.find((candidate) => candidate.id === choices[id]);
        return text.replaceAll(`{${id}}`, option ? (option.code ?? option.name) : `<${name}?>`);
      }, line);
      return line.trim() && !filled.trim() ? [] : [filled];
    })
    .join('\n');
}

/** The tiles of a route. A road between two places that are not in line turns once. */
export function routeTiles({ places }: CaseLevel, route: string[]): { tiles: Tile[]; stops: number[] } {
  const spots = route.map((id) => {
    const place = places.find((candidate) => candidate.id === id);
    if (!place) throw new Error(`There is no place "${id}"`);
    return SPOTS[place.at] as Tile;
  });
  const tiles = [spots[0]];
  /** Which tile each place of the route is. */
  const stops = [0];
  for (const spot of spots.slice(1)) {
    const last = tiles.at(-1)!;
    if (last.col !== spot.col && last.row !== spot.row) tiles.push({ col: spot.col, row: last.row });
    tiles.push(spot);
    stops.push(tiles.length - 1);
  }
  return { tiles, stops };
}

export interface CaseCheck {
  builds: Choices[];
  /** Right on every day. */
  winners: Choices[];
  inBudget: Choices[];
  /** Right on the first day, and wrong on a later one. */
  todayOnly: Choices[];
}

export function isRight(steps: CaseStep[]): boolean {
  return steps.length > 0 && steps.every(({ outcome }) => !outcome.problem);
}

/** Tries every choice of settings. */
export function checkCase(level: CaseLevel): CaseCheck {
  const builds = level.controls.reduce<Choices[]>((all, { id, options }) => all.flatMap((choices) => options.map((option) => ({ ...choices, [id]: option.id }))), [{}]);
  const todayRight = builds.filter((choices) => isRight(runDay(level, choices, 0)));
  const winners = todayRight.filter((choices) => level.days.every((_, day) => isRight(runDay(level, choices, day))));
  return {
    builds,
    winners,
    inBudget: winners.filter((choices) => costOfChoices(level, choices) <= level.budget),
    todayOnly: todayRight.filter((choices) => !winners.includes(choices)),
  };
}

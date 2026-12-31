import { describe, expect, it } from 'vitest';
import life from './assets/life.json';
import sprites from './assets/sprites.json';
import { type CaseLevel, checkCase, codeOf, costOfChoices, isRight, routeTiles, runDay } from './case';
import { REGIONS, isCase } from './levels';

const cases = REGIONS.flatMap(({ levels }) => levels).filter(isCase);

describe.each(cases.map((level): [string, CaseLevel] => [level.id, level]))('%s', (_, level) => {
  const check = checkCase(level);

  it('can be won within the budget, but not by guessing', () => {
    expect(check.inBudget.length).toBeGreaterThan(0);
    expect(check.winners.length / check.builds.length).toBeLessThan(1 / 20);
  });

  it('has settings that pass the first day and fail a later one', () => {
    expect(check.todayOnly.length).toBeGreaterThan(0);
  });

  it('needs every setting: a wrong one of each breaks the winning choice, or its budget', () => {
    for (const { id, options } of level.controls) {
      const breaks = options.some((option) => !check.inBudget.some((winner) => winner[id] === option.id));
      expect(breaks, id).toBe(true);
    }
  });

  it('says in the legend what every wagon carries, and shows no kind that never comes', () => {
    const used = level.days.flatMap(({ events }) => events).filter(({ rows, outcomes }) => rows ?? outcomes.some((outcome) => outcome.rows)).map(({ name, wagon }) => {
      expect(level.wagons, name).toHaveProperty(wagon ?? 'no wagon');
      return wagon;
    });
    expect(new Set(used)).toEqual(new Set(Object.keys(level.wagons)));
    for (const { goods } of Object.values(level.wagons)) expect(life.frames).toHaveProperty(goods);
  });

  it('reaches every outcome, and explains every problem', () => {
    for (const [day, { events }] of level.days.entries()) {
      const seen = new Set(check.builds.flatMap((choices) => runDay(level, choices, day).map(({ outcome }) => outcome)));
      for (const { name, outcomes } of events) {
        for (const outcome of outcomes) expect(seen.has(outcome), `${name}: ${outcome.text}`).toBe(true);
        expect(outcomes.some(({ problem }) => !problem), `${name} can go well`).toBe(true);
      }
    }
  });

  it('asks a prediction that is one change away from a winner', () => {
    const { choices, options, answer } = level.prediction;
    expect(options[answer]).toBeTruthy();
    const distance = (winner: Record<string, string>) => level.controls.filter(({ id }) => winner[id] !== choices[id]).length;
    expect(Math.min(...check.inBudget.map(distance))).toBe(1);
    // The board runs the change on the last day, so that is where it has to show.
    expect(isRight(runDay(level, choices, level.days.length - 1))).toBe(false);
  });

  it('only names things that exist', () => {
    const ids = level.controls.map(({ id }) => id);
    expect(new Set(level.places.map(({ at }) => at)).size).toBe(level.places.length);
    for (const { art } of level.places) expect(sprites.frames).toHaveProperty(art);
    expect(sprites.frames).toHaveProperty(level.building);
    for (const { events } of level.days) {
      for (const { route, outcomes } of events) {
        routeTiles(level, route);
        for (const when of outcomes.flatMap(({ when }) => (when ? [when] : []))) {
          for (const [control, options] of Object.entries(when)) {
            expect(ids).toContain(control);
            for (const option of options.replace('!', '').split('|')) expect(level.controls.find(({ id }) => id === control)!.options.map(({ id }) => id), control).toContain(option);
          }
        }
      }
    }
    for (const [, control] of level.code.matchAll(/\{([a-z]+)\}/g)) expect(ids).toContain(control);
    expect(codeOf(level, check.winners[0])).not.toMatch(/\?>/);
    expect(costOfChoices(level, check.inBudget[0])).toBeLessThanOrEqual(level.budget);
  });
});

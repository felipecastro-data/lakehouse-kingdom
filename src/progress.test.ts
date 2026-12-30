import { expect, it } from 'vitest';
import { readProgress, writeProgress } from './progress';

const none = { correct: false, budget: false, predicted: false };
const ids = ['one', 'two'];

it('reads back what it wrote, and gives new levels no stars', () => {
  const one = { correct: true, budget: false, predicted: true };
  expect(readProgress(writeProgress({ muted: true, music: false, stars: { one } }), ids)).toEqual({ muted: true, music: false, stars: { one, two: none } });
});

it('refuses files that are not a save', () => {
  for (const text of ['', 'not json', 'null', '[]', '{"stars":{}}', '{"game":"lakehouse-kingdom","version":99,"stars":{}}']) {
    expect(readProgress(text, ids)).toBeUndefined();
  }
});

it('lets only known values through', () => {
  const text = '{"game":"lakehouse-kingdom","version":1,"muted":"yes","stars":{"one":{"correct":"<b>","budget":true},"two":null,"other":{"correct":true}}}';
  expect(readProgress(text, ids)).toEqual({ muted: false, music: true, stars: { one: { ...none, budget: true }, two: none } });
});

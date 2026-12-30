import { expect, it } from 'vitest';
import { TUNES, readBar } from './music';

it('has only full bars, with a melody that a lute and a flute can play', () => {
  for (const { bar, parts, form } of TUNES) {
    for (const letter of form) expect(parts).toHaveProperty(letter.toUpperCase());
    for (const [, melody] of Object.values(parts).flat()) {
      const notes = readBar(melody);
      expect(notes.reduce((sum, { length }) => sum + length, 0), melody).toBe(bar);
      for (const { frequency } of notes) if (frequency !== undefined) expect(frequency > 250 && frequency < 800, melody).toBe(true);
    }
  }
});

it('reads notes and silence', () => {
  expect(readBar('A4:2 -:1 C5:3').map(({ frequency, length }) => [frequency && Math.round(frequency), length])).toEqual([[440, 2], [undefined, 1], [523, 3]]);
});

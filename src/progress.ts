// What the player keeps between visits: stars and the sound settings. The same text goes to the browser's storage and to a file.
export const STARS = [
  { key: 'correct', name: 'Correct today and tomorrow' },
  { key: 'budget', name: 'Within the credit budget' },
  { key: 'predicted', name: 'Right prediction, without hints' },
] as const;

export type Stars = Record<(typeof STARS)[number]['key'], boolean>;

export interface Progress {
  muted: boolean;
  music: boolean;
  /** By level id. */
  stars: Record<string, Stars>;
}

/** Raise it when the format changes, and convert older saves in `readProgress`. */
const VERSION = 1;
const STORAGE_KEY = 'lakehouse-kingdom';

export function writeProgress(progress: Progress): string {
  return JSON.stringify({ game: STORAGE_KEY, version: VERSION, ...progress }, null, 2);
}

/** Reads a save for these levels. A file can hold anything, so only known values get through. Undefined when it is not a save. */
export function readProgress(text: string, levelIds: string[]): Progress | undefined {
  let save;
  try {
    save = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (save?.game !== STORAGE_KEY || save.version !== VERSION) return undefined;
  const starsOf = (id: string) => Object.fromEntries(STARS.map(({ key }) => [key, save.stars?.[id]?.[key] === true])) as Stars;
  return { muted: save.muted === true, music: save.music !== false, stars: Object.fromEntries(levelIds.map((id) => [id, starsOf(id)])) };
}

/** False when the browser refuses to store anything, as some do in private windows. */
export function saveToBrowser(progress: Progress): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, writeProgress(progress));
    return true;
  } catch {
    return false;
  }
}

export function loadFromBrowser(levelIds: string[]): Progress | undefined {
  try {
    return readProgress(localStorage.getItem(STORAGE_KEY) ?? '', levelIds);
  } catch {
    return undefined;
  }
}

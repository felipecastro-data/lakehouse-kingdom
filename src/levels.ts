import type { Level } from './simulation';
import marketplace01 from './levels/marketplace-01.json';
import marketplace02 from './levels/marketplace-02.json';

// TypeScript reads the JSON's words as plain text, not as station types. The level checker test covers the content.
export const MARKETPLACE_01 = marketplace01 as unknown as Level;
export const MARKETPLACE_02 = marketplace02 as unknown as Level;
export const LEVELS = [MARKETPLACE_01, MARKETPLACE_02];

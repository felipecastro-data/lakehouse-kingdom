import type { Level } from './simulation';
import marketplace01 from './levels/marketplace-01.json';

// TypeScript reads the JSON's words as plain text, not as station types. The level checker test covers the content.
export const MARKETPLACE_01 = marketplace01 as unknown as Level;

import type { Level } from './simulation';
import marketplace01 from './levels/marketplace-01.json';
import marketplace02 from './levels/marketplace-02.json';
import marketplace03 from './levels/marketplace-03.json';
import marketplace04 from './levels/marketplace-04.json';
import marketplace05 from './levels/marketplace-05.json';
import marketplace06 from './levels/marketplace-06.json';
import marketplace07 from './levels/marketplace-07.json';
import marketplaceBoss from './levels/marketplace-boss.json';

// TypeScript reads the JSON's words as plain text, not as station types. The level checker test covers the content.
export const MARKETPLACE_01 = marketplace01 as unknown as Level;
export const MARKETPLACE_02 = marketplace02 as unknown as Level;
export const MARKETPLACE_03 = marketplace03 as unknown as Level;
export const MARKETPLACE_04 = marketplace04 as unknown as Level;
export const MARKETPLACE_05 = marketplace05 as unknown as Level;
export const MARKETPLACE_06 = marketplace06 as unknown as Level;
export const MARKETPLACE_07 = marketplace07 as unknown as Level;
export const MARKETPLACE_BOSS = marketplaceBoss as unknown as Level;
/** In the order of the path. The boss comes last, in the castle. */
export const LEVELS = [MARKETPLACE_01, MARKETPLACE_02, MARKETPLACE_03, MARKETPLACE_04, MARKETPLACE_05, MARKETPLACE_06, MARKETPLACE_07, MARKETPLACE_BOSS];

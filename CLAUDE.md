# Lakehouse Kingdom (working title)

2D isometric medieval browser game that teaches the Databricks Certified Data Engineer Associate exam topics.
Full spec: [GAME_BRIEF.md](GAME_BRIEF.md). Read the relevant section before starting a phase or a level.

**Current phase: 2. Phase 1 is approved. Level 1's art, sound and animation are published. Levels 2 to 4 are published, with stars, prediction, hints, recap, a start menu, instructions (`briefing` in each level file) and saved progress. The Marketplace path (`src/path.ts`), moved forward from Phase 4, is published. Levels 5 (tuning), 6 (gold objects) and 7 (data quality rules), Phase 3, are published. The boss is being designed and waits for the owner's approval before it is built. The island map, town and locked regions stay in Phase 4. Phase 2 ends in a decision point (brief, section 10).** Update this line when a phase is approved or finished.

## How to work

- One phase at a time (brief, section 10). Stop after each phase, show the result, and wait for approval.
- The owner is a senior data engineer, new to web and game development. Explain web and game choices briefly in plain language; don't explain data engineering basics.
- Ask before adding any paid service, upgrading a plan, or deploying. A deployed URL is public.

## Level design

- If the player can win without understanding the concept, redesign or drop the level.
- Before building a level, state its learning goal and how a player could win without understanding it. Fix that first.
- One crystal is one row of data. Level 5 is the approved exception: there it is a block of 8 GB. Failure must show which rows were lost, duplicated or broken, and at which station.
- After a correct run, the same pipeline must also survive a second batch of data ("tomorrow's shipment").
- Every level must pass the level checker: a test that tries every possible build and lists the ones that win.
- Verify Databricks behaviour in the official docs, not from memory. If the exam guide and the docs disagree, say so.
- Write all questions from scratch. Never use real exam questions or dumps.

## Architecture

- TypeScript, Vite and Phaser. Static site: no backend, accounts or database.
- Simulation logic never imports Phaser, and the same input always gives the same result. It returns every step of the run, and the screen only plays them back.
- Levels are JSON data. Adding a level should not need new engine code.
- Menus, dialogs, code and recaps are HTML and CSS over the canvas, not drawn by Phaser.
- Desktop browsers only, with mouse and keyboard. No phone layout, touch controls or app stores. Game text is in English.

## Assets and naming

- New levels start with placeholder shapes or Level 1's art. Use one art source (brief, section 7), rendered to 2D with Blender.
- Record every asset's source and license in `CREDITS.md`.
- Never put reference images in the repository.
- No Databricks name in the game's title, and no Databricks logo.

## Commands

- `npm run dev`: run locally
- `npm test`: simulation and logic tests
- `npm run build`: type-check and build the static site into `dist/`
- `blender -b -P art/render.py -- <pack folder>/Assets/gltf`: render the art again (see `CREDITS.md`)

Run `npm test` and `npm run build` before calling a phase done.

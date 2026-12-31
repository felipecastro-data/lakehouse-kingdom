# Lakehouse Kingdom (working title)

2D isometric medieval browser game that teaches the Databricks Certified Data Engineer Associate exam topics.
Full spec: [GAME_BRIEF.md](GAME_BRIEF.md). Read the relevant section before starting a phase or a level.

**Current state: all seven regions are built, 33 levels and 7 bosses. Every push to `main` tests the game and publishes it at https://felipecastro-data.github.io/lakehouse-kingdom/.** Update this line when that changes.

## How to work

- Keep going through the phases (brief, section 10) without waiting for the owner. The owner doesn't review the work: the `game-reviewer` agent (`.claude/agents/game-reviewer.md`) does. Fix its blocking findings, then commit and push.
- The game teaches concepts. It doesn't run on Databricks, connect to it, or send the player there for exercises. Docs links in the recap are fine.
- The owner is a senior data engineer, new to web and game development. Explain web and game choices briefly in plain language; don't explain data engineering basics.
- Ask before adding any paid service, upgrading a plan, or deploying. A deployed URL is public.

## Level design

- If the player can win without understanding the concept, redesign or drop the level.
- Before building a level, state its learning goal and how a player could win without understanding it. Fix that first.
- In the Marketplace, one wagon is one row of data. Level 5 is the approved exception: there it is a block of 8 GB. In a case it can also stand for a file, a person or a version. Failure must show which rows were lost, duplicated or broken, and at which station.
- After a correct run, the same pipeline must also survive a second batch of data ("tomorrow's shipment").
- Every level must pass the level checker: a test that tries every possible build and lists the ones that win.
- Verify Databricks behaviour in the official docs, not from memory. If the exam guide and the docs disagree, say so.
- Write all questions from scratch. Never use real exam questions or dumps.

## Architecture

- TypeScript, Vite and Phaser. Static site: no backend, accounts or database.
- Simulation logic never imports Phaser, and the same input always gives the same result. It returns every step of the run, and the screen only plays them back.
- Levels are JSON data. Adding a level should not need new engine code. The files in `src/levels` named after a region appear on its map by themselves.
- Two engines: the Marketplace is built on `src/simulation.ts`, all other regions on `src/case.ts` (clues, settings and days of events).
- Menus, dialogs, code and recaps are HTML and CSS over the canvas, not drawn by Phaser.
- Desktop browsers only, with mouse and keyboard. No phone layout, touch controls or app stores. Game text is in English.

## Assets and naming

- New levels start with placeholder shapes or Level 1's art. Use one art source (brief, section 7), rendered to 2D with Blender.
- The wagons, people, animals and icon come from `blender -b -P art/render.py -- - life icon`, which needs no pack.
- Record every asset's source and license in `CREDITS.md`.
- Never put reference images in the repository.
- No Databricks name in the game's title, and no Databricks logo.

## Commands

- `npm run dev`: run locally
- `npm test`: simulation and logic tests
- `npm run build`: type-check and build the static site into `dist/`
- `blender -b -P art/render.py -- <pack folder>/Assets/gltf`: render the art again (see `CREDITS.md`)

Run `npm test` and `npm run build` before calling a phase done.

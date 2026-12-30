# Lakehouse Kingdom

**Learn data engineering by building pipelines that break, and finding out why.**

A medieval browser game for people studying for the Databricks Certified Data Engineer Associate exam. Ore comes out of the bronze mine as raw rows. You choose the workshops it passes through. The silver store only accepts clean data.

![A pipeline runs tomorrow's shipment, and the silver store refuses three orders](docs/images/play.gif)

There are no quizzes to click through. You drag stations onto the road, press Run and watch every row. When a row is lost or damaged, the game shows which one, and which station did it.

> **Status:** early. The Marketplace is playable from start to finish, seven levels and a boss, with a level path, art, animation and sound. The [roadmap](#roadmap) shows what comes next.

## Play it

You need [Node.js](https://nodejs.org) 24 and a desktop browser.

```bash
git clone https://github.com/felipecastro-data/lakehouse-kingdom.git
cd lakehouse-kingdom
npm install
npm run dev
```

Then open http://localhost:5173.

## How it teaches

**One crystal is one row.** Broken data changes shape as well as color. Click any crystal to follow that row from the mine to the store.

![Following order 202 through the pipeline, up to the station that turned its price into NULL](docs/images/follow-a-row.png)

**Your first pipeline is already wrong.** The level opens with a workshop that silver keeps refusing. Your first click is Run.

![The opening pipeline: one order reaches the silver store without a price and is refused](docs/images/round-1-refused.png)

**Tomorrow's shipment.** A pipeline that works today has to work tomorrow too, on data that is dirty in a different way. Hard-coded fixes fail here.

![The same pipeline passes today and fails tomorrow](docs/images/tomorrow-fails.png)

**Real code, always visible.** The PySpark for your pipeline updates as you build, and the line that is running lights up.

## Can you win by guessing?

That is the main design rule: if you can win a level without understanding the idea, the level is wrong.

So an automated level checker plays every possible pipeline and lists the ones that win. For the building round of level 1:

| | Pipelines |
|---|---|
| Possible | 1,100 |
| Work today | 69 |
| Still work tomorrow | 19 (1.7%) |
| Also fit the credit budget | 3 |

The game simulates Spark instead of running it. To check the simulation, all 1,100 pipelines were also run on both shipments in Apache Spark 4.1.4. All 2,200 results matched: the same rows, the same types and the same failed runs.

## How it is built

TypeScript, [Vite](https://vite.dev) and [Phaser](https://phaser.io). It is a static site, with no backend, accounts or tracking.

| File | What it does |
|---|---|
| [`src/levels/`](src/levels) | Levels as JSON: data, stations, goals and expected output |
| [`src/simulation.ts`](src/simulation.ts) | Runs a pipeline, records every step and finds what went wrong where |
| [`src/tuning.ts`](src/tuning.ts) | Works out how long a run takes with the chosen Spark settings |
| [`src/gold.ts`](src/gold.ts) | Replays a day of new rows, refreshes and questions for views, materialized views, streaming tables and tables |
| [`src/quality.ts`](src/quality.ts) | Checks rows against data quality rules that count, drop, quarantine or stop |
| [`src/medallion.ts`](src/medallion.ts) | The boss: a quality rule on the way to gold, and the reasons behind wrong numbers in gold |
| [`src/playback.ts`](src/playback.ts) | Works out where each crystal is at any moment of a recorded run |
| [`src/checker.ts`](src/checker.ts) | Tries every possible pipeline |
| [`src/BoardScene.ts`](src/BoardScene.ts) | Draws the board with Phaser |
| [`src/progress.ts`](src/progress.ts) | Saves stars in the browser, or in a file |
| [`src/sound.ts`](src/sound.ts) | Makes every sound in the browser, without audio files |
| [`art/render.py`](art/render.py) | Renders the 3D models to 2D images with Blender |
| [`src/game.ts`](src/game.ts) | The page around the board: building, run controls, data and code |

The simulation knows nothing about the screen. It works out the whole run first, and the board plays the recording back. That is why you can pause, step back or jump to the problem.

```bash
npm test        # simulation, playback and the level checker
npm run build   # type-check and build the static site into dist/
```

## Roadmap

- [x] Isometric board
- [x] Marketplace level 1: clean bronze into silver
- [x] Level 1's art, animation and sound
- [x] Marketplace level 2: joins and unions, with stars, hints and a recap
- [x] Start menu and instructions for every level
- [x] Marketplace level 3: columns, rows and structures
- [x] Marketplace level 4: deduplication and aggregation, and saved progress
- [x] Marketplace level 5: tuning, with a clock, workers and a time model
- [x] Marketplace level 6: gold objects, with a counter per customer and a clock
- [x] Marketplace level 7: data quality rules, with a report and a third day
- [x] The Marketplace boss: the full pipeline, from bronze to gold
- [x] The Marketplace as a winding path of levels
- [ ] Island map, and the same finish everywhere
- [ ] Six more regions, one for each other section of the exam

The full plan is in [GAME_BRIEF.md](GAME_BRIEF.md). The [level 1 design notes](docs/levels/marketplace-01.md) contain the solution.

## Credits

The buildings and nature come from the [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg (CC0). See [CREDITS.md](CREDITS.md).

## Disclaimer

Unofficial study game. Not affiliated with or endorsed by Databricks. All levels and questions are written from scratch, and none come from the real exam.

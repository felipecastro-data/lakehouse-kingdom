# Lakehouse Kingdom

**Learn data engineering by running things that break, and finding out why.**

A medieval browser game for people studying for the Databricks Certified Data Engineer Associate exam. Seven regions, one for each section of the exam, with 40 levels.

![The island with its seven regions](docs/images/island.png)

In the Marketplace, ore comes out of the bronze mine as raw rows. You choose the workshops it passes through. The silver store only accepts clean data.

![A pipeline runs tomorrow's shipment, and the silver store refuses three orders](docs/images/play.gif)

There are no quizzes to click through. You drag stations onto the road, press Run and watch every row. When a row is lost or damaged, the game shows which one, and which station did it.

In the other six regions you read the clues at each building, choose the settings, and watch a day go by. A week later the same settings have to work again.

![A bad night at the Clock Tower: the settings that worked on a quiet night fail](docs/images/case.png)

## Play it

**[Play Lakehouse Kingdom](https://felipecastro-data.github.io/lakehouse-kingdom/)** in a desktop browser, with a mouse. It is free, and there is nothing to install. The map has a 2-minute video tutorial, and [How to play](docs/HOW_TO_PLAY.md) explains the rest.

To run it on your own computer, you need [Node.js](https://nodejs.org) 24 and a desktop browser.

```bash
git clone https://github.com/felipecastro-data/lakehouse-kingdom.git
cd lakehouse-kingdom
npm install
npm run dev
```

Then open http://localhost:5173.

## How it teaches

**One wagon is one row.** Its load shows which table it comes from, and the legend explains the loads. Broken data gets a mark as well as another color. Click any wagon to follow that row from the mine to the store.

![Following order 202 through the pipeline, up to the station that turned its price into NULL](docs/images/follow-a-row.png)

**Your first pipeline is already wrong.** The Marketplace opens with a workshop that silver keeps refusing. Your first click is Run.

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

In every level, fewer than 1 in 20 choices win. In the levels with settings, the checker also makes sure that some choices work on the first day only.

The game simulates Spark instead of running it. To check the simulation, all 1,100 pipelines were also run on both shipments in Apache Spark 4.1.4. All 2,200 results matched: the same rows, the same types and the same failed runs.

## How it is built

TypeScript, [Vite](https://vite.dev) and [Phaser](https://phaser.io). It is a static site, with no backend, accounts or tracking.

| File | What it does |
|---|---|
| [`src/levels/`](src/levels) | Levels as JSON: data, stations, clues, settings and what they lead to |
| [`src/case.ts`](src/case.ts) | Plays a day of events with the chosen settings, and tries every choice |
| [`src/case-board.ts`](src/case-board.ts) | The page around the board for those levels |
| [`src/simulation.ts`](src/simulation.ts) | Runs a pipeline, records every step and finds what went wrong where |
| [`src/tuning.ts`](src/tuning.ts) | Works out how long a run takes with the chosen Spark settings |
| [`src/gold.ts`](src/gold.ts) | Replays a day of new rows, refreshes and questions for views, materialized views, streaming tables and tables |
| [`src/quality.ts`](src/quality.ts) | Checks rows against data quality rules that count, drop, quarantine or stop |
| [`src/medallion.ts`](src/medallion.ts) | The boss: a quality rule on the way to gold, and the reasons behind wrong numbers in gold |
| [`src/playback.ts`](src/playback.ts) | Works out where each wagon is at any moment of a recorded run |
| [`src/checker.ts`](src/checker.ts) | Tries every possible pipeline |
| [`src/BoardScene.ts`](src/BoardScene.ts) | Draws the board with Phaser |
| [`src/villagers.ts`](src/villagers.ts) | The farmers, cattle and sheep that live on the maps |
| [`src/progress.ts`](src/progress.ts) | Saves stars in the browser, or in a file |
| [`src/sound.ts`](src/sound.ts) | Makes every sound in the browser, without audio files |
| [`art/render.py`](art/render.py) | Renders the 3D models to 2D images with Blender |
| [`src/game.ts`](src/game.ts) | The maps, and the page around the board of the Marketplace |

The simulation knows nothing about the screen. It works out the whole run first, and the board plays the recording back. That is why you can pause, step back or jump to the problem.

```bash
npm test        # simulation, playback and the level checker
npm run build   # type-check and build the static site into dist/
```

## The island

| Region | Exam section | Levels |
|---|---|---|
| Town Keep | Databricks Intelligence Platform, 6% | 2 and a boss |
| The Harbor | Data Ingestion and Loading, 21% | 7 and a boss |
| The Marketplace | Data Transformation and Modeling, 22% | 7 and a boss |
| The Clock Tower | Working with Lakeflow Jobs, 16% | 4 and a boss |
| The Shipyard | Implementing CI/CD, 10% | 4 and a boss |
| The Volcano | Troubleshooting, Monitoring, and Optimization, 10% | 5 and a boss |
| The Treasury | Governance and Security, 15% | 4 and a boss |

One level for each objective of the August 2026 exam guide. The full plan is in [GAME_BRIEF.md](GAME_BRIEF.md). The [level designs](docs/levels) contain the solutions.

## Credits

The buildings and nature come from the [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg (CC0). The wagons, people and animals were made for this game. See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE), except the tutorial video. Its voice and music were made with ElevenLabs and follow their terms, see [CREDITS.md](CREDITS.md).

## Author & Certifications

**Felipe Castro**<br>
Senior Data Engineer @ EPAM Systems<br>
[GitHub](https://github.com/felipecastro-data) · [LinkedIn](https://www.linkedin.com/in/felipecastro-data/)

- 🏅 **[DP-700: Microsoft Certified: Fabric Data Engineer Associate](https://learn.microsoft.com/api/credentials/share/en-us/FelipeCastro-8026/96572499DF943EBC?sharingId=13D660F56C1DFFA3)**
- 🏅 **[DP-600: Microsoft Certified: Fabric Analytics Engineer Associate](https://learn.microsoft.com/api/credentials/share/en-us/FelipeCastro-8026/6C5A2F5A8A5864FC?sharingId=13D660F56C1DFFA3)**
- 🏅 **[PL-300: Microsoft Certified: Power BI Data Analyst Associate](https://learn.microsoft.com/api/credentials/share/en-us/FelipeCastro-8026/F853AABE365874B3?sharingId=13D660F56C1DFFA3)**

## Disclaimer

Unofficial study game. Not affiliated with or endorsed by Databricks. All levels and questions are written from scratch, and none come from the real exam.

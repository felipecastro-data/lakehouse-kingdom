# Game brief: Lakehouse Kingdom (working title)

A 2D isometric medieval game that teaches the Databricks Certified Data Engineer Associate exam topics. The player restores a kingdom whose mines, forges and castle run on data. Each region of the island teaches one exam section.

## 1. Goals

- Learn the exam concepts by using them, not by reading or answering plain quizzes.
- Playable in a desktop browser.
- Personal use first. It may become public later, so build it so it can be.

**The design rule for every level:** if the player can win without understanding the concept, redesign or drop the level.

### Not in scope
- Phones, tablets and app stores
- Multiplayer, raids, accounts, leaderboards, payments, a backend or a database
- 3D gameplay. 3D models are only used to make the 2D images (section 7).
- Topics outside the Data Engineer Associate exam guide
- Running real Spark or SQL. The game simulates behaviour.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| View | 2D isometric |
| Theme | Medieval, with horse-drawn wagons that carry the data from building to building, and menus of parchment and wood |
| Inspiration | Age of Empires and Clash of Clans (building, upgrading, resources) |
| Structure | One island map. Each region has a winding path of short levels with stars, ending in a boss level |
| Central town | The player's lakehouse. It upgrades through Bronze Age, Silver Age and Gold Age |
| Building | One drag. Stations snap into place, roads draw themselves, and every level fits on one screen |
| Data | One wagon is one row of data. Its load shows which table it comes from, and a legend on the board explains every load |
| Consistency | Same tiles, characters, top bar, currency and stars everywhere. Only the environment changes per region |
| First playable region | Marketplace. All other regions are visible but locked |

### Assumed defaults (change if wrong)
- Game text in English, matching the exam
- Mouse and keyboard, landscape desktop layout
- Levels take 3 to 5 minutes

## 3. Exam scope and world map

Source: official exam guide, August 2026 version. Re-check it before writing content for each region:
https://www.databricks.com/sites/default/files/2026-10/Databricks-Certified-Data-Engineer-Associate-Exam-Guide-August-2026.pdf

One region per exam section, one level per objective, plus one boss per region: 33 levels and 7 bosses.

| Region | Exam section | Weight | Levels | Engine |
|---|---|---|---|---|
| Town Keep | 1. Databricks Intelligence Platform | 6% | 2 | Case |
| Harbor | 2. Data Ingestion and Loading | 21% | 7 | Case |
| **Marketplace** | 3. Data Transformation and Modeling | 22% | 7 | Builder |
| Clock Tower | 4. Working with Lakeflow Jobs | 16% | 4 | Case |
| Shipyard | 5. Implementing CI/CD | 10% | 4 | Case |
| Volcano | 6. Troubleshooting, Monitoring, and Optimization | 10% | 5 | Case |
| Treasury | 7. Governance and Security | 15% | 4 | Case |

### Objectives per region
- **Town Keep:** architecture, Delta Lake and Unity Catalog; choosing compute by workload, limits and cost.
- **Harbor:** batch, streaming and incremental patterns; COPY INTO; Auto Loader with schema enforcement and evolution; Lakeflow Connect; JDBC/ODBC and REST ingestion; choosing an ingestion method; semi-structured and unstructured data.
- **Marketplace:** see section 5.
- **Clock Tower:** retries, branching and looping; task types and DAG dependencies; scheduled, file arrival and table update triggers; time-based vs. data-driven triggers.
- **Shipyard:** Git folders; Declarative Automation Bundle variables and overrides for dev, test and prod; deploying bundles; Databricks CLI.
- **Volcano:** run history vs. baseline; Lakeflow Jobs UI; Spark UI for skew, shuffle and spill; Liquid Clustering and predictive optimization; cluster startup failures, library conflicts and out-of-memory errors. Skew caused by one hot key is taught here, not in the Marketplace: more workers or a different partition count do not fix it. Adaptive Query Execution splits skewed joins only, so a skewed aggregation needs a salted key.
- **Treasury:** managed vs. external tables; GRANT, REVOKE and DENY; column masks and row-level security; ABAC policies. The exam guide and the docs disagree on `DENY` (checked 29 December 2026): the exam guide lists it, but the docs say the SQL statement only works on the legacy `hive_metastore`. Unity Catalog has separate ABAC DENY policies, in Beta. Teach the difference, and re-check it before building the region.

### No practice outside the game
The owner decided on 30 December 2026 that the game itself is the practice. Recaps don't send the player to Databricks for exercises, so the game must simulate each tool closely enough.

## 4. Game systems

### Two engines, reused everywhere
1. **Builder:** place stations on an isometric grid, press Run, and watch the data move.
2. **Case:** a problem with clues (logs, metrics, permissions, config files). The player inspects the clues, chooses settings and sees what they do over several days. Harbor and Clock Tower use it too (decided while building, 30 December 2026): their topics are about settings and what happens later, and a road of stations shows neither.

A third engine, **Siege** (tower defense for data quality), is a later option. In the Associate scope it would mostly cover one objective, so it is not worth building first.

### Easy to play
- **Building is one drag.** Stations snap into plots and roads draw themselves. The player only connects roads by hand when the connection is the lesson, such as which table goes on the left of a left join.
- **One screen.** The whole level, its goal and a sample of the expected output are always visible.
- **One wagon is one row,** with about 10 rows per level. Clicking a wagon or a station shows its data. Damage shows as shape as well as color.
- **Full control of the run:** pause, step, change speed, or jump to where it broke. Undo and retry are instant.
- **The first click is Run.** The first level of each region opens with a ready-made pipeline that is wrong, so the player learns the controls by fixing it.
- **No dead ends.** No lives or timers. Every level is open, and hints come in steps and only cost the third star.

### Hard to win by guessing
- **Tomorrow's shipment.** After a correct run, the same pipeline runs on a second batch with different problems. The level says so up front. A lucky or hard-coded fix fails here.
- **Real code beside the board.** The PySpark or SQL of the pipeline updates as the player builds.
- **Level checker.** An automated test tries every possible build of a level and lists the ones that win. If a wrong idea wins, or guessing wins too often, redesign the level. Starting target: fewer than 1 in 20 builds win.

### Resources and scoring
- **Compute credits:** every station and worker costs credits. Stations that shuffle data (joins, deduplication, aggregation) cost more than those that do not (filters, casts, renames). Credits are a budget that resets every level, never a wallet to fill.
- **Stars:**
  - 1 star: the output is correct, including tomorrow's shipment
  - 2 stars: correct and within the credit budget
  - 3 stars: also predicts correctly, without hints, what one change to the pipeline would do. The game then runs that change to show the answer.
- Stars upgrade the central town. All levels are open from the start, so that a player can practice any exam section, and a golden arrow points at the next one.

### Feedback
- Failure must show what went wrong in the data: which rows were lost, duplicated or broken, and at which station.
- After each level, show a short recap: the concept in 2 or 3 sentences, the real PySpark or SQL, and a docs link.

## 5. First region: Marketplace

Raw ore arrives from the mines (bronze), is refined in workshops (silver) and is sold to customers (gold).

| # | Objective | Level idea | The mistake it should expose |
|---|---|---|---|
| 1 | Clean bronze into silver | Ore arrives with missing prices and prices that are not numbers. It opens with a filter placed before the conversion, which is wrong. The player fixes it, then builds a similar pipeline from empty plots | Filtering nulls before converting: `try_cast` turns "unknown" into a new null, which reaches silver. Plain `cast` stops the run instead (the default from Databricks Runtime 17) |
| 2 | Joins and unions | Round 1: two roads meet, orders and customers. Choose the gate, the left side and the key columns. Round 2: merge the shipments of two mines with a union | An inner join loses unmatched orders; a cross join floods the road. PySpark `union` matches columns by position, not by name, and keeps duplicates |
| 3 | Columns, rows and structures | Crates contain several items. Split, rename and explode them | `explode` drops rows with empty arrays; `explode_outer` keeps them |
| 4 | Deduplication and aggregation | Duplicate shipments inflate the sales count | Aggregating before removing duplicates |
| 5 | Tuning | Workers are overloaded: there are too few partitions for the data, and a small table is shuffled instead of broadcast. Adjust both settings, then re-run and compare | Adding workers when there are too few partitions to share out. Skew from one hot key belongs to the Volcano |
| 6 | Gold objects | Each customer needs something different: fresh, fast or incremental. Choose view, materialized view, streaming table or table | Using one object type for everyone |
| 7 | Data quality rules | Set inspection rules at the gate: warn, drop or stop | Stopping everything for a minor issue, or letting critical errors pass |
| Boss | All of the above | Build the full bronze to gold pipeline within a credit budget | |

## 6. Technical approach

- **Stack:** TypeScript, Vite and Phaser (latest stable version). Static site, no backend.
- **UI:** menus, dialogs, code and recaps in HTML and CSS over the game canvas, so text stays sharp and accessible.
- **Separation:** simulation logic must not depend on Phaser. Same input always gives the same result, so it can be unit tested with Vitest.
- **Playback:** the simulation calculates the whole run at once and returns every step. The screen only plays that recording back, which makes pause, step and jump cheap to build.
- **Levels are data:** each level is a JSON file. Adding a level should not require new engine code.
- **Save data:** progress in localStorage with a version number, plus export and import as a file.
- **Performance:** smooth (60 frames per second) on an ordinary laptop. Use texture atlases and load each region's assets only when needed.

Example level file (the final format is decided in Phase 1):

```json
{
  "id": "marketplace-02",
  "region": "marketplace",
  "examSection": 3,
  "objective": "Combine DataFrames with joins and unions",
  "learningGoal": "Choose a join type based on which unmatched rows must be kept",
  "engine": "builder",
  "creditBudget": 40,
  "inputs": ["orders", "customers"],
  "tomorrowInputs": ["orders_day_2", "customers_day_2"],
  "stations": ["inner_join", "left_join", "cross_join", "union", "filter"],
  "expectedOutput": "all_orders_with_customer_if_known",
  "prediction": { "change": "…", "question": "…", "options": ["…"] },
  "recap": { "text": "…", "code": "…", "docsUrl": "…" }
}
```

## 7. Art

- Start with simple placeholder shapes. Do not block the gameplay on art.
- Then use **one** source for the buildings: [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg. It is free, licensed CC0, and includes a castle, gates, towers, a mine, a blacksmith, a market and construction stages. Avoid mixing packs.
- The pack contains 3D models. Render them to 2D images with Blender, always with the same camera angle and light, so everything matches and stays sharp.
- The free version shows no docks or ships, so Harbor and Shipyard may need the paid version. Ask before paying.
- Check that the license allows use in a public web game, and record each asset's source and license in `CREDITS.md`. If the license forbids redistributing the files, keep them out of any public repository.
- Reference images are for mood and layout only. Do not copy them or put them in the repository.

## 8. Hosting: GitHub Pages

- The owner chose GitHub Pages over Cloudflare: the repository is already public there, so it needs no other account.
- `.github/workflows/publish.yml` tests, builds and publishes the game on every push to `main`. A failed test stops it.
- Static files only. Limits: 1 GB in all, and about 100 GB of traffic per month. A first visit loads about 2 MB.
- The game lies in a subfolder of the address, so every path in the build is relative (`--base=./`).
- Stars belong to one web address. Moving the game means that players have to carry theirs over in a file.
- Do not add any billable service without asking.

## 9. Before going public

- Do not use the Databricks name in the game's title, and do not use its logo.
- Show: "Unofficial study game. Not affiliated with or endorsed by Databricks."
- Write all questions from scratch. Never use real exam questions or dumps.
- Check every technical claim against the current Databricks docs.

## 10. Build phases

Since 30 December 2026 the owner no longer approves each phase. The `game-reviewer` agent reviews the work instead.

| Phase | Build | Done when |
|---|---|---|
| 0 | Project setup, one isometric grid, placeholder tiles, pan and zoom | Runs locally and works in a desktop browser |
| 1 | Builder engine with Marketplace level 1 only: snapping stations, automatic roads, row inspector, run controls, live code, tomorrow's shipment and the level checker | The level can be won, and lost for the right reason, and the level checker passes |
| 2 | Marketplace levels 2 to 4, stars, recap, saved progress. Level 1 gets its final art, sound and animation | **Decision point: is it fun, and does it teach? If not, change the mechanic before continuing.** Judge it on the finished Level 1, and have one or two people who do not know joins try it, because the owner already does |
| 3 | Marketplace levels 5 to 7 and the boss | Full region is playable |
| 3b | One Case level with placeholder art. The Case engine carries 15 of the 33 levels and 41% of the exam weight | **Decision point: same questions as Phase 2, for the Case engine** |
| 4 | Island map, level path, central town, locked regions | Navigation feels like one game |
| 5 | The Level 1 art, sound and polish applied everywhere, first deployment | Ready to share |
| 6+ | One region at a time: Harbor, Clock Tower, Treasury, Volcano, Shipyard, Town Keep | Same quality as the Marketplace |

## 11. Working rules for Claude Code

- The owner is a senior data engineer but new to web and game development. Explain web and game choices briefly in plain language.
- Work in small steps, one phase at a time. The `game-reviewer` agent reviews each one.
- Before building a level, state its learning goal and how a player could win without understanding it. Fix that first.
- Verify Databricks behaviour in the official docs instead of relying on memory. If the exam guide and the docs seem to disagree, say so.
- Write tests for the simulation logic, and run them before calling a phase done.

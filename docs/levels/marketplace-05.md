# Marketplace level 5: tuning

Status: published. **This page contains the solution.**

## Learning goal

Read what a slow run is short of, and change the setting that fixes it. Too few shuffle partitions leave cores idle and make each task spill, and more workers do not help. A small table should be broadcast, but only while it stays small. Then run again and compare.

Exam objective: "Understand the basic tuning parameters (spark.sql.shuffle.partitions, spark.default.parallelism, spark.executor/driver.memory, spark.sql.autoBroadcastJoinThreshold) and re-measure the performance."

## What is different from levels 1 to 4

- **The pipeline is fixed and its rows are always right.** It removes repeated orders, then adds the customer names. The player only changes settings.
- **Winning means arriving on time.** Each shipment has a deadline. Credits pay for the workers.
- **One crystal is a block of 8 GB of orders, not one row.** A handful of rows never needs tuning. The owner approved this exception to the project rule.
- **Adaptive Query Execution (AQE) is off in the level, and the briefing says so.** On Databricks it is on by default. With AQE on, the player could not see what each setting does alone. The recap explains what AQE changes.

## Round 1: repair

Only "one row per order" runs. It opens with 4 workers (16 cores) and `spark.sql.shuffle.partitions` at 8. The first click is Run.

Goal shown on screen: "64 GB of orders must reach silver within 13 minutes."

| Partitions | Workers | Minutes | What the board shows |
|---|---|---|---|
| **8** | **4** | **52.0** | 8 of 16 cores idle, and every task spills |
| 8 | 8 | 50.0 | 24 of 32 cores idle, and every task still spills |
| 256 | 4 | 12.3 | every core busy, nothing spills |
| 256 | 8 | 6.1 | the same, faster |

Doubling the workers saves 2 minutes of 52. That is the mistake this level must expose. 2 of the 4 builds win, so round 1 can be guessed. It earns no star.

## Round 2: build (decides the stars)

The join with customers is added. All five settings start empty, and Run waits until each is chosen.

Goals shown on screen:
- Today: 64 GB of orders and 80 MB of customers, within 13 minutes.
- Tomorrow: the harvest festival brings 160 GB of orders. The neighbouring kingdom joins the register, so customers grows to 12 GB. The deadline is 60 minutes.

| Setting | Options | Right choice, and why |
|---|---|---|
| `spark.sql.shuffle.partitions` | 8 / 32 / 256 / 20000 | 256. With 32, today fits in memory and tomorrow spills. 20000 spends its time starting tiny tasks |
| How customers travels | threshold 10 MB (default) / threshold 100 MB / threshold 20 GB / `broadcast(customers)` | 100 MB. It broadcasts today's 80 MB and goes back to a shuffle for tomorrow's 12 GB. The last two force a broadcast tomorrow, and Spark stops the run above 8 GB |
| `spark.default.parallelism` | 8 / 256 | Either. It sets the partitions of RDD operations, not of DataFrames |
| Workers, 4 cores each | 2 / 4 / 6 | 4. Two are too slow |
| `spark.executor.memory` | 16 GB / 32 GB | 16 GB. More memory does not rescue 32 partitions tomorrow |

A worker costs 2 credits with 16 GB and 3 with 32 GB. Budget: 8 credits.

| Attempt (16 GB workers) | Credits | Today | Tomorrow |
|---|---|---|---|
| 8 partitions, 100 MB, 4 workers | 8 | 52.1, spills | 259.0, spills |
| 32 partitions, 100 MB, 4 workers | 8 | 12.1 | **134.6, spills** |
| 256 partitions, 10 MB, 4 workers | 8 | **20.5**, customers are shuffled | 52.0 |
| 256 partitions, 10 MB, 6 workers | 12 | **14.0** | 35.6 |
| 256 partitions, `broadcast()`, 4 workers | 8 | 12.3 | **the run stops** |
| 20000 partitions, 100 MB, 4 workers | 8 | **32.9** | **93.2** |
| **256 partitions, 100 MB, 4 workers** | **8** | **12.3** | **52.0** |

### Stars

1. On time today and tomorrow.
2. Within 8 credits.
3. Correct prediction without hints: "Take the winning settings. Now set `spark.sql.shuffle.partitions` to 8 and `spark.default.parallelism` to 256. What happens tomorrow?"
   - Nothing changes, because one setting makes up for the other.
   - The run stops with an error.
   - **It is late, half of the cores are idle, and the tasks spill.** (259.0 minutes)
   - It is late because customers is broadcast.

### Hints

1. Look at the foreman's report. Are the cores busy? Does a task hold more than its memory?
2. How large is customers today, and tomorrow? Which choice looks at the size again on every run?
3. Give every core several small tasks with 256 partitions. Let Spark decide on the broadcast with a 100 MB threshold. Four small workers are enough.

## What the player sees

- **A foreman's desk** with the five settings, in place of the station cards.
- **Lamps on each worker's hut,** one per core: lit when busy, dark when idle.
- **Spill:** crystals pile up outside the hut and go back in later. Shape and motion show it, not only color.
- **The foreman's report,** one line per stage: tasks, GB per task, memory per task, busy cores, spill, minutes.
- **Earlier attempts** stay listed below it, with settings, minutes and credits. This is the "re-measure" of the objective.

## Time model

Minutes for each stage. The game's constants are invented, and the briefing says so.

- Cores = workers × 4. Tasks in a shuffle stage = `spark.sql.shuffle.partitions`. Data is split evenly, because skew belongs to the Volcano.
- Reading: 1 minute per GB, shared by all cores.
- A shuffle stage runs in waves of one task per core. A task takes 2 minutes per GB plus 1 second to start.
- Memory per task = executor memory × 0.6 ÷ 4: 2.4 GB or 4.8 GB. A task with more data spills and takes 3 times as long.
- A broadcast costs 1 minute per GB sent. Without one, the join is a second shuffle stage, with the orders and the customers.

## Winning without understanding

| Shortcut | What stops it |
|---|---|
| Add workers | 6 workers with 8 partitions are as late as 4. With 256 partitions and the default threshold, 6 still miss today by a minute |
| Add memory | 32 partitions still spill tomorrow |
| Highest partition count | 20000 is late both days |
| Copy round 1's answer | Fixes the partitions. The default threshold is still late today |
| Always broadcast | Passes today, and tomorrow the run stops |
| Change `spark.default.parallelism` | Changes nothing |
| Choose at random | 8 of 192 builds win (4.2%). 2 fit the budget, and they differ only in `spark.default.parallelism` |

48 builds pass today, and 40 of those fail tomorrow.

The invented constants do not decide the winner. With a spill factor of 2, 3 or 5 and a start time of 0.5, 1 or 2 seconds, the counts stay the same.

Remaining weakness: in both main settings the right answer is a middle option. Someone who always avoids the extremes has a better chance than 4.2%.

## Recap

Aim for partitions small enough to fit in a task's memory, and for more tasks than cores. More workers only help when there are tasks to share out. A broadcast sends the small table to every worker, so the large one is not shuffled for the join. The threshold looks at the size on every run, while a `broadcast()` hint does not.

On Databricks, much of this is automatic. AQE is on by default, merges partitions that are too small and can switch to a broadcast during the run (30 MB by default). `spark.sql.shuffle.partitions` can be `auto`, which is the default on serverless. In our test, AQE merged partitions but did not add any when there were too few.

`spark.executor.memory` and `spark.driver.memory` are set when the compute starts, not from a running notebook.

Exercise for Free Edition: run a large `dropDuplicates` with `spark.sql.shuffle.partitions` at 2, then at `auto`, and compare the times. The other settings can't be changed on serverless.

## What the engine needs

- A time model next to the row simulation, in its own file, without Phaser. It returns every stage and wave, so the board can play it back.
- Settings that belong to the whole run instead of a plot. They can use the existing build text, such as `desk:256,100mb,8,4,16`, so the level checker can already list them.
- New issues: late, spilled, idle cores and a refused broadcast, each with the stage that caused it.
- New on screen: the desk, the lamps, the pile and the report.

This is the largest engine change since level 1. Only the Volcano's levels are likely to use it again.

## Checked (29 December 2026)

Databricks and Spark docs:
- [AQE](https://docs.databricks.com/aws/en/optimizations/aqe): on by default, merges small partitions, 30 MB broadcast threshold during the run, 200 shuffle partitions by default, and `auto`.
- [Spark settings on serverless](https://docs.databricks.com/aws/en/spark/conf): of the settings in this level, only `spark.sql.shuffle.partitions` is on the list, with `auto` as default.
- [Spill](https://docs.databricks.com/aws/en/optimizations/spark-ui-guide/long-spark-stage-page): caused by low execution memory, most often in shuffles.
- [Spark SQL tuning](https://spark.apache.org/docs/latest/sql-performance-tuning.html): 10 MB threshold by default, and a hint broadcasts a table even above it.
- [Spark tuning](https://spark.apache.org/docs/latest/tuning.html): 2 to 3 tasks per core is the general advice, and more partitions make each task smaller.

Apache Spark 4.1.4 on this computer, not Databricks:
- A DataFrame `dropDuplicates` used `spark.sql.shuffle.partitions` and ignored `spark.default.parallelism`. An RDD `reduceByKey` did the opposite.
- With AQE on, 50 partitions were merged into 4, and 2 stayed 2.
- The join was broadcast or shuffled according to the threshold, and the hint won over it every time.
- A broadcast above `spark.sql.maxBroadcastTableSize` stops the run with "Cannot broadcast the table that is larger than". Its default is 8 GB. This was tested with a lower limit, not with 8 GB of data.
- Changing executor or driver memory during a session is refused.

Not checked: the 8 GB limit has no page in the Databricks docs that we found, and Databricks' own engine may behave differently. The counts and minutes above are checked against the game by `src/marketplace-05.test.ts`.

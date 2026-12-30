# Marketplace level 4: deduplication and aggregation

Status: published. **This page contains the solution.**

## Learning goal

Remove duplicates before aggregating, and decide what makes two rows the same: every column, or the business key. Then choose the aggregate that treats repeats and NULLs as the question needs.

## Round 1: repair

Opens ready-made and wrong: **Total crates per ore**, then **Remove identical rows**. The first click is Run.

Goal shown on screen: "Gold shows the crates sold per ore. The messenger sometimes delivers an order twice, and it counts once."

| order_id | ore | crates |
|---|---|---|
| 1 | iron | 10 |
| 2 | coal | 4 |
| 2 | coal | 4 (again) |
| 3 | iron | 6 |
| 4 | tin | 5 |
| 3 | iron | 6 (again) |

| Gold | Opening pipeline | Fixed pipeline |
|---|---|---|
| iron | **22** | 16 |
| coal | **8** | 4 |
| tin | 5 | 5 |

After the total, the three rows are already different, so `distinct` has nothing to remove. The player drags it to the front. Round 1 has only two stations, so it can be guessed (1 of 5 builds). It earns no star.

## Round 2: build (decides the stars)

Three empty plots, five stations and one **Summarise** station with settings. Each can be used once, and plots can stay empty.

Goal shown on screen, one row per ore:
- `orders`: how many orders. Each order counts once, even if it was sent twice or its crates are not counted yet.
- `buyers`: how many different customers. An estimate within 5% is fine.
- `avg_crates`: average crates per order, over the orders already counted.
- "Every delivery carries a scroll number. Tomorrow the messenger writes a new scroll for each repeat."

| Today: scroll | order_id | customer | ore | crates | |
|---|---|---|---|---|---|
| 1 | 501 | Mara | iron | 10 | |
| 2 | 502 | Odo | iron | 22 | |
| 3 | 503 | Mara | iron | 10 | a real second order |
| 4 | 504 | Petra | coal | 6 | |
| 5 | 505 | Odo | coal | 8 | |
| 5 | 505 | Odo | coal | 8 | repeat, same scroll |
| 6 | 506 | Wen | tin | 5 | |
| 2 | 502 | Odo | iron | 22 | repeat, same scroll |
| 7 | 507 | Petra | coal | 10 | |

| Tomorrow: scroll | order_id | customer | ore | crates | |
|---|---|---|---|---|---|
| 11 | 601 | Mara | iron | 12 | |
| 12 | 602 | Wen | iron | 8 | |
| **13** | 601 | Mara | iron | 12 | repeat, new scroll |
| 14 | 603 | Odo | coal | NULL | not counted yet |
| 15 | 604 | Petra | coal | 9 | |
| 16 | 605 | Odo | coal | 15 | |
| **17** | 604 | Petra | coal | 9 | repeat, new scroll |
| 18 | 606 | Ilse | salt | 7 | |
| 19 | 607 | Mara | iron | 10 | |

| Expected gold | ore | orders | buyers | avg_crates |
|---|---|---|---|---|
| Today | iron | 3 | 2 | 14.0 |
| | coal | 3 | 2 | 8.0 |
| | tin | 1 | 1 | 5.0 |
| Tomorrow | iron | 3 | 2 | 10.0 |
| | coal | 3 | 2 | 12.0 |
| | salt | 1 | 1 | 7.0 |

### Stations and costs

Budget: 8 credits.

| Station | Code | Cost | Why it is there |
|---|---|---|---|
| One row per order | `.dropDuplicates(["order_id"])` | 4 | needed, before Summarise |
| Summarise | `.groupBy(…).agg(…)` | 4, or 6 with an exact buyer count | needed |
| Remove identical rows | `.distinct()` | 4 | works today only: a new scroll number makes a repeat look different |
| One row per customer and ore | `.dropDuplicates(["customer", "ore"])` | 4 | loses real orders, such as 503 |
| Fill empty crates with 0 | `.na.fill({"crates": 0})` | 2 | works today only: pulls tomorrow's coal average from 12 down to 8 |
| Drop rows with any null | `.na.drop()` | 2 | works today only: loses order 603 from the count |

Summarise settings:

| Setting | Options | Correct |
|---|---|---|
| Group by | `ore` / `ore, customer` | `ore` |
| orders | `count(*)` / `count(crates)` | `count(*)`. `count(crates)` skips NULLs, so it fails tomorrow |
| buyers | `count(customer)` / `count(DISTINCT customer)` / `approx_count_distinct(customer)` | The last two. The estimate is cheaper, and the goal allows it |

`avg_crates` is always `avg(crates)`. The settings start empty, and Run waits until each is chosen.

### Stars

1. Correct today and tomorrow.
2. Within 8 credits, so the buyer count must be the estimate.
3. Correct prediction without hints: "In your winning pipeline, move **One row per order** after **Summarise**. What happens tomorrow?"
   - Gold stays correct.
   - Gold arrives with inflated counts, as in round 1.
   - One ore disappears.
   - **The run fails and gold gets nothing, because the summarised rows have no `order_id`.**

### Hints

1. Find an order that arrived twice tomorrow. Which column is different?
2. What makes two deliveries the same order: the whole row, or one column? And which of your counts skips a NULL?
3. Keep one row per `order_id`, then group by ore with `count(*)` and a distinct count of customers.

## Winning without understanding

| Shortcut | What stops it |
|---|---|
| Copy round 1's answer, `distinct` first | Passes today. Tomorrow iron and coal are counted 4 times instead of 3 |
| Skip deduplication | Iron and coal are too high today |
| Deduplicate by the columns that look repeated | Loses Mara's second real order today |
| Clean the NULL as in level 1 | Dropping or filling it passes today and fails tomorrow |
| Choose at random | 10 of 938 builds win (1.1%). 1 fits the budget |

60 builds pass today and 50 of those fail tomorrow.

Remaining weakness: the goal text says what each column means, so a careful reader who knows SQL gets the settings right the first time. That is the skill being tested.

## Recap

Aggregating hides duplicates, so remove them first. `distinct` compares every column. `dropDuplicates` with a list compares only the business key. `count(*)` counts rows, `count(column)` skips NULLs, and `avg` ignores them. `approx_count_distinct` trades a small error for less work on large data. For a quick look at a table, `summary()` gives count, mean, min, max and percentiles.

`dropDuplicates` does not say which of the repeated rows it keeps. That is safe here because repeats only differ in the scroll number, which gold does not use. To keep the latest one, rank the rows with a window function instead.

Exercise for Free Edition: repeat a few rows with a new timestamp and compare `distinct().count()` with `dropDuplicates(["order_id"]).count()`.

## What the engine needs

- New operations: distinct (shared with level 2), `dropDuplicates` by columns, and group by with aggregates.
- A station with settings. This is level 2's gate setting on a normal plot.
- Several crystals merging into one, with the source rows still visible when a gold crystal is clicked. Without that, the player cannot see which repeat inflated the total.
- New issue types: a wrong total that names the repeated orders behind it, and an unexpected level of detail.
- Column names and target from the level file: this one writes to gold, not silver.
- BIGINT and DOUBLE as column types.

## Checked in the Databricks docs (29 December 2026)

- [`dropDuplicates`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/dropDuplicates) can compare only certain columns. The page does not say which row it keeps.
- [`distinct`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/distinct) returns the distinct rows.
- [`count`](https://docs.databricks.com/aws/en/sql/language-manual/functions/count): `*` counts every row, an expression only counts rows where it is not NULL.
- [`avg`](https://docs.databricks.com/aws/en/sql/language-manual/functions/avg) ignores NULLs.
- [`approx_count_distinct`](https://docs.databricks.com/aws/en/sql/language-manual/functions/approx_count_distinct) is accurate within 5% by default. On these few rows it was exact.
- [`summary`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/summary) lists the available statistics.

Every build in both rounds was run in Apache Spark 4.1.4 with ANSI mode on, not on Databricks. Tomorrow's shipment was run for the builds that passed today and for the shortcuts above. The counts on this page come from that run, and so does the failure in the prediction question. The error code there was a Spark-internal one, so the game shows a message and not a code.

The built level was compared with the same Spark: all 943 builds of both rounds, 1,881 runs, with no difference in rows, column order or types. Where Spark refuses a pipeline, the game does too.

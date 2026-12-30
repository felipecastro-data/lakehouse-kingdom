# Marketplace boss: the full pipeline

Status: built. **This page contains the solution.**

## Learning goal

Build one pipeline from bronze to gold, and see that the steps depend on each other. Each choice was the topic of an earlier level. The new part is where each step goes, and what it does to the steps after it:

- Convert the price **before** the quality rule, or the rule checks text.
- Remove repeats **before** opening the crate lists, or real crates disappear.
- After opening the lists, a row is a crate and no longer an order, so **count orders and crates differently**.

## How it plays

- **One round, one long road.** Seven plots: four are fixed gates with settings, three are empty. Nothing is chosen at the start.
- **Two parts.** The road up to the silver gate is `silver.orders`. The rest is `gold.town_sales`.
- **Two days.** The mines replace their lists every night, so tomorrow is a new set of orders. The gold object stays in place.
- **The steward's report** from level 7 hangs at the silver gate.

| Plot | What stands there | Settings |
|---|---|---|
| 1 | Gate: stack both mines | by position, by name |
| 2, 3 | Empty | |
| 4 | Silver gate, rule `price IS NOT NULL` | `EXPECT`, `DROP ROW`, `FAIL UPDATE`, `WHERE` |
| 5 | Gate: join customers, with orders on the left | inner, left, right, full |
| 6 | Empty | |
| 7 | Gold desk, one row per town | **orders:** `count(*)`, `count(order_id)`, `count(DISTINCT order_id)`. **crates:** `count(*)`, `count(ore)`. **object:** view, materialized view, table |

Stations for the three empty plots, each used at most once:

| Station | Code | Credits |
|---|---|---|
| Try to convert price | `try_cast` | 2 |
| Convert price | `cast` | 2 |
| Remove identical rows | `distinct` | 4 |
| One row per order | `dropDuplicates(["order_id"])` | 4 |
| One row per crate | `explode` | 2 |
| One row per crate, keep empty orders | `explode_outer` | 2 |

Goals shown on screen:

1. "One gold row per town, with the number of orders and the number of crates."
2. "Both mines may report the same order. It counts once, but an order can hold two crates of the same ore."
3. "An order without a real price must not reach silver. The steward wants to know how many there were, each counted once."
4. "Every priced order counts, even if its customer is not in the book or its crates are not packed yet. Orders from unknown customers get a row with no town."
5. "The score board asks 60 times a day, and must be right every day."

## Data

Each item in `ores` is one crate. The south mine writes `price` before `customer`.

| Today | mine | customer | price | ores | Silver |
|---|---|---|---|---|---|
| 801 | north | Mara | 12.50 | iron, iron | yes |
| 802 | north | Odo | 3.00 | coal | yes |
| 803 | north | Petra | **NULL** | tin, coal | dropped, counted |
| 804 | north | Mara | 7.00 | tin | yes |
| 802 | south | Odo | 3.00 | coal | repeat |
| 805 | south | Odo | **unknown** | iron | dropped, counted |
| 806 | south | Petra | 9.00 | coal, iron, iron | yes |

| Tomorrow | mine | customer | price | ores | Silver |
|---|---|---|---|---|---|
| 901 | north | Odo | 9.00 | iron, iron | yes |
| 902 | north | Mara | **unknown** | tin, tin | dropped, counted |
| 903 | north | **Ilse** | 4.00 | coal | yes, customer not in the book |
| 904 | north | Petra | 6.50 | iron, coal | yes |
| 901 | south | Odo | **9** | iron, iron | repeat, price written differently |
| 905 | south | Petra | 3.00 | **none** | yes, not packed yet |
| 902 | south | Mara | unknown | tin, tin | repeat |
| 906 | south | Mara | 12.50 | tin | yes |

Customers on both days: Mara and Petra in Ashford, Odo in Brim, Wen in Dunmoor. Wen orders nothing.

| Gold | Today: orders, crates | Tomorrow: orders, crates |
|---|---|---|
| Ashford | 3, 6 | 3, 3 |
| Brim | 1, 1 | 1, 2 |
| NULL | | 1, 1 |
| Steward's report | 2 | 1 |

## What each mistake does

Starting from the winning build and changing one thing.

| Mistake | From level | Today | Tomorrow |
|---|---|---|---|
| Union by position | 2 | prices and customers swap | |
| No conversion | 1 | order 805 enters with the price "unknown" | |
| Plain `cast` | 1 | the run stops | |
| No station for repeats | 4 | order 802 brings its crate twice | |
| `EXPECT`, `FAIL UPDATE` or `WHERE` | 7 | 803 and 805 enter, the update stops, or there is no report | |
| Right or full join | 2 | Dunmoor appears without orders | |
| `count(*)` or `count(order_id)` for orders | 4 | counts crates, not orders | |
| `explode_outer` before `dropDuplicates` | new | each order keeps one crate | |
| **`distinct` before `try_cast`** | new | right | 901 is not seen as a repeat, because "9" is not "9.00". Brim shows 4 crates |
| **Inner join** | 2 | right | order 903 is lost |
| **`explode`** | 3 | right | order 905 is lost |
| **`count(*)` for crates** | 3, 4 | right | 905 counts as one crate |
| **Table** | 6 | right | still shows today's numbers |
| View | 6 | right | right, but 33 credits |

The five mistakes in bold pass today and fail tomorrow.

## Credits and stars

| Part | Credits |
|---|---|
| Union, `try_cast`, `explode_outer` | 2 each |
| Repeats, join, summary | 4 each |
| `count(DISTINCT …)` | +2 |
| Rule | 1 |
| View, materialized view, table | 12, 3, 1 |

1. **One star:** gold and the report are right on both days.
2. **Two stars:** within **24** credits. The materialized view costs exactly 24, and the view 33.
3. **Three stars:** right prediction, without hints.

**Prediction:** "Take the winning build: convert, one row per order, the silver gate, the join, then one row per crate. Now swap **One row per order** with **One row per crate**. What does gold show tomorrow?"

- Gold stays right, because the same stations still run.
- **The orders are right, the crates are too low, and nothing fails.**
- The orders are too high, and the crates are right.
- The run stops, because `order_id` is no longer unique.

The game then shows Ashford with 2 crates instead of 3, and Brim with 1 instead of 2. The steward's report says 4 instead of 1, because it now counts crates.

**Hints**

1. At each plot, ask what one crystal is: a line from a mine, an order or a crate?
2. Which station changes that? Everything that works on whole orders has to come before it.
3. Stack by name, convert the price, keep one row per order, and drop unpriced orders. After a left join, open the lists with `explode_outer` and count distinct orders. A busy board needs a stored result that is refreshed.

## Winning without understanding

Counted by the level checker, in `src/marketplace-boss.test.ts`, and with a separate prototype. Both gave the same numbers.

| Shortcut | What happens |
|---|---|
| Choose at random | 6 of 131,904 builds win. 3 fit the budget |
| Right stations in the right places, random settings | 2 of 576 win (0.3%) |
| Right settings and stations, random places | 3 of 12 win. The other 9 are the order mistakes this level teaches |
| Stop after today works | 144 builds pass today, and 138 of them fail tomorrow |

The 3 winners within budget are different orders of the same idea: convert then `dropDuplicates`, `dropDuplicates` then convert, or convert then `distinct`.

**Main weakness:** as in levels 6 and 7, a player can work through the failure messages. It is harder here, because one wrong number in gold can come from several stations. A player who fixes today first can still meet up to five new failures tomorrow.

## Recap

Know what one row means at every step. Clean and remove repeats while a row is still an order. Opening a list turns each order into several rows, so from there count distinct orders.

```python
from pyspark import pipelines as dp
from pyspark.sql.functions import expr

@dp.materialized_view(name="silver.orders")
@dp.expect_or_drop("has_price", "price IS NOT NULL")
def silver_orders():
    north = spark.read.table("bronze.north_orders")
    south = spark.read.table("bronze.south_orders")
    return (
        north.unionByName(south)
        .withColumn("price", expr("try_cast(price AS DECIMAL(10,2))"))
        .dropDuplicates(["order_id"])
    )
```

```sql
CREATE MATERIALIZED VIEW gold.town_sales
TRIGGER ON UPDATE AS
SELECT town, count(DISTINCT order_id) AS orders, count(ore) AS crates
FROM silver.orders
LEFT JOIN bronze.customers USING (customer),
  LATERAL explode_outer(ores) AS t(ore)
GROUP BY town;
```


## Not in this level: tuning

The brief says "all of the above", but this design leaves out level 5. Partitions and broadcast joins change how long a run takes, not which rows arrive. Here they would be one more setting that has nothing to do with the others. Adding them would also need a second clock on an already full board.

## Does it fit the Builder engine?

Mostly. Unions, joins, conversions, repeats, lists, summaries, crystals, stars and saved progress work as they are. What was added:

- **Rules:** `src/medallion.ts`, without Phaser. It runs the silver gate, finds the reason behind each wrong order, and writes the code in Python and SQL.
- **A longer road.** Up to 5 plots have three tiles between them. With 6 or 7 there are two.
- **Fixed plots.** The silver gate and the gold desk can't be moved, like the gates of a side road.
- **A table keeps its first day.** Tomorrow's run shows today's gold for it.
- **Smaller controls**, so the board keeps its size at 1280×720.

The castle on the path (`store`) is the boss's building. No new art is planned.

## Simplifications to know about

- The credits are invented, as in the other levels.
- The mines replace their lists every night, so gold shows one day. A real pipeline would usually keep every day and add a date.
- `dropDuplicates` doesn't say which repeat it keeps. That is safe here, because repeats mean the same order.
- Silver is a materialized view and not a streaming table, because its sources are replaced and not extended.

## Checked (30 December 2026)

In the Databricks docs:

- [Expectations in Python](https://docs.databricks.com/aws/en/ldp/developer/ldp-python-ref-expectations): they work on materialized views, and `expect_or_drop` drops and counts.
- [Materialized views in Python](https://docs.databricks.com/aws/en/ldp/developer/ldp-python-ref-materialized-view): the decorator and its `name`.
- [Incremental refresh](https://docs.databricks.com/aws/en/ldp/incremental-refresh): the result equals a full recompute, also when the source is overwritten.
- [TRIGGER ON UPDATE](https://docs.databricks.com/aws/en/sql/mv-st/schedule-refreshes#trigger-on-update): refreshes the gold object when silver changes. The source may be a materialized view.
- [count](https://docs.databricks.com/aws/en/sql/language-manual/functions/count): `count(*)` includes NULLs, `count(expr)` and `DISTINCT` skip them.

In local open-source Spark 4.1.4, with both days' data: the three winning orders, `distinct` before `try_cast`, plain `explode`, and the prediction all gave the numbers on this page.

**Not run on Databricks:** the pipeline as a whole, with its rule and materialized views.

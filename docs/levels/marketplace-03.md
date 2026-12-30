# Marketplace level 3: columns, rows and structures

Status: published. It borrows the buildings of levels 1 and 2. **This page contains the solution.**

## Learning goal

Exploding a list changes what one row means: from one crate to one item. `explode` loses crates with nothing to explode, and `explode_outer` keeps them. After exploding, a row filter can remove a crate completely, so clean the list first.

## Round 1: repair

Opens ready-made and wrong, with four plots filled:

**Rename `crate` to `crate_id`** → **Split items into a list** → **explode** → **Drop the `items` column**

`explode_outer` waits in the tray.

Goal shown on screen:
- One row per item, with the columns `crate_id` and `item`.
- "The toll keeper counts crates, so every crate needs at least one row. An empty crate has an empty `item`."

| crate | items (text) | Opening pipeline | Fixed pipeline |
|---|---|---|---|
| 1 | iron,coal | 2 rows | 2 rows |
| 2 | NULL | **lost** | 1 row, item empty |
| 3 | tin | 1 row | 1 row |
| 4 | gold,silver,tin | 3 rows | 3 rows |

The player swaps `explode` for `explode_outer`. 4 of 206 builds win: the rename can go anywhere. Round 1 earns no star.

## Round 2: build (decides the stars)

Five empty plots and seven stations. Each station can be used once, and plots can stay empty.

Goal shown on screen:
- One row per item, with the columns `crate_id`, `town` and `item`.
- Straw is packing, not an item. It must not arrive.
- Every crate keeps at least one row, even if nothing is left inside it.

| Today | town | items | Silver |
|---|---|---|---|
| 301 | Ashford | iron,coal | iron, coal |
| 302 | Brim | tin,straw | tin |
| 303 | Cray | NULL | one row, item empty |
| 304 | Ashford | gold | gold |
| 305 | Brim | straw,lead,iron | lead, iron |

| Tomorrow | town | items | Silver |
|---|---|---|---|
| 401 | Cray | coal,straw,tin | coal, tin |
| 402 | Ashford | **straw** | one row, item empty |
| 403 | Brim | NULL | one row, item empty |
| 404 | Brim | iron | iron |
| 405 | Ashford | salt,lead | salt, lead |

Expected: 7 rows today, 7 tomorrow.

### Stations

Each costs 2 credits. None shuffles data. Budget: 8 credits.

| Station | Code | Why it is there |
|---|---|---|
| Split items into a list | `.withColumn("items", split("items", ","))` | needed |
| Take straw out of the list | `.withColumn("items", array_remove("items", "straw"))` | needed, between the split and the explode |
| One row per item, keep empty crates | `.withColumn("item", explode_outer("items"))` | needed |
| Drop the `items` column | `.drop("items")` | needed, after the explode |
| One row per item | `.withColumn("item", explode("items"))` | loses crates with nothing inside |
| Keep item <> 'straw' | `.filter("item <> 'straw'")` | also drops the empty crates, because a comparison with NULL is not true |
| Keep item <> 'straw' or empty | `.filter("item IS NULL OR item <> 'straw'")` | works today only. Crate 402's one row is straw, so the crate vanishes |

The only build within budget is split, remove straw, `explode_outer`, drop.

### Stars

1. Correct today and tomorrow.
2. Within 8 credits, so no redundant filter.
3. Correct prediction without hints: "In your winning pipeline, change `explode_outer` to `explode`. Which crates are missing tomorrow?"
   - None.
   - Only 403, which came with no list.
   - Only 402, which held nothing but straw.
   - **Both 402 and 403.**

### Hints

1. After the explode, click a crate that held one thing. How many rows does it have left to lose?
2. A row filter works on items, not on crates. Can you remove the straw while a crate is still one row?
3. Split, take the straw out of the list, then explode in the way that keeps empty crates.

## Winning without understanding

| Shortcut | What stops it |
|---|---|
| Copy round 1's answer | Straw arrives |
| Use `explode` | Crate 303 is lost today |
| Filter `item <> 'straw'` | Crate 303 is lost today, the NULL lesson of level 1 again |
| Filter `item IS NULL OR item <> 'straw'` | Passes today. Tomorrow crate 402 is lost |
| Place stations at random | 3 of 3,620 builds win (0.1%). 1 fits the budget |

8 builds pass today and 5 of those fail tomorrow.

Remaining weaknesses:
- This is the strictest level so far. The hints have to carry players who get stuck, so watch this one with the people who test it.
- Two of the three winning builds only add a harmless filter, so most players who win also get the second star.

## Recap

`explode` makes one row per element and no row for an empty or missing list. `explode_outer` makes one row with NULL instead. After it, one row is one item, so filters no longer see whole crates.

Also worth knowing: `drop` and `withColumnRenamed` do nothing, without an error, when the column does not exist. A typo passes silently.

Exercise for Free Edition: build three crates (a full one, an empty list, a NULL list) and compare the row counts of `explode` and `explode_outer`.

## What the engine needed

- New operations: rename, split, `array_remove`, `explode`, `explode_outer`, drop column, and a filter that also keeps empty values.
- A list type for columns, and a way to show a list on a crystal.
- One crystal becoming several. This shares level 2's new crystal identity.
- Columns that appear, disappear or change name during the run, and a silver gate that refuses extra or missing columns.
- **Errors before any row moves.** Dropping `items` too early, or exploding text, makes Spark refuse the whole pipeline. The station should show the error and no crystal should leave the mine.
- A fifth plot. The road formula has room for it on the 10×10 board, but the labels at the edges need checking on screen.

## Checked in the Databricks docs (29 December 2026)

- [SQL `explode`](https://docs.databricks.com/aws/en/sql/language-manual/functions/explode) gives no row for a NULL list. The page does not mention empty lists.
- [PySpark `explode_outer`](https://docs.databricks.com/aws/en/pyspark/reference/functions/explode_outer) gives a NULL row when the list is null or empty, "unlike explode".
- [`array_remove`](https://docs.databricks.com/aws/en/sql/language-manual/functions/array_remove) removes every matching element.
- [`drop`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/drop) and [`withColumnRenamed`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/withColumnRenamed) do nothing if the column is missing.

The docs do not directly confirm two behaviours. Apache Spark 4.1.4 with ANSI mode on (not Databricks) showed both:
- `array_remove` on a list with only straw gives an empty list, and on a NULL list gives NULL.
- Exploding text, or using a dropped column, fails with `DATATYPE_MISMATCH` and `UNRESOLVED_COLUMN`.

The same run tried every build in both rounds. Tomorrow's shipment was run for the builds that passed today and for the shortcuts above. The counts on this page come from it.

After building, the PySpark the game writes was run for all 3,826 builds on every shipment (7,446 runs). Rows, column order, types and error codes were all the same as in the game.

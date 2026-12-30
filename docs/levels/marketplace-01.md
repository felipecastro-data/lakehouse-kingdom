# Marketplace level 1: clean bronze into silver

Status: approved and built. The engine came in Phase 1, and the stars, prediction question, hints and recap in Phase 2. **This page contains the solution.**

## Learning goal

Convert text to a type first, then check for nulls, because a failed `try_cast` creates new nulls. Remove only the nulls the business rule forbids.

## Round 1: repair (teaches the controls)

Opens ready-made and wrong: **Drop rows with no price**, then **try_cast price to DECIMAL**. The first click is Run.

| order_id | ore | price (text) | Opening pipeline | Fixed pipeline |
|---|---|---|---|---|
| 1 | iron | 12.50 | silver | silver |
| 2 | copper | NULL | dropped | dropped |
| 3 | silver | unknown | **reaches silver as NULL** | dropped |
| 4 | coal | 3.00 | silver | silver |
| 5 | tin | 7.25 | silver | silver |
| 6 | gold | 90.00 | silver | silver |

The run marks crystal 3 as cracked at the try_cast station and refuses it at the silver gate. The player drags the filter after the cast.

Round 1 has only two orders, so it can be guessed. It earns no star.

## Round 2: build (decides the stars)

Four empty plots and seven stations. Each station can be used once, and plots can stay empty.

Goal shown on screen:
- `price` is DECIMAL(10,2) and never empty.
- `weight_kg` is INT, or empty if not weighed yet.
- No valid order is lost, and no price is invented.
- "Tomorrow's clerk writes missing values differently."

| Today | ore | price | weight_kg | Silver |
|---|---|---|---|---|
| 101 | iron | 12.50 | 40 | keep |
| 102 | copper | 8.00 | NULL | keep, weight empty |
| 103 | silver | unknown | 12 | drop |
| 104 | coal | 3.00 | 200 | keep |
| 105 | tin | NULL | 35 | drop |
| 106 | gold | 90.00 | 2 | keep |
| 107 | iron | 12.75 | 38 | keep |
| 108 | lead | 5.40 | unknown | keep, weight empty |
| 109 | coal | 3.10 | 180 | keep |
| 110 | tin | NULL | NULL | drop |

| Tomorrow | ore | price | weight_kg | Silver |
|---|---|---|---|---|
| 201 | iron | 12.60 | 41 | keep |
| 202 | copper | n/a | 90 | drop |
| 203 | silver | 55.00 | n/a | keep, weight empty |
| 204 | coal | TBD | 150 | drop |
| 205 | tin | 7.20 | NULL | keep, weight empty |
| 206 | gold | ask Tom | 3 | drop |
| 207 | salt | NULL | 25 | drop |
| 208 | lead | 5.50 | 33 | keep |

Expected: 7 rows today, 4 tomorrow.

### Stations

Each costs 2 credits. None shuffles data. Budget: 6 credits.

| Station | Code | Why it is there |
|---|---|---|
| try_cast price | `try_cast(price AS DECIMAL(10,2))` | needed |
| try_cast weight | `try_cast(weight_kg AS INT)` | needed |
| Drop rows with no price | `price IS NOT NULL` | needed, after the price cast |
| cast price | `cast(price AS DECIMAL(10,2))` | stops the run on the first bad price |
| Drop rows with any null | `na.drop()` | loses 102 and 108, which are valid |
| Keep price <> 'unknown' | `price <> 'unknown'` | works today only. On a price already converted, it stops the run |
| Fill empty price with 0 | `fillna({"price": 0})` | invents prices |

### Stars

1. Correct today and tomorrow.
2. Within 6 credits, so no redundant station.
3. Correct prediction without hints: "In your winning pipeline, change the **weight** station from `try_cast` to plain `cast`. What happens tomorrow?"
   - Only the weight of order 203 becomes empty.
   - Order 203 is dropped and the rest arrive.
   - Every order arrives, with "n/a" kept as text.
   - **The run stops and no rows reach silver.**

### Hints

1. Silver wants two columns as numbers. What does each station do with a value it can't convert?
2. `try_cast` turns bad text into NULL. Where must the check for an empty price stand to catch those too? And may weight be empty?
3. Convert price and weight with `try_cast`, then drop only the rows with no price.

## Winning without understanding

| Shortcut | What stops it |
|---|---|
| Copy round 1's answer | Weight is still text, so the silver gate refuses it |
| Drop every null | Valid unweighed orders 102 and 108 are lost |
| Filter out the word "unknown" | Passes today, fails tomorrow |
| Fill gaps with 0 | Orders 103, 105 and 110 arrive with invented prices |
| Place stations at random | 19 of 1,100 builds win (1.7%, target under 5%). Only 3 also fit the budget |

69 builds pass today and 50 of those fail tomorrow, so tomorrow's shipment does real work. The level checker test repeats these counts.

Remaining weakness: retries are free, so a patient player can still use trial and error. The prediction is the guard for that.

## Checked in the Databricks docs (29 December 2026)

- [`try_cast`](https://docs.databricks.com/aws/en/sql/language-manual/functions/try_cast) returns NULL for a badly formed value.
- Plain `cast` raises `CAST_INVALID_INPUT` under [ANSI mode](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-ansi-compliance), the default from Runtime 17.0. With ANSI off it returns NULL. The game assumes ANSI on and must say so. The [`cast` page](https://docs.databricks.com/aws/en/sql/language-manual/functions/cast) contradicts itself: one warning still says bad values become NULL.
- [A comparison with NULL is not true](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-null-semantics), so `price <> 'unknown'` also drops empty prices.

The docs do not directly confirm two behaviours, so they were run in Apache Spark 4.1.4 with ANSI mode on (not on Databricks itself):
- `price <> 'unknown'` on a DECIMAL column raises `CAST_INVALID_INPUT`.
- `na.fill({"price": 0})` on a text column writes "0".

The same check ran all 1,100 builds on both shipments. All 2,200 results matched the game: rows, types and failed runs.

Empty strings are left out of the data because the pages checked do not say how they convert.

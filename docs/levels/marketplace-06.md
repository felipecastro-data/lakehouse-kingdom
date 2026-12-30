# Marketplace level 6: gold objects

Status: built and published. **This page contains the solution.**

## Learning goal

Choose the gold object from what its reader needs. Must it be right this second, is it read all day, does its source forget, or must it never change? No single object fits every reader.

Exam objective: "Understand the difference between, and how to build, Gold layer objects such as materialized views, views, streaming tables, and tables for BI and analytics teams in Unity Catalog."

## How it plays

- **Counters instead of a pipeline.** Silver is on the left and each customer has a counter on the right. Every counter has one setting: the object behind it. The query is given.
- **The day has a clock.** New rows arrive, the bell rings, and customers ask. The bell is the hourly refresh (`SCHEDULE EVERY 1 HOUR`) of materialized views and streaming tables.
- **Tomorrow continues from today.** The same objects stay in place, with what they already stored.
- **One crystal is one row again.** Crystals wait on a counter that stores its result. A view's counter is empty, and crystals run from silver for every question.

What each object does in the level:

| Object | When it computes | What it sees |
|---|---|---|
| View | on every question | the source as it is now |
| Materialized view | at the opening, then at every bell | the whole source at the last bell |
| Streaming table | at the opening, then at every bell | only the rows added since the last bell. It fails if a row it reads as a stream was changed |
| Table (`CREATE TABLE … AS SELECT`) | once, at the opening | the source at the opening. Nobody rebuilds it |

## Round 1: repair

Two counters, and only two objects to choose from: view and materialized view. It opens with a **materialized view for both**. The first click is Run.

- **Gate guard:** "Which orders are in the yard right now?"
- **Score board:** "How many crates of each ore, as of the last bell?"

An order arrives after the bell. The guard's list misses it, and the board shows that crystal still waiting in silver. The fix is a view for the guard.

2 of the 4 builds win, because two views are also correct. Round 1 can be guessed, so it earns no star. The price of a view comes in round 2.

## Round 2: build (decides the stars)

Five counters, four objects, nothing chosen at the start. An object can be used more than once, and the intro says so.

| Customer | What they need | Reads | Questions a day |
|---|---|---|---|
| Gate guard | every order, up to this second | `silver.orders` | 5 |
| Score board | crates per ore, as of the last bell | `silver.orders` | 60 |
| Delivery board | every delivery with the customer's **current** town, as of the last bell | `silver.deliveries`, `silver.customers` | 40 |
| Weighbridge log | every scroll ever received, as of the last bell | scroll files in a volume | 5 |
| Royal auditor | last month's orders, exactly as they were when the book was closed this morning | `silver.orders` | 5 |

| | Before the bell | After the bell |
|---|---|---|
| Today | order 4, delivery 73 and scroll C arrive | order 5 arrives, then the guard asks |
| Tomorrow | order 2, from last month, is **corrected** from 4 to 9 crates. Mara **moves** from Ashford to Dunmoor. The old scroll files are **swept away**. Order 6, delivery 74 and scroll D arrive | order 7 arrives, then the guard asks |

Last month is May in the data, and this month is June. The goals shown on screen name all three of tomorrow's events. They do not say which counters are affected.

| Opening data | Rows |
|---|---|
| Orders | 1 iron 10 and 2 coal 4 (last month), 3 iron 6 (this month) |
| Deliveries | 71 Mara, 72 Odo |
| Customers | Mara in Ashford, Odo in Brim |
| Scrolls | A, B |

Later rows: order 4 tin 5, order 5 coal 7, order 6 iron 3, order 7 salt 8.

### What each choice does

Each cell is today / tomorrow.

| | View | Materialized view | Streaming table | Table |
|---|---|---|---|---|
| Gate guard | **right / right** | misses order 5 / misses 7 | misses 5 / refresh fails | misses 4 and 5 / worse |
| Score board | right / right, 12 credits | **right / right** | right / **refresh fails**: order 2 was changed | misses tin / worse |
| Delivery board | right / right, 8 credits | **right / right** | right / **still shows Ashford** for deliveries 71 and 73 | misses 73 / worse |
| Weighbridge log | right / **only scroll D** | right / **only scroll D** | **right / right** | misses C / misses C and D |
| Royal auditor | right / **shows 9 crates** | right / **shows 9 crates** | right / **refresh fails** | **right / right** |

The correction of order 2 has to reach the score board and must not reach the auditor.

### Credits

Invented, and the briefing says so. Budget: 10.

| Object | Credits for two days |
|---|---|
| View | 1 for every 5 daily questions: guard 1, score board 12, delivery board 8 |
| Materialized view | 3 |
| Streaming table | 2 |
| Table | 1 |

The winner within budget costs exactly 10: view, materialized view, materialized view, streaming table, table.

### Stars

1. Every answer is right today and tomorrow.
2. Within 10 credits, so the two busy boards can't be views.
3. Correct prediction without hints: "Take the winning build. Now make the **delivery board** a streaming table that joins `silver.customers`. What does it show tomorrow?"
   - The refresh fails, because a customer was changed.
   - Every delivery with the right town.
   - **Deliveries 71 and 73 with Mara's old town, and no error.**
   - Only delivery 74.

### Hints

1. Go through tomorrow's three events. Which counters read something that changed, and which of them should notice?
2. Who needs an answer newer than the last bell? Whose source forgets? Who needs an answer that never changes?
3. View for the guard, materialized views for the two busy boards, a streaming table for the log and a table for the auditor.

## Winning without understanding

Counted by the level checker, in `src/marketplace-06.test.ts`.

| Shortcut | What stops it |
|---|---|
| A view for everyone | Right today. Tomorrow the log loses its scrolls and the auditor's book changes |
| A materialized view for everyone | The guard misses an order today. Tomorrow it also fails the log and the auditor |
| A streaming table for everyone | Fails the guard today and four of the five counters tomorrow |
| A table for everyone | Only the auditor is right |
| Use each object at least once | 3 of 240 builds win (1.3%) |
| Copy round 1's answer for the guard and the score board | 2 of the 64 builds that are left win (3.1%) |
| Choose at random | 4 of 1,024 builds win (0.4%). 1 fits the budget |

108 builds pass today, and 104 of those fail tomorrow.

**Main weakness:** counters don't affect each other, so the player can fix them one at a time from the failure messages. Each counter has only four options. Three things limit this: the reason for each failure is shown in the data, the budget needs a second look, and the prediction asks about a failure that gives no error.

## Recap

A view stores only the query, so it is always current, and every question pays for the work. A materialized view stores the result and brings it up to date at each refresh, including changed and deleted rows. A streaming table handles each new row once, so it keeps what its source forgets, but it does not go back when a joined table changes. A table changes only when someone writes to it.

```sql
CREATE VIEW gold.yard AS SELECT order_id, ore FROM silver.orders;

CREATE MATERIALIZED VIEW gold.crates_per_ore SCHEDULE EVERY 1 HOUR
AS SELECT ore, sum(crates) AS crates FROM silver.orders GROUP BY ore;

CREATE OR REFRESH STREAMING TABLE gold.weigh_log SCHEDULE EVERY 1 HOUR
AS SELECT * FROM STREAM read_files('/Volumes/kingdom/landing/scrolls', format => 'json');

CREATE TABLE gold.closed_book
AS SELECT order_id, crates FROM silver.orders WHERE month = 'May';
```

Also worth saying in the recap:
- A materialized view is refreshed incrementally when Databricks can and finds it cheaper, and only on serverless. Otherwise it is computed again in full. The result is the same.
- `TRIGGER ON UPDATE` refreshes when the source changes, at most once a minute.
- A stream can skip changed rows with `skipChangeCommits`, or apply them with `AUTO CDC`.

Exercise for Free Edition: create the four objects on a small table, then insert a row, update a row, refresh, and compare. Free Edition runs one pipeline of each type at a time, so refresh them one after the other.

## Does it fit the Builder engine?

Partly. The board, clock and rules are new. The station settings, level checker, stars, prediction, recap, code panel and saved progress work as they are: a build is one text per counter, such as `guard:view`. What was added:

- **Rules:** `src/gold.ts`, without Phaser. It replays the day's events and returns every step, with what each counter answered and why.
- **Board:** short side-by-side roads from silver to each counter, in place of one long road. Counters that read the same table share a road until it branches.
- **Clock:** the bell, the questions, and crystals that change or disappear in silver.
- **Issues:** out of date, refresh failed, lost with its source, and changed after closing. Each names the rows.

The level borrows its buildings from earlier levels.

## Simplifications to know about

- The weighbridge log goes straight from files to gold. In a real medallion design a bronze streaming table would do this. It is here because a source that forgets is the clearest reason for a streaming table.
- The clock has one bell a day on screen, although the code says every hour.
- A view that is asked often is not always slower or more expensive in reality: Databricks can reuse cached results while the source has not changed.
- "The table is never rebuilt" is a choice of this level. A job could rebuild it.

## Checked in the Databricks docs (29 December 2026)

- [Tables and views](https://docs.databricks.com/aws/en/data-engineering/tables-views): what each object stores.
- [When to use each one](https://docs.databricks.com/aws/en/ldp/concepts/index#when-to-use-views-mvs-and-sts): materialized views for results read by many, for aggregations and joins, and for sources with updates and deletes. Streaming tables for sources that only grow.
- [Streaming tables](https://docs.databricks.com/aws/en/ldp/concepts/streaming-tables): each row is handled once, and joins do not recompute when a dimension changes.
- [Stream-static joins](https://docs.databricks.com/aws/en/ldp/transform#stream-static-join): earlier results stay as they were until a full refresh.
- [Changes in a stream's source](https://docs.databricks.com/aws/en/structured-streaming/delta-lake#stream-source): an update or delete makes the stream fail.
- [Incremental refresh](https://docs.databricks.com/aws/en/ldp/incremental-refresh): the result equals a full batch query. Use a streaming table when the source does not keep its history.
- [Schedules](https://docs.databricks.com/aws/en/sql/mv-st/schedule-refreshes): `SCHEDULE EVERY`, `TRIGGER ON UPDATE` and the 1-minute minimum.
- [Free Edition limits](https://docs.databricks.com/aws/en/getting-started/free-edition-limitations): one active pipeline per type.

Two pages seem to disagree with others:
- The "when to use" page says views only work inside their own pipeline. That is about views in a pipeline's code. [Unity Catalog views](https://docs.databricks.com/aws/en/views/), used here, can be read from anywhere.
- One page says a streaming table can [aggregate incrementally](https://docs.databricks.com/aws/en/ldp/transform#aggregation), another that it [needs a watermark](https://docs.databricks.com/aws/en/ldp/stateful-processing) for that. In the level, the score board's streaming table works today and fails tomorrow for a different reason, so either reading fits.

**Not run on Databricks.** Two results follow from the docs but are not stated there for this exact case: a materialized view over `read_files` loses the rows of deleted files at its next refresh, and a streaming table keeps its old rows after a failed refresh. The SQL above has not been run either. The Free Edition exercise can confirm all of it before or after building.

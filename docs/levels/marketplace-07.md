# Marketplace level 7: data quality rules

Status: built and published. **This page contains the solution.**

## Learning goal

Write a rule that describes a **good** row, then choose what a bad row deserves: keep and count it, drop it, or stop the whole update. Stopping for a small mistake costs a day of good orders. Dropping a row that signals a bigger problem lets the rest of a bad delivery in.

Exam objective: "Apply data quality checks and validation rules to ensure reliable Silver and Gold datasets." The guide names no tool. This level uses pipeline expectations.

## How it plays

- **One gate, several inspectors.** Orders travel from bronze to `silver.orders`. Each inspector at the gate holds one rule.
- **A rule has two settings:** the condition and the action.
- **The rows enter silver together, after the last inspector.** If a rule stops the update, the other rows stay on the road and silver keeps what it had.
- **The steward's report** hangs beside the gate. It shows how many rows broke each rule, as the pipeline's event log does.

| Action, as shown | The bad row | The other rows | Report | Credits |
|---|---|---|---|---|
| `EXPECT` | enters | enter | counted | 1 |
| `ON VIOLATION DROP ROW` | dropped | enter | counted | 1 |
| `ON VIOLATION FAIL UPDATE` | stops the update | **none enter** | nothing | 1 |
| `WHERE` in the query | dropped | enter | **nothing** | 1 |
| Quarantine table | set aside in its own table | enter | counted | 3 |

`EXPECT` alone shows no hint on screen that it keeps bad rows. That is the first thing to find out.

## Round 1: repair

Two rules with fixed conditions and three actions: `EXPECT`, `DROP ROW` and `FAIL UPDATE`. It opens with **FAIL UPDATE on both**, and the first click is Run.

- "An order without a customer can't be delivered to anyone. Keep it out." Rule: `customer IS NOT NULL`.
- "An order without a town is still a good order. The customer collects it. Count how many there are." Rule: `town IS NOT NULL`.

| order_id | customer | town | Opening | Fixed |
|---|---|---|---|---|
| 1 | Mara | Ashford | held back | silver |
| 2 | NULL | Brim | **stops the update** | dropped |
| 3 | Odo | NULL | **stops the update** | silver, counted |
| 4 | Petra | Ashford | held back | silver |

Four orders arrive, two have a small fault, and silver gets nothing. The fix is `DROP ROW` for the customer and `EXPECT` for the town. 1 of 9 builds wins, so it can be guessed and earns no star.

## Round 2: build (decides the stars)

Four rules, nothing chosen at the start. The round has **three** days, because a stopped day can't test the other rules. The intro says so.

Goals shown on screen:

1. "An order needs at least one crate. The buyers must never see the others, and the steward wants to know how many there were."
2. "An order without a price still ships, and the bill is settled later. The steward wants the number of unpriced orders. Gifts have no price, and that is fine."
3. "We trade iron, coal and tin. Merchants may bring a new ore at any time, and it is welcome. The steward wants to know how many orders had one."
4. "Every order carries the crown's seal. One forged seal means the cart was opened on the road, and nothing on it can be trusted until someone has looked."

| Rule | Right condition | Wrong conditions | Right action |
|---|---|---|---|
| Crates | `crates > 0` | `crates <= 0`, `crates BETWEEN 1 AND 50` | DROP ROW |
| Price | `price > 0 OR kind = 'gift'` | `price > 0`, `price = 0 AND kind <> 'gift'` | EXPECT |
| Ore | `ore IN ('iron', 'coal', 'tin')` | `ore NOT IN (…)`, `ore IS NOT NULL` | EXPECT |
| Seal | `seal = 'crown'` | `seal <> 'crown'`, `seal IS NOT NULL` | FAIL UPDATE |

Each rule has one wrong condition that describes the **bad** rows. That is the classic mistake: a rule that says what is forbidden, although `EXPECT` wants what is allowed.

### Data

| Today | ore | kind | crates | price | seal | Silver |
|---|---|---|---|---|---|---|
| 501 | iron | sale | 10 | 12.50 | crown | yes |
| 502 | coal | sale | **0** | 3.00 | crown | dropped |
| 503 | tin | sale | 5 | **0.00** | crown | yes, counted |
| 504 | coal | sale | 8 | 3.00 | crown | yes |
| 505 | iron | sale | 20 | 12.50 | crown | yes |

| Tomorrow | ore | kind | crates | price | seal | Silver |
|---|---|---|---|---|---|---|
| 601 | iron | sale | **80** | 12.50 | crown | yes: large, but valid |
| 602 | **salt** | sale | 6 | 4.00 | crown | yes, counted |
| 603 | tin | **gift** | 3 | 0.00 | crown | yes, not counted |
| 604 | coal | sale | **-2** | 3.00 | crown | dropped |
| 605 | coal | sale | 4 | **0.00** | crown | yes, counted |
| 606 | iron | sale | 9 | 12.50 | crown | yes |

| The third day | ore | kind | crates | price | seal | Silver |
|---|---|---|---|---|---|---|
| 701 | iron | sale | 12 | 12.50 | crown | held back |
| 702 | coal | sale | 7 | 3.00 | **fox** | stops the update |
| 703 | tin | sale | **0** | 7.00 | crown | held back |
| 704 | iron | sale | 4 | 12.50 | crown | held back |

On the third day the correct result is a **stopped** run: silver unchanged and the alarm raised. The screen must show this as success.

No row breaks two rules, because the docs don't say in which order the actions apply. No checked column is ever NULL in round 2, because the docs don't say how a rule that evaluates to NULL counts.

### What each action does

The other three rules are right, and so is the condition. Each cell is today / tomorrow / the third day.

| | Crates | Price | Ore | Seal |
|---|---|---|---|---|
| `EXPECT` | 502 enters / 604 enters / right | **right** | **right** | right / right / the opened cart enters |
| `DROP ROW` | **right** | loses 503 / 605 / right | right / **loses 602** / right | right / right / **701 and 704 enter** |
| `FAIL UPDATE` | stops / stops / right | stops / stops / right | right / **stops** / right | **right** |
| `WHERE` | no count / no count / right | loses 503, no count / loses 605, no count / right | no count / loses 602, no count / right | right / right / 701 and 704 enter |
| Quarantine | right, 3 credits | loses 503 / 605 / right | right / loses 602 / right | right / right / 701 and 704 enter |

### Stars

1. The right rows, report and alarm on all three days.
2. Within 4 credits. Quarantine for the crates is also correct, but it stores the rows in a table nobody asked for.
3. Correct prediction without hints: "Take the winning build. Now change the **seal** rule from FAIL UPDATE to DROP ROW. What happens on the third day?"
   - The update still stops.
   - **Orders 701 and 704 enter silver, and nothing raises an alarm.**
   - Orders 701, 703 and 704 enter silver.
   - Nothing enters silver, but the run succeeds.

### Hints

1. Read each rule aloud as "a good order has…". Does it still make sense?
2. For each rule, ask what one bad row says about the others. Is it one bad order, a good order with something missing, or a bad cart?
3. Drop orders without crates, only count unpriced orders and new ores, and stop the update for a forged seal.

## Winning without understanding

Counted by the level checker, in `src/marketplace-07.test.ts`, and with a prototype.

| Shortcut | What stops it |
|---|---|
| FAIL UPDATE for everything | Today stops because of one empty order |
| DROP ROW for everything | Loses order 503 today, 602 and 605 tomorrow |
| EXPECT for everything | Order 502 reaches silver today |
| WHERE or quarantine for everything | Loses order 503 today |
| Right conditions, random actions | 2 of 625 builds win (0.3%) |
| Right actions, random conditions | 1 of 81 builds wins (1.2%) |
| Choose at random | 2 of 50,625 builds win. 1 fits the budget |

704 builds pass today, 22 of those also pass tomorrow, and 2 pass all three days.

**Main weakness:** as in level 6, the player can fix the rules one at a time from the failure messages. The goals also come close to naming the action. Three things limit this:
- The options are shown as SQL, and `EXPECT` and `WHERE` don't say what they do with a bad row or the report.
- A FAIL UPDATE that is too strict hides the results of every other rule.
- Four of the eight wrong conditions pass today and fail later. So do seven wrong actions, all on the ore and seal rules.

## Recap

An expectation describes a good row. Without an action it keeps bad rows and counts them. DROP ROW removes and counts them. FAIL UPDATE rolls the update back, so nothing from that run is written.

```sql
CREATE OR REFRESH STREAMING TABLE silver.orders (
  CONSTRAINT has_crates  EXPECT (crates > 0) ON VIOLATION DROP ROW,
  CONSTRAINT has_price   EXPECT (price > 0 OR kind = 'gift'),
  CONSTRAINT known_ore   EXPECT (ore IN ('iron', 'coal', 'tin')),
  CONSTRAINT crown_seal  EXPECT (seal = 'crown') ON VIOLATION FAIL UPDATE
) AS SELECT * FROM STREAM bronze.orders;
```

Also worth saying in the recap:
- In Python: `@dp.expect`, `@dp.expect_or_drop` and `@dp.expect_or_fail`.
- FAIL UPDATE stops only this flow in a triggered pipeline. Other flows go on. It needs a person before the next run, and it records no counts.
- An expectation sees one row at a time. To find duplicates or missing rows, count them in a separate validation table and put the expectation there.
- Quarantine is not an action. It is a pattern: flag the rows, store them all, and read the good and bad ones through two views. Use it when someone will repair the rows.
- Outside pipelines, Delta tables have `NOT NULL` and `CHECK` constraints, which reject the whole write.

Exercise for Free Edition: create this table in a pipeline from a few rows, run it, and look at the Expectations tab. Then add a forged seal and run it again.

## Does it fit the Builder engine?

Mostly. Stations with settings, the level checker, stars, prediction, code panel and saved progress work as they are: a build is one text per rule, such as `crates:positive,drop`. What was added:

- **Rules:** `src/quality.ts`, without Phaser. It checks the cart, then writes all of it or nothing. The SQL on screen is made from the same condition that runs.
- **Expected result:** a shipment can expect a stopped run, and a report with counts.
- **Board:** the steward's report. Existing buildings are reused, and quarantined rows stay on top of a storehouse.
- **Messages:** the texts now allow a third day.

## Simplifications to know about

- The screen shows the inspectors one after another. In reality all rules of a table are checked in the same pass, and the level counts that way too. When a row breaks both a DROP ROW and a FAIL UPDATE rule, the level lets the stop win. The docs don't settle this, and it never decides whether a build wins.
- The credits are invented. The quarantine's 3 credits stand for storing the rows an extra time.
- A dropped order is still in bronze, so it is never really lost. Nothing marks it there, though.
- Each day is a new delivery. After the third day, the same rows would stop the next run too, until someone fixes the data or the pipeline.

## Checked in the Databricks docs (30 December 2026)

- [Expectations](https://docs.databricks.com/aws/en/ldp/expectations): the three actions, the rollback, no metrics after a failure, and other flows going on in a triggered pipeline.
- [Advanced patterns](https://docs.databricks.com/aws/en/ldp/expectation-patterns): quarantine, validation tables, and "expectations enforce data quality, not orchestration".
- [CREATE STREAMING TABLE](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-ddl-create-streaming-table): the syntax. Without `ON VIOLATION`, a rule only warns. No subqueries or aggregates.
- [Event log](https://docs.databricks.com/aws/en/ldp/monitor-event-logs#data-quality-metrics): passed, failed and dropped records.
- [Constraints](https://docs.databricks.com/aws/en/tables/constraints): `NOT NULL` and `CHECK`.

**The docs disagree with themselves once.** The patterns page says its validation tables use `expect_or_fail`, and the Python examples do. The SQL versions leave out `ON VIOLATION FAIL UPDATE`, so by the syntax page they would only warn.

**Not run on Databricks.** The SQL above follows the documented syntax.

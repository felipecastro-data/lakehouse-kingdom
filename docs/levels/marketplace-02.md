# Marketplace level 2: joins and unions

Status: approved and built, waiting for the owner's review. **This page contains the solution.**

## Learning goal

Choose a join by which unmatched rows must survive, and join on every column that identifies the other side. Stack tables by column name, not by position, and remember that a union keeps duplicates.

## What is new on the board

Roads can meet at a **gate**, and a gate has settings instead of a place. The player clicks a setting to change it.

- **Join gate:** type (inner, left, right, full, cross), which table is on the left, and the key columns. Cross has no key.
- **Union gate:** `union` or `unionByName`.

When a gate makes two crystals from one, the copies split in view and carry the same order number.

## Round 1: repair (teaches the join gate)

Two roads, orders and customers, meet at a join gate. It opens ready-made and wrong: **inner join on `customer_no`, orders on the left**. The first click is Run.

Goal shown on screen:
- Every order arrives exactly once.
- `customer_name` is the right customer, or empty if the customer is not registered.
- "Each town numbers its own customers."

| customers | town | customer_no | customer_name |
|---|---|---|---|
| | Ashford | 1 | Mara |
| | Ashford | 2 | Odo |
| | Brim | 1 | Petra |
| | Brim | 3 | Wen (never ordered) |

| order_id | town | customer_no | ore | Opening gate | Fixed gate |
|---|---|---|---|---|---|
| 1 | Ashford | 1 | iron | **twice: Mara and Petra** | Mara |
| 2 | Brim | 1 | coal | **twice: Mara and Petra** | Petra |
| 3 | Ashford | 2 | tin | Odo | Odo |
| 4 | Brim | 7 | gold | **lost** | name empty |
| 5 | Ashford | 1 | lead | **twice: Mara and Petra** | Mara |

The two mistakes look different, so they can be fixed one at a time: copies come from the missing key column, the lost order comes from the join type.

2 of the 26 settings win: orders on the left with a left join, or customers on the left with a right join. Both are correct and mean the same. Round 1 earns no star.

## Round 2: build (decides the stars)

Three roads: North mine, South mine and customers.

`North + South → union gate → plot 1 → join gate (with customers) → plot 2 → silver`

The gates start with no setting chosen, and Run waits until each has one. Each station can be used once, and plots can stay empty.

Goal shown on screen:
- Every order from both mines arrives exactly once, even if both mines report it.
- `customer_name` is the right customer, or empty if unknown.
- "Tomorrow a new customer registers, and the mines may report the same order."

South's table has its columns in another order. The sample data on screen shows it, but no text points it out.

| Today, North | order_id | town | customer_no | crates | Silver |
|---|---|---|---|---|---|
| | 101 | Ashford | 1 | 12 | Mara |
| | 102 | Brim | 3 | 5 | Petra |
| | 103 | Ashford | 2 | 8 | Odo |
| | 104 | Brim | 9 | 20 | name empty |

| Today, South | order_id | town | **crates** | **customer_no** | Silver |
|---|---|---|---|---|---|
| | 105 | Brim | 10 | 4 | Wen |
| | 106 | Ashford | 3 | 1 | Mara |
| | 107 | Cray | 6 | 8 | name empty |
| | 108 | Brim | 7 | 3 | Petra |

Customers today: Ashford 1 Mara, Ashford 2 Odo, Brim 3 Petra, Brim 4 Wen, Cray 5 Ilse (never orders). Tomorrow adds **Brim 1 Tove**.

| Tomorrow, North | order_id | town | customer_no | crates | Silver |
|---|---|---|---|---|---|
| | 201 | Ashford | 1 | 9 | Mara |
| | 202 | Brim | 1 | 4 | Tove |
| | 203 | Ashford | 2 | 15 | Odo |
| | 204 | Brim | NULL | 2 | name empty |

| Tomorrow, South | order_id | town | **crates** | **customer_no** | Silver |
|---|---|---|---|---|---|
| | 205 | Brim | 6 | 3 | Petra |
| | 203 | Ashford | 15 | 2 | the same order as North's, kept once |
| | 206 | Cray | 11 | 8 | name empty |
| | 207 | Ashford | 5 | 1 | Mara |

Expected: 8 rows today, 7 tomorrow.

### Stations and costs

Budget: 10 credits. Gates and stations that shuffle cost 4.

| Part | Code | Cost | Why it is there |
|---|---|---|---|
| Union gate | `north.unionByName(south)` or `north.union(south)` | 2 | `union` puts South's crates into `customer_no` without an error, because both are INT |
| Join gate | `o.join(c, <keys>, <type>).select("o.*", "c.customer_name")` | 4 | needed |
| Remove identical rows | `.distinct()` | 4 | needed tomorrow, before or after the join |
| Drop rows with any null | `.na.drop()` | 2 | loses orders with unknown customers |
| Drop rows with no order | `.filter("order_id IS NOT NULL")` | 2 | makes a full join correct, but over budget |

### Stars

1. Correct today and tomorrow.
2. Within 10 credits.
3. Correct prediction without hints: "This pipeline works. Now put **customers** on the left of the join and keep the type **left**. What happens tomorrow?" The game shows its own pipeline with orders on the left, so the question also fits players who won with a right join.
   - Nothing changes, because a left join keeps the rows of both tables.
   - Orders 204 and 206 are lost, and nothing else changes.
   - **Orders 204 and 206 are lost, and Wen and Ilse arrive as rows with no order.**
   - Every order is paired with every customer.

### Hints

1. Follow one of South's orders through the union gate. Look at `customer_no` before and after.
2. Which table must keep all its rows? And is `customer_no` enough to find one person?
3. Stack by name, remove identical rows, then keep every order in a join on `town` and `customer_no`.

## Winning without understanding

| Shortcut | What stops it |
|---|---|
| Copy round 1's answer into the join | South's numbers are still swapped, and tomorrow's double order arrives twice |
| Use `union`, because nothing fails | All four of South's orders are wrong today |
| Join on `customer_no` only | Passes today, when no two towns share a number. Tomorrow Tove makes orders 201, 202 and 207 arrive twice |
| Leave out `distinct` | Passes today. Tomorrow order 203 arrives twice |
| Drop every null | Loses 104 and 107 after the join. Before it, passes today and loses 204 tomorrow |
| Choose settings at random | 10 of 676 builds win (1.5%). 4 fit the budget |

52 builds pass today and 42 of those fail tomorrow.

Remaining weakness: a player may add `distinct` only because the goal says "exactly once". That is the right reason, so I accept it.

## Recap

A left join keeps every row of the left table and fills the gaps with NULL. A key that is not unique on the other side multiplies rows. PySpark `union` matches columns by position and keeps duplicates, like SQL `UNION ALL`. Plain SQL `UNION` removes them.

Exercise for Free Edition: create both small tables, run the join with each type and compare `count()`. Then swap two columns and compare `union` with `unionByName`.

## What the engine needs

- More than one input table, and a road layout where roads meet. The biggest new piece of this level.
- Gates with settings. The level checker must try the settings as well as the station orders.
- New operations: join, union, distinct.
- A crystal identity that is not the row's id, because one order can now be two crystals, or a row with no order.
- New issue types: "arrived more than once" and "a row with no order".
- Shipments that bring every input table, customers included.

## Not covered here

The exam objective also lists **broadcast join**. The brief puts it in level 5, because it changes speed and not the result.

## Checked in the Databricks docs (29 December 2026)

- [`union`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/union) resolves columns by position and does not remove duplicates. [`unionByName`](https://docs.databricks.com/aws/en/pyspark/reference/classes/dataframe/unionByName) resolves them by name.
- [SQL `UNION`](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-qry-select-setops) removes duplicates by default. `UNION ALL` keeps them.
- [Joins](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-qry-select-join): which side each type keeps. Without join criteria, every type becomes a cross join.
- [NULL never equals NULL in a join condition](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-null-semantics), so order 204 finds no customer.

Every setting and build in both rounds was run in Apache Spark 4.1.4 with ANSI mode on, not on Databricks. The PySpark that the game shows for each of the 702 builds gave the same rows and column types as the game, on every shipment. The level checker test repeats the counts on this page.

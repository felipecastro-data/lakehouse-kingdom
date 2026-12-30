# The Clock Tower: level designs

Working with Lakeflow Jobs, 16% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: When a wheel slips

- **Learning goal:** Control the flow of a job: retries, If/else, For each, Run if and repair runs.
- **Why guessing fails:** Retries alone make it worse: with an append they repeat rows. The default of Run if looks right on every good night.
- **Solution:** If a load fails: Retry 3 times, wait 2 minutes; A load writes by: Replacing the town's day; Twelve towns: For each, 6 at a time; Before the report: If/else: new rows > 0; Clean up runs if: All done. It costs 5 of 6 credits.
- **Checker:** 2 of 72 choices win, 1 within the budget. 30 more only survive the first day.
- **Sources:** [Run if conditions](https://docs.databricks.com/aws/en/jobs/run-if), [For each](https://docs.databricks.com/aws/en/jobs/for-each), [Repair a failed run](https://docs.databricks.com/aws/en/jobs/repair-job-failures)

## Level 2: The order of the wheels

- **Learning goal:** Choose task types and connect them in the right order, so that nothing starts too early or waits for no reason.
- **Why guessing fails:** A wrong dependency fails without an error: the totals simply use yesterday's data. The archive looks harmless wherever it stands, until the night is short.
- **Solution:** Refine starts after: Load files; Refine is a: Pipeline task; Totals start after: Refine; Totals are a: SQL query task; Dashboard after totals: Dashboard task; Archive starts after: Load files. It costs 4 of 5 credits.
- **Checker:** 2 of 96 choices win, 1 within the budget. 6 more only survive the first day.
- **Sources:** [Configure tasks](https://docs.databricks.com/aws/en/jobs/configure-task), [Control the flow of tasks](https://docs.databricks.com/aws/en/jobs/control-flow)

## Level 3: Who rings the bell?

- **Learning goal:** Set up the three triggers of a job: scheduled, file arrival and table update, with their waiting times and time zone.
- **Why guessing fails:** On a normal day in March a schedule in the local time zone and a fixed hour for the totals are right. The night the clocks change and a late team break them.
- **Solution:** Tax report at 02:30: In UTC, at the same moment; Load a delivery: When a file arrives; After the last change: Wait 10 minutes; Start the totals: All tables are updated. It costs 3 of 6 credits.
- **Checker:** 1 of 54 choices win. 3 more only survive the first day.
- **Sources:** [Triggers](https://docs.databricks.com/aws/en/jobs/triggers), [File arrival](https://docs.databricks.com/aws/en/jobs/file-arrival-triggers), [Table update](https://docs.databricks.com/aws/en/jobs/trigger-table-update)

## Level 4: Clock or bell?

- **Learning goal:** Choose between time-based and data-driven triggers, from when the data comes and who waits for the result.
- **Why guessing fails:** Nobody names the trigger. A fixed hour for the baker and a daily look at the post both work on a calm day, and the wrong ones fail without an error, with old data.
- **Solution:** Bank: closing report: Scheduled, 18:00; Baker: plan: When silver.flour changes; Weather: readings: Continuous; Post: foreign file: When a file arrives; A run is still busy: Never two at once. It costs 7 of 8 credits.
- **Checker:** 4 of 144 choices win, 1 within the budget. 17 more only survive the first day.
- **Sources:** [Triggers](https://docs.databricks.com/aws/en/jobs/triggers), [Continuous jobs](https://docs.databricks.com/aws/en/jobs/continuous)

## Boss: The night shift

- **Learning goal:** Combine triggers, dependencies, conditions, retries and repair into one job that survives a bad night.
- **Why guessing fails:** A dependency on the inspector looks like a check, and lets the broken rows through. The message task fits only one of the three conditions on both nights.
- **Solution:** The job starts: File arrival, wait 10 min.; Refine fails: Retry twice; Publish: If broken_rows == 0; Tell the watch, run if: At least one failed; In the morning: Repair the run. It costs 4 of 7 credits.
- **Checker:** 1 of 108 choices win. 35 more only survive the first day.
- **Sources:** [If/else](https://docs.databricks.com/aws/en/jobs/if-else), [Run if conditions](https://docs.databricks.com/aws/en/jobs/run-if), [Repair a failed run](https://docs.databricks.com/aws/en/jobs/repair-job-failures)

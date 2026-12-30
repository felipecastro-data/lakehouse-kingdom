# The Volcano: level designs

Troubleshooting, Monitoring, and Optimization, 10% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: Slower than usual?

- **Learning goal:** Compare a run with its history, tell a trend from a single bad night, and set a warning that means something.
- **Why guessing fails:** The highest number in the chart is the accident, and the real problem grows a minute at a time. More workers look like a cure for some weeks.
- **Solution:** Compare a run with: The median of 30 runs; Work on: join; Treat it by: Reading only new orders; Warn when a run takes: 60 minutes; Old runs: Are read from the system tables. It costs 3 of 4 credits.
- **Checker:** 1 of 162 choices win. 17 more only survive the first day.
- **Sources:** [Monitor jobs](https://docs.databricks.com/aws/en/jobs/monitor), [System tables for jobs](https://docs.databricks.com/aws/en/admin/system-tables/jobs)

## Level 2: Red lights on the wall

- **Learning goal:** Read the Lakeflow Jobs UI: task statuses, the graph with its upstream blockers, and what to do about hanging and overlapping runs.
- **Why guessing fails:** Three red tasks, and only one of them has a mistake. The limit that looks safe on normal nights stops the harvest run.
- **Solution:** Repair: clean; Then: Repair the run; Stop a run after: 4 hours; Runs at the same time: 1, the others are skipped; Tell the watch: When it failed or is slow. It costs 2 of 5 credits.
- **Checker:** 1 of 108 choices win. 17 more only survive the first day.
- **Sources:** [Monitor jobs](https://docs.databricks.com/aws/en/jobs/monitor), [Repair a failed run](https://docs.databricks.com/aws/en/jobs/repair-job-failures)

## Level 3: The hot stone

- **Learning goal:** Read the stage page of the Spark UI: tell skew, spill and a needless shuffle apart, and treat each of them.
- **Why guessing fails:** AQE, more partitions and more workers are the usual answers, and none of them splits one hot key in a groupBy. Treating Ashford by name works until the market moves.
- **Solution:** Stage 1: Salt the key; Stage 2: Partitions: auto; Stage 3: Broadcast towns; Workers: 4. It costs 5 of 6 credits.
- **Checker:** 2 of 72 choices win, 1 within the budget. 6 more only survive the first day.
- **Sources:** [Skew and spill](https://docs.databricks.com/aws/en/optimizations/spark-ui-guide/long-spark-stage-page), [Adaptive query execution](https://docs.databricks.com/aws/en/optimizations/aqe)

## Level 4: The endless shelves

- **Learning goal:** Understand liquid clustering and predictive optimization, and when they replace partitions and maintenance jobs.
- **Why guessing fails:** Automatic clustering looks like a magic word, but only works together with a managed table and predictive optimization. A key chosen by hand is right this year.
- **Solution:** Sort the rows by: Clustering, automatic; The table is: Managed; Maintenance: Predictive optimization. It costs 2 of 3 credits.
- **Checker:** 1 of 24 choices win. 5 more only survive the first day.
- **Sources:** [Liquid clustering](https://docs.databricks.com/aws/en/delta/clustering), [Predictive optimization](https://docs.databricks.com/aws/en/optimizations/predictive-optimization)

## Level 5: It won't even start

- **Learning goal:** Diagnose cluster startup failures, library conflicts and out-of-memory errors from their messages.
- **Why guessing fails:** "A bigger machine" works today for two of the four crews, and costs the second star. It fails when the data grows. The newest library version works today too.
- **Solution:** Crew 1 gets: Another type, any zone; Crew 2 installs alloy 3: %pip, fixed versions; Crew 3: Keeps the work in Spark; Crew 4: Removes the hint. It costs 0 of 4 credits.
- **Checker:** 1 of 81 choices win. 7 more only survive the first day.
- **Sources:** [Cluster error codes](https://docs.databricks.com/aws/en/compute/troubleshooting/cluster-error-codes), [Notebook-scoped libraries](https://docs.databricks.com/aws/en/libraries/notebooks-python-libraries), [Spark memory issues](https://docs.databricks.com/aws/en/optimizations/spark-ui-guide/spark-memory-issues)

## Boss: The night of fire

- **Learning goal:** Go from a slow job to its cause: history, graph, stage page, table layout and memory, one after the other.
- **Why guessing fails:** The history points to Monday and to one task. Treating the Ironworks by name and a bigger driver both work tonight, and fail at the feast.
- **Solution:** Task "rank": Salt the guild; Orders table: Clustering by day; Its maintenance: Predictive optimization; Task "send": Write a table, don't collect; From now on, warn: When it is slower than usual. It costs 5 of 9 credits.
- **Checker:** 1 of 64 choices win. 15 more only survive the first day.
- **Sources:** [Spark UI guide](https://docs.databricks.com/aws/en/optimizations/spark-ui-guide/), [Liquid clustering](https://docs.databricks.com/aws/en/delta/clustering)

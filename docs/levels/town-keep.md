# Town Keep: level designs

Databricks Intelligence Platform, 6% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: The king's ledger

- **Learning goal:** Tell what Delta Lake does for a table, and what Unity Catalog does for the people around it.
- **Why guessing fails:** On Monday plain files break only because the queen reads during the load. RESTORE looks like the whole answer, but it needs a Delta table and the old data files too, and the default of 7 days is too short for a mistake that is ten days old.
- **Solution:** Keep the ledger as: Delta table; Who may read it: Unity Catalog; To undo a mistake: RESTORE an old version; Keep old data files: 30 days. It costs 4 of 5 credits.
- **Checker:** 4 of 81 choices win, 1 within the budget. 5 more only survive the first day.
- **Sources:** [Table history and time travel](https://docs.databricks.com/aws/en/delta/history), [What is Unity Catalog?](https://docs.databricks.com/aws/en/data-governance/unity-catalog/)

## Level 2: The hiring hall

- **Learning goal:** Choose between serverless compute, SQL warehouses, jobs compute and all-purpose compute, from what a job needs.
- **Why guessing fails:** Five needs decide five settings: start time, number of people at once, isolation, the RDD API and idle time. The shared compute for the nightly job is the cheapest option and works on Monday, and one cluster is enough on Monday too, so the obvious savings fail in festival week.
- **Solution:** Clerks' reports: Serverless SQL warehouse; Warehouse clusters: 1 to 4; Nightly job: Serverless jobs; Old mill program: Classic jobs compute; When nobody works: Stop after 10 minutes. It costs 10 of 10 credits.
- **Checker:** 2 of 108 choices win, 1 within the budget. 10 more only survive the first day.
- **Sources:** [Choose compute](https://docs.databricks.com/aws/en/compute/choose-compute), [SQL warehouse types](https://docs.databricks.com/aws/en/compute/sql-warehouse/warehouse-types)

## Boss: The second castle

- **Learning goal:** Put the platform together: Delta tables in your own storage, Unity Catalog above them, and the right compute on top.
- **Why guessing fails:** It joins both levels: storage, governance, compute and history. The single open catalog and the 7 day history cost least and pass the opening day, then fail a month later. An init script decides the compute for the mill, not the size of the job.
- **Solution:** Where the data lives: One set of Delta tables; How it is organized: One metastore, many catalogs; Read from the mill with: Classic jobs compute; Clerks' reports: Serverless SQL warehouse; Keep old data files: 30 days. It costs 12 of 12 credits.
- **Checker:** 1 of 162 choices win. 3 more only survive the first day.
- **Sources:** [Architecture](https://docs.databricks.com/aws/en/lakehouse-architecture/), [Choose compute](https://docs.databricks.com/aws/en/compute/choose-compute)

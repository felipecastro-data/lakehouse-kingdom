# The Harbor: level designs

Data Ingestion and Loading, 21% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: The tide tables

- **Learning goal:** Choose between batch, incremental and streaming loads, from how the data changes and how fast it is needed.
- **Why guessing fails:** Each source has another reason: complete list, growing pile, urgent signal. On the first day appending, reading everything and a checkpoint on a local disk all work. A year later each of them breaks in its own way.
- **Solution:** Load the price list: Every night, replace the table; Load the orders: Every night, only new files; Load the storm bell: Without a pause; Checkpoint: One for every load. It costs 10 of 10 credits.
- **Checker:** 2 of 81 choices win, 1 within the budget. 19 more only survive the first day.
- **Sources:** [Batch and incremental ingestion](https://docs.databricks.com/aws/en/ingestion/overview), [Stream triggers](https://docs.databricks.com/aws/en/structured-streaming/triggers)

## Level 2: The clerk's list

- **Learning goal:** Load files from cloud storage with COPY INTO, so that running it again does no harm.
- **Why guessing fails:** The duplicate appears in the clerk's second run, not in the first. A closed schema and corrections under the old name work on Monday, because nothing has changed yet.
- **Solution:** Load with: COPY INTO; Which files: Only *.csv; First line is: The column names; New columns: Add them to the table; A corrected file comes: Under a new name. It costs 2 of 5 credits.
- **Checker:** 1 of 48 choices win. 3 more only survive the first day.
- **Sources:** [COPY INTO](https://docs.databricks.com/aws/en/sql/language-manual/delta-copy-into), [Load data with COPY INTO](https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/copy-into/)

## Level 3: Strange crates

- **Learning goal:** Set up Auto Loader: how it finds files, how it finds types and what it does with columns it has never seen.
- **Why guessing fails:** All four modes behave the same until a new column arrives, and guessing types is right as long as the prices are round. Choosing addNewColumns is not enough: the player also has to know that it stops the stream.
- **Solution:** Column types: Hint: price DECIMAL(10,2); A new column: addNewColumns; When it stops: The job starts it again; Find new files by: File events. It costs 3 of 5 credits.
- **Checker:** 1 of 48 choices win. 31 more only survive the first day.
- **Sources:** [Schema inference and evolution](https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/auto-loader/schema), [File detection modes](https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/auto-loader/file-detection-modes)

## Level 4: The connector guild

- **Learning goal:** Use Lakeflow Connect: managed connectors for services and databases, the ingestion gateway and history tracking.
- **Why guessing fails:** In the first week a self-written program, a full copy and a nightly gateway all bring the right rows. Next month an API change, the size of the table and the emptied log break them, one each.
- **Solution:** Guild service: Managed connector; SQL Server orders: Managed connector, reads the log; Reader of the change log: Runs all the time; When a row changes: Keep both, with dates. It costs 10 of 10 credits.
- **Checker:** 1 of 36 choices win. 15 more only survive the first day.
- **Sources:** [Lakeflow Connect](https://docs.databricks.com/aws/en/ingestion/lakeflow-connect/), [SQL Server connector](https://docs.databricks.com/aws/en/ingestion/lakeflow-connect/sql-server-pipeline)

## Level 5: The old mill's pipe

- **Learning goal:** Read a database in parallel over JDBC without overloading it, and keep its password secret.
- **Why guessing fails:** More connections look like the obvious way to go faster, and break the source. The column with whole numbers that looks right has 90% of its rows in one value. The password in the notebook causes no trouble on the first night.
- **Solution:** Connections: 8; Split the table by: delivery_id; Cut between: Lowest and highest value; Read each night: Rows changed since last time; Password: In a secret scope. It costs 4 of 5 credits.
- **Checker:** 2 of 72 choices win, 1 within the budget. 2 more only survive the first day.
- **Sources:** [Query databases using JDBC](https://docs.databricks.com/aws/en/connect/external-systems/jdbc)

## Level 6: The harbor master

- **Learning goal:** Choose an ingestion method by volume, frequency, kind of source and who has to look after it.
- **Why guessing fails:** Every method in the list works for something. On the opening day the notebook, COPY INTO and plain files all pass. What decides is the volume in summer, who does the repairs, and governance.
- **Solution:** Sales service: Managed connector; Mine wagons: Auto Loader; Message bus: Streaming, Kafka connector; Holiday sheet: Upload page; Store it in: Unity Catalog tables. It costs 8 of 8 credits.
- **Checker:** 3 of 162 choices win, 1 within the budget. 21 more only survive the first day.
- **Sources:** [Ingestion overview](https://docs.databricks.com/aws/en/ingestion/overview), [Lakeflow Connect](https://docs.databricks.com/aws/en/ingestion/lakeflow-connect/)

## Level 7: Letters without a form

- **Learning goal:** Store JSON with a changing shape, and files that are not tables, so that both can be queried and governed.
- **Why guessing fails:** A struct, plain text, strict parsing and a link all work today. Next month a field that nobody planned, a million rows, a broken letter and a stranger show the difference.
- **Solution:** Keep a letter as: VARIANT; Read a letter with: try_parse_json; The text as it came: Keep it in a column too; Ask for the weight: letter:weight::INT; Drawings go to: A volume. It costs 4 of 5 credits.
- **Checker:** 1 of 72 choices win. 39 more only survive the first day.
- **Sources:** [Semi-structured data](https://docs.databricks.com/aws/en/semi-structured/), [Volumes](https://docs.databricks.com/aws/en/volumes/)

## Boss: The storm fleet

- **Learning goal:** Keep three ingestion paths running through changes, failures and restarts, without losing or repeating a row.
- **Why guessing fails:** Before the storm, six of the wrong options do no harm. The storm joins them: the new column needs the retries, and the retries need a checkpoint that outlives the machine.
- **Solution:** Storm wagons: Auto Loader, addNewColumns; Guild database: CDC connector, gateway always on; Tide sensors: Streaming, without a pause; When a job stops: Start it again, 3 times; Checkpoints: In a volume, one per stream. It costs 14 of 15 credits.
- **Checker:** 1 of 108 choices win. 23 more only survive the first day.
- **Sources:** [Kafka options](https://docs.databricks.com/aws/en/connect/streaming/kafka/options), [Auto Loader in production](https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/auto-loader/production), [Streaming ingestion](https://docs.databricks.com/aws/en/ingestion/streaming)

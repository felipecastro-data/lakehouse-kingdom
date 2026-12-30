# The Treasury: level designs

Governance and Security, 15% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: Whose files are these?

- **Learning goal:** Tell managed tables from external ones: who owns the files, what DROP does, and how to convert one into the other.
- **Why guessing fails:** On moving day both kinds of table look the same. The difference shows when one is dropped, once by mistake and once on purpose.
- **Solution:** Order book: Managed; Foundry's files: External table on them; Tax ledger becomes managed by: ALTER TABLE ... SET MANAGED; Erase the letters (external): DROP TABLE, and delete the files; A table dropped by mistake: UNDROP TABLE. It costs 2 of 4 credits.
- **Checker:** 2 of 72 choices win, 1 within the budget. 10 more only survive the first day.
- **Sources:** [Managed tables](https://docs.databricks.com/aws/en/tables/managed), [External tables](https://docs.databricks.com/aws/en/tables/external), [Convert to managed](https://docs.databricks.com/aws/en/tables/convert-external-managed)

## Level 2: The ring of keys

- **Learning goal:** Give and take privileges with GRANT and REVOKE, at the right level, to the right principal, and know where DENY works.
- **Why guessing fails:** DENY and a REVOKE from the group both sound right. SELECT on the catalog undoes the careful REVOKE, because privileges add up. Next month tests the groups, the level and the machine's name.
- **Solution:** Give the keys to: The group clerks; Which keys: USE CATALOG, USE SCHEMA, SELECT; SELECT is given on: The schema gold; Apprentice and wages: REVOKE from the apprentice; The machine logs in as: A service principal. It costs 2 of 4 credits.
- **Checker:** 1 of 108 choices win. 7 more only survive the first day.
- **Sources:** [Manage privileges](https://docs.databricks.com/aws/en/data-governance/unity-catalog/manage-privileges/), [GRANT](https://docs.databricks.com/aws/en/sql/language-manual/security-grant), [DENY](https://docs.databricks.com/aws/en/sql/language-manual/security-deny)

## Level 3: Half-blind eyes

- **Learning goal:** Hide rows with a row filter and values with a column mask, so that one table shows each group what it may see.
- **Why guessing fails:** Views, copies and names in the function all show the right rows in spring. In summer someone reads the table directly, someone moves, and a row changes.
- **Solution:** Rows: A row filter on the table; A row is shown if: The reader is in the town's group; Account numbers: A column mask; Hidden numbers look like: **** 1234. It costs 2 of 4 credits.
- **Checker:** 1 of 54 choices win. 5 more only survive the first day.
- **Sources:** [Row filters and column masks](https://docs.databricks.com/aws/en/data-governance/unity-catalog/filters-and-masks/), [Apply them to a table](https://docs.databricks.com/aws/en/data-governance/unity-catalog/filters-and-masks/manually-apply)

## Level 4: One law for all shelves

- **Learning goal:** Protect data everywhere with attribute-based access control: governed tags and policies on a catalog or schema.
- **Why guessing fails:** Today a policy on the schema and tags that somebody sets later are enough. The next month brings a new schema, new columns and a machine with its own identity.
- **Solution:** The mask is set on: A policy on the catalog crown; It finds the columns by: A governed tag; Columns get their tag by: Whoever creates the table; It is not for: Doctors and healers-job. It costs 3 of 4 credits.
- **Checker:** 1 of 54 choices win. 11 more only survive the first day.
- **Sources:** [ABAC](https://docs.databricks.com/aws/en/data-governance/unity-catalog/abac/), [Create policies](https://docs.databricks.com/aws/en/data-governance/unity-catalog/abac/policies)

## Boss: The great audit

- **Learning goal:** Join it all: kinds of tables, privileges, filters and masks, policies, and identities for machines.
- **Why guessing fails:** It joins all four levels. DENY and views look like quick answers and fail at the first audit. Keys and masks per table hold until new tables come.
- **Solution:** The books are: Managed tables; The bank's files are: An external table; Analysts may read: The schema gold; Bank accounts: Policy on the catalog, by tag; The pay job: Service principal, excepted. It costs 4 of 7 credits.
- **Checker:** 1 of 108 choices win. 15 more only survive the first day.
- **Sources:** [Access control](https://docs.databricks.com/aws/en/data-governance/unity-catalog/access-control), [ABAC](https://docs.databricks.com/aws/en/data-governance/unity-catalog/abac/)

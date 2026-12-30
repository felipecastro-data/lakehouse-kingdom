# The Shipyard: level designs

Implementing CI/CD, 10% of the exam. These levels use the Case engine. **This page has the solutions.** The counts come from the level checker (`src/case.test.ts`).

## Level 1: Two carpenters, one ship

- **Learning goal:** Work together with Git folders: own folders and branches, commit and push, pull requests, and an update of production that nobody forgets.
- **Why guessing fails:** Pushing to main and Bo's button work as long as nobody makes a typo and nobody is on holiday. Friday has both.
- **Solution:** Git folders: One for each person; Work on: A branch per change; To main by: A pull request; Production gets main by: Automation, after each merge. It costs 4 of 5 credits.
- **Checker:** 1 of 24 choices win. 3 more only survive the first day.
- **Sources:** [Git folders](https://docs.databricks.com/aws/en/repos/), [Git operations](https://docs.databricks.com/aws/en/repos/git-operations-with-repos), [CI/CD with Git folders](https://docs.databricks.com/aws/en/repos/ci-cd-techniques-with-repos)

## Level 2: One plan, three slipways

- **Learning goal:** Use the variables and targets of a Declarative Automation Bundle, so that one codebase fits dev, test and prod.
- **Why guessing fails:** A forgotten override doesn't fail: test silently gets the default. The default itself is the safety net, so it must be the harmless value.
- **Solution:** Files: One bundle, three targets; Catalog in the code: ${var.catalog}; Default of the variable: ore_dev; Targets that set the catalog: test and prod; Warehouse size: Small, and Large in test and prod; Dev is deployed as: mode: development. It costs 4 of 5 credits.
- **Checker:** 2 of 144 choices win, 1 within the budget. 14 more only survive the first day.
- **Sources:** [Bundle variables](https://docs.databricks.com/aws/en/dev-tools/bundles/variables), [Deployment modes](https://docs.databricks.com/aws/en/dev-tools/bundles/deployment-modes)

## Level 3: Launch day

- **Learning goal:** Deploy a bundle to production: what goes in it, in which order, as whom, and what happens to changes made by hand.
- **Why guessing fails:** On launch day Ada's identity, a target without a mode and a quick repair by hand do no harm. A month later each one bites. CI without a test only delivers mistakes faster.
- **Solution:** In the bundle: Job, pipeline and their code; The way to prod: CI: test first, then prod; The job runs as: A service principal; Prod is deployed as: mode: production, Git branch main; Urgent change in prod: Change the file, and deploy. It costs 5 of 6 credits.
- **Checker:** 1 of 48 choices win. 7 more only survive the first day.
- **Sources:** [Bundles](https://docs.databricks.com/aws/en/dev-tools/bundles/), [Deployment modes](https://docs.databricks.com/aws/en/dev-tools/bundles/deployment-modes), [Run identity](https://docs.databricks.com/aws/en/dev-tools/bundles/run-as)

## Level 4: The shipyard's orders

- **Learning goal:** Write a CI/CD script with the Databricks CLI: validate, deploy, run and clean up a bundle, without a person at the keyboard.
- **Why guessing fails:** The first day only needs a login and a target. The second week shows that a check without "stop", and a deployment without a run, protect nothing.
- **Solution:** First: bundle validate; Every command has: -t test or -t prod; After the deploy to test: bundle run, wait for it; The machine logs in with: A service principal, from secrets; If a command fails: Stop. It costs 4 of 5 credits.
- **Checker:** 1 of 72 choices win. 23 more only survive the first day.
- **Sources:** [Bundle commands](https://docs.databricks.com/aws/en/dev-tools/cli/bundle-commands), [Work on a bundle](https://docs.databricks.com/aws/en/dev-tools/bundles/work-tasks)

## Boss: The royal launch

- **Learning goal:** Join Git, bundles, targets and the CLI into one path from an idea to production.
- **Why guessing fails:** The launch day forgives shortcuts. The urgent repair tests where a change starts, who checks it, who deploys it and as whom it runs.
- **Solution:** The urgent repair starts from: A new branch from main; On every pull request: A review, validate and a run in test; Prod is deployed by: CI, when main changes; The catalog is: ore_dev, set in test and prod; Prod runs as: A service principal. It costs 5 of 8 credits.
- **Checker:** 1 of 108 choices win. 35 more only survive the first day.
- **Sources:** [Bundles](https://docs.databricks.com/aws/en/dev-tools/bundles/), [Deployment modes](https://docs.databricks.com/aws/en/dev-tools/bundles/deployment-modes)

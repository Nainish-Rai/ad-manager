# Self-improvement

Every run teaches the skill something. A surprise is closed when it has a
ledger row, a doc fix, or a written reason it needs neither.

## After every run

1. **New failure class** (a command, wait, locator or launch step that failed
   for a reason not in [failures.md](failures.md)): add a row with Symptom, Cause
   and the **Now** that actually worked.
2. **Known class whose Now did not work**: rewrite that row's Now from what fixed
   it; bump **Seen**.
3. **A doc taught a wrong step** (a command shape, order or trigger that did not
   reach the state): fix that reference in place. One source of truth: change
   the command in [Setup](setup.md), not in each feature file.
4. **Feature file**: set **Last live result** to
   `<PASS|FAIL|partial> <date> run <run-id> @ <sha>: <states covered>; see <issue comment URL>`.
   One narrow run updates only the states it covered; keep earlier failures
   visible. Mirror the summary in the [feature map](../features/README.md).
5. **States the issue did not list but the UI has** (or the reverse): add them
   to the feature file and say so in the report.
6. **Repeatable new path**: add a journey to [Journeys](journeys.md) when it
   crosses features and will be rerun.

Commit skill changes on a branch with a PR; never push to main.

## Periodically

- When #3 and #26 merge: fill the placeholder table in [Setup](setup.md), confirm
  table names in [Evidence](evidence.md), replace guessed routes in feature files
  with real ones.
- When routes, sign-in or seed change: re-read each feature file against the
  source and the seed, fix drift.
- Prune: delete ledger rows whose cause was fixed in the harness, and lines that
  no longer change what an agent does.

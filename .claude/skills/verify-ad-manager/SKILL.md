---
name: verify-ad-manager
description: Verify a finished Ad Manager slice through the real browser UI with agent-browser on an isolated run (temp SQLite DB, free port, seeded role accounts). Use before calling an ad-manager issue done, to prove its explicit and implicit states, to run the core journeys, or to post PASS/FAIL/BLOCKED/NOT RUN results on the GitHub issue.
---

# Verify Ad Manager

Verify only the **changed surface**: the routes, states and journeys the slice's
issue touches. The [feature map](features/README.md) is a lookup from issue to
states, not a checklist to run end to end. Every state stays **NOT RUN** until a
settled screenshot and, for writes, a DB readback from this run prove it. The
owner chose browser verification over synthetic tests; this skill is the proof.

## Read the needed reference

| Work | Read before acting |
| --- | --- |
| Launch, seed accounts, AI-down and empty runs, placeholders | [Setup](references/setup.md) — the one home for run commands |
| agent-browser, sign-in per role, locators, waits, streaming, two tabs | [Driving](references/driving.md) |
| Core journeys and the journey format | [Journeys](references/journeys.md) — run the matching one first |
| Screenshots, DB readback, coverage table, evidence dir | [Evidence](references/evidence.md) — mandatory |
| A failed command, stuck state or odd result | [Debugging](references/debugging.md), then the [failure ledger](references/failures.md) |
| Teardown and stale runs | [Cleanup](references/cleanup.md) — mandatory on success and failure |
| Posting results on the GitHub issue | [Reporting](references/reporting.md) — mandatory |
| Updating this skill after a run | [Maintenance](references/maintenance.md) |

## Execute the verification loop

1. **Scope.** Read the slice's issue (`gh issue view N -R Nainish-Rai/ad-manager`)
   and its [feature file](features/README.md). List every state and acceptance
   criterion the change touches, the role that reaches each, and its trigger.
   Done when every changed state has a planned proof or a stated reason it is
   out of scope.
2. **Launch** an owned isolated run per [Setup](references/setup.md) and set the
   EXIT cleanup trap in the same shell, before anything else. Done when the run
   JSON is saved in the evidence dir and the sign-in page answers 200.
3. **Sign in** as the role the state needs, through the real sign-in form, one
   agent-browser session per role ([Driving](references/driving.md)). Done when
   the page shows that account's name and role-gated navigation.
4. **Journeys.** Run every [journey](references/journeys.md) whose features
   intersect the scope, step by step, asserting each `expect`. State why when none
   applies.
5. **Drive** each remaining state from the feature file with its trigger:
   AI-down run, empty run, Destination fixtures, two tabs, wrong role, own Ad.
   Assertions on visible copy and persisted rows decide success, never a model's
   opinion of a screenshot.
6. **Prove** per [Evidence](references/evidence.md): a settled screenshot per
   state, `sqlite3 -readonly` readback for every write, and a coverage table row
   per state.
7. **Clean up** per [Cleanup](references/cleanup.md). Done when no run process
   listens, the temp dir is gone and the evidence dir still holds the
   screenshots and coverage table.
8. **Report** per [Reporting](references/reporting.md): comment the
   PASS / FAIL / BLOCKED / NOT RUN table on the issue. Done when the issue's
   newest comment matches this run.
9. **Self-improve** per [Maintenance](references/maintenance.md): a ledger row in
   [failures.md](references/failures.md) for every new failure class, the
   feature's **Last live result** updated, and every doc that taught a wrong
   step fixed. Done when each surprise has a row, a doc fix, or a stated reason
   for neither.

Hard rules: drive only an owned run, never the developer's DB or `pnpm dev`.
Keep `run.json`, passwords and `MINIMAX_API_KEY` out of reports, commits and
terminal output. Evidence lives outside the repo under
`~/.ad-manager-verify/<run-id>/`.

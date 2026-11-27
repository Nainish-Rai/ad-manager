# Eval set

Labeled examples for the compliance eval harness (#1, Testing Decisions, seam 2).

## `fda-letters/`

One JSON file per FDA warning letter or OPDP untitled letter, written by the FDA scraper
(`pnpm scrape:fda`). Each example is a claim the letter quotes verbatim as violative, labeled with the
violation types FDA cited, from the fixed taxonomy in `src/server/domain/violation-types.ts`.

```json
{
  "source": {
    "dedupeKey": "fda_warning_letters:737905",
    "kind": "fda_warning_letters",
    "company": "…",
    "issuedOn": "2026-10-30",
    "url": "…"
  },
  "product": "…",
  "channel": "website",
  "citedRegulation": "FD&C Act 502(a), 502(bb)",
  "examples": [
    {
      "text": "Same active ingredient as Ozempic®",
      "label": "violative",
      "violationTypes": ["compounded_sameness"]
    }
  ]
}
```

Quotes the model returned that do not appear word for word in the letter are dropped before writing, so every
`text` is FDA's own quotation. Re-running a letter rewrites its file. Compliant counterparts and human review of
labels are in `labeling/` below.

## `dismissals/`

One JSON file per Dismissal (#15), written when a Reviewer dismisses a Finding as wrong. Same shape as above,
with the span the engine flagged labeled `false_positive` for the Rule it cited, and the Reviewer's reason.
These hold partners' Ad copy, so the folder is git-ignored and stays on the machine that recorded it.

```json
{
  "source": { "dedupeKey": "dismissal:…", "kind": "reviewer_dismissal", "findingId": "…", "dismissedOn": "2026-11-28" },
  "channel": "meta",
  "field": "primaryText",
  "spanSource": "ad_field",
  "examples": [
    {
      "text": "…",
      "label": "false_positive",
      "ruleId": "…",
      "layer": "regulatory",
      "severity": "S1",
      "citation": "…",
      "message": "…",
      "reason": "…"
    }
  ]
}
```

## `labeling/`

The labeled eval set (#25): 100 violative quotes picked from `fda-letters/` (one violation type per round, so rare
types are all included) and 50 compliant rewrites of them, AI pre-labeled with violation type, Severity, Layer and
confidence, then reviewed on the operator screen **Eval labeling** (`/admin/labeling`).

- `prelabels.json`: the AI pre-labels and rewrites from `pnpm evals:label`. Building the set in the app reuses them,
  so a fresh database does not call the model again. Examples missing from it are pre-labeled in the background.
- `eval-set.json`: written by **Export JSON** on the screen or `pnpm evals:label --export`. Only accepted or fixed
  examples, each with its final label, the AI label, the source letter, who reviewed it, when, and whether it was
  accepted one by one or in bulk.

Queued for the owner: a random 20% of the set, every label under 60% confidence, and every compliant rewrite (a
rewrite counts as compliant only after someone accepts it). **Accept AI labels not queued for the owner** accepts the
rest in bulk. Rejecting an example drops it; **Top up the set** pulls another letter quote or writes another rewrite.

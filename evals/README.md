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
labels are #25.

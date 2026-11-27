# Regulatory ingest and Radar (#13)

Routes: `/radar` (with "Run ingest now") · Roles: Reviewer, Admin; Marketer read · Run: seeded (network needed for live sources)

## States to prove

- [ ] **Nothing new today**: run ingest twice → second run says nothing new.
- [ ] **Ingest running**: "Run ingest now" → running rendering.
- [ ] **Updates listed newest first** with AI summary and filters.
- [ ] **Source failed, others continue**: one source failing shows as failed while others store updates. Trigger needs a source URL override or offline source; NOT RUN with reason if the app has none.
- [ ] **Duplicate clustered**: same item from two sources → one clustered update.
- [ ] **No affected Ads vs some affected Ads**: an update mentioning wording in a seeded Ad lists that Ad; others say none affected.
- [ ] **AI down**: AI-down run, ingest → updates stored without summary, or a summary-failed state; never a crash.
- [ ] **Empty**: empty run → Radar empty state before any ingest.

## Acceptance criteria

- [ ] Ingest stores Regulatory Updates from at least the Federal Register and FDA RSS
- [ ] Update mentioning Ad wording lists that Ad as possibly affected
- [ ] Failing source shows failed without blocking others

## Journeys

None core.

Last live result: NOT RUN

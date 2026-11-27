# Ads editor, lifecycle, Quick Check and full Check (#5)

Routes: `/ads`, `/ads/<id>` (new/edit) · Roles: Marketer (author); Reviewer, Admin read · Run: seeded and empty

## States to prove

- [ ] **No Ads yet**: empty run → empty state with a create action, not an empty table.
- [ ] **Draft not checked**: new Ad saved, never submitted → "not checked yet", distinct from clean.
- [ ] **Quick Check while typing**: `keyboard type` copy, pause → advisory Findings inline; labeled as Quick Check, not the Verdict.
- [ ] **Quick Check outdated while typing**: keep typing after a result → the old result is marked outdated until the next one lands.
- [ ] **Full Check running, leave and return**: submit, open `/dashboard`, return → result waiting.
- [ ] **Checked and clean vs not checked vs check failed**: three distinct renderings (failed: AI-down run plus a check that cannot complete, or NOT RUN with reason).
- [ ] **Blocked**: submit the S1 Ad → refused with `blocked` copy; Submit not offered afterwards.
- [ ] **Non-compliant needing Justifications**: submit an S2/S3 Ad without them → `missing_justification` copy; with one per S2/S3 Finding → In review.
- [ ] **Compliant—review pending → In review** on submit.
- [ ] **Edit in review voids the Review**: edit an In review Ad → new Draft Ad Version; prior Review void. db: Review state void, Ad Version +1.
- [ ] **stale_version**: two tabs, save in tab 1, save in tab 0 → `stale_version` copy with reload offer; no silent overwrite.
- [ ] **Double submit**: `dblclick` Submit → exactly one Check and one transition. db count.
- [ ] **Character limit exceeded**: type past each counter (Meta primary text, headline, description; Google headlines, descriptions) → counter turns error and submit is refused or warned.
- [ ] **Meta and Google editors**: both channels show their own fields and limits.
- [ ] **Overall Verdict** shown as the worse of Regulatory and Platform.

## Acceptance criteria

- [ ] Marketer creates a Meta or Google Ad, edits it, sees Quick Check Findings inline
- [ ] Submitting a Blocked Ad is refused with the `blocked` copy
- [ ] Non-compliant without Justifications refused; with them → In review
- [ ] Editing an Ad in review creates a new Draft Ad Version and voids the pending Review
- [ ] Two tabs: saving an older Ad Version returns `stale_version` and the UI offers reload

## Journeys

J2.

Last live result: NOT RUN

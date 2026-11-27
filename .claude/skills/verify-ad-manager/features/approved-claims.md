# Approved Claims and unsubstantiated-claim check (#10)

Routes: `/claims` · Roles: Admin uploads and creates; Reviewer sees sources; Marketer sees Findings · Run: seeded and empty

## States to prove

- [ ] **No documents**: Brand with none → empty state with upload action.
- [ ] **No Approved Claims**: Check an Ad on a Brand with none → claims checker skipped with reason in coverage.
- [ ] **Upload PDF and create Approved Claim on a page**: Admin uploads the text PDF, links a Claim to page N → listed with document and page. db readback.
- [ ] **PDF without text**: upload the image-only PDF → named state, not a crash.
- [ ] **Upload failed**: wrong type or oversized file → error copy.
- [ ] **Claim matched**: Ad text restating a seeded Approved Claim → Reviewer sees the supporting Claim and source page.
- [ ] **Partially matched**: paraphrase that adds a number → partial match rendering.
- [ ] **Unmatched efficacy Claim → S2** unsubstantiated Finding.
- [ ] **Non-Admin**: Marketer cannot upload or create (no control; forced → denied).

## Acceptance criteria

- [ ] Admin uploads a PDF and creates an Approved Claim pointing at a page
- [ ] Matching Ad Claim shows its source; unmatched efficacy Claim yields S2

## Journeys

None core; Studio (#17) depends on these fixtures.

Last live result: NOT RUN

# Review queue, signature and audit trail (#11)

Routes: `/reviews`, `/reviews/<id>`; audit trail on the Ad · Roles: Reviewer decides; Marketer sees outcome · Run: seeded and empty

## States to prove

- [ ] **Empty queue**: empty run as Reviewer → empty state.
- [ ] **Queue sorted by Severity**: seeded In review Ads → highest Severity first.
- [ ] **Review screen**: Ad Version, Findings by Layer, Justifications, Destination results, diff from prior Ad Version.
- [ ] **Approve with re-auth**: correct password → signature meaning "Approved for use" recorded; "Approved by <name>". db: Review approved with signer, meaning, time, exact Ad Version.
- [ ] **reauth_failed**: wrong password → copy; still In review.
- [ ] **Session expired mid-signature**: `cookies clear` with the re-auth prompt open, then confirm → sign-in, no Review written.
- [ ] **Request changes** with comment → Changes requested; Marketer sees it.
- [ ] **Reject** with comment → Rejected; Marketer sees it.
- [ ] **author_cannot_review**: Reviewer opens the seeded Ad Version they authored → Reason copy; approve not offered.
- [ ] **stale_version**: open review in tab 0, Marketer edits the Ad in session `-b`, approve in tab 0 → `stale_version`.
- [ ] **Marketer view of each outcome**: approved (with praise), changes requested, rejected.
- [ ] **Audit trail**: lists who did what and when for the Ad (version, Check, Review, transitions). db: append-only rows, none updated.
- [ ] **Wrong role**: Marketer opening `/reviews/<id>` → denied.

## Acceptance criteria

- [ ] Reviewer approves with re-authentication; Ad shows Approved by that Reviewer
- [ ] Author of an Ad Version gets `author_cannot_review`
- [ ] Approving an Ad Version edited meanwhile returns `stale_version`
- [ ] Audit trail lists who did what and when for an Ad

## Journeys

J3; J2 (ends In review).

Last live result: NOT RUN

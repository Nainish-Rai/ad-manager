# Dismissals (#15)

Routes: `/reviews/<id>` Finding actions · Roles: Reviewer dismisses; Marketer cannot · Run: seeded

## States to prove

- [ ] **Dismiss S1 as wrong with reason** → Verdict recomputed without it (Blocked may become Non-compliant or Compliant—review pending). db: Dismissal row, audit entry, eval-set entry.
- [ ] **S1 only as wrong**: no "accept as risk" option on S1.
- [ ] **Reason missing** → refused with copy.
- [ ] **Not a Reviewer**: Marketer sees no dismiss control; forced → denied Reason.
- [ ] **Finding already dismissed**: second tab dismisses the same Finding → already-dismissed copy.
- [ ] **Ad Version superseded**: Marketer edits the Ad in session `-b`, Reviewer dismisses in the old view → `stale_version`.

## Acceptance criteria

- [ ] Dismissing an S1 as wrong with a reason recomputes the Verdict and writes an audit entry
- [ ] Marketer can't dismiss; UI doesn't offer it

## Journeys

None core; extend J3 when touched.

Last live result: NOT RUN

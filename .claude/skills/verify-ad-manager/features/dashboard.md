# Dashboard (#19)

Routes: `/dashboard` · Roles: Marketer, Reviewer · Run: seeded and empty

## States to prove

- [ ] **Brand-new Organization**: empty run → guided empty state pointing to onboarding.
- [ ] **Counts zero vs non-zero** per Ad state, Reviews waiting, Needs re-review, recent Regulatory Updates; numbers in mono type.
- [ ] **Counts correct**: compare each count with a `sqlite3 -readonly` count.
- [ ] **Links into each list** filtered to that state.
- [ ] **Loading** rendering on first load.
- [ ] **Data failed**: NOT RUN unless a trigger exists; record reason.

## Acceptance criteria

- [ ] Correct counts per Ad state, linking into each list

## Journeys

J4 (step 4).

Last live result: NOT RUN

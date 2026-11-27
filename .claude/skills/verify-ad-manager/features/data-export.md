# Data export: Profiles, Claims, audit trail (#20)

Routes: `/settings` data export · Roles: Admin; others denied · Run: seeded and empty

## States to prove

- [ ] **Download all three** as JSON and CSV: Product Profiles, Approved Claims, audit trail. Inspect each file against DB counts.
- [ ] **Generating** rendering.
- [ ] **Empty data**: empty run → valid empty files or clear copy, not an error.
- [ ] **Failed**: NOT RUN unless a trigger exists.
- [ ] **Not Admin**: Marketer and Reviewer → no control; forced → denied.

## Acceptance criteria

- [ ] An Admin can download all three exports

## Journeys

None core.

Last live result: NOT RUN

# Export and connector interface (#16)

Routes: `/ads/<id>` export actions · Roles: Marketer, Reviewer · Run: seeded

## States to prove

- [ ] **Not approved → denied**: export on a non-approved Ad → not offered, forced → `not_approved` copy.
- [ ] **Copied confirmation**: per-field copy → confirmation; `clipboard read` matches the field.
- [ ] **Generating ZIP** rendering.
- [ ] **ZIP contents**: creatives, Meta or Google bulk-upload CSV, certificate PDF (Ad Version, Findings, Rule Pack versions, Reviewer signature). Check with `unzip -l` and CSV header.
- [ ] **Generation failed**: NOT RUN unless the app exposes a trigger; record reason.
- [ ] **Approved but Needs re-review**: after J4, export warns before proceeding.
- [ ] **Every export logged**: db export row and audit entry per download and copy.

## Acceptance criteria

- [ ] Approved Ad Version copied per field and downloaded as ZIP with CSV and certificate
- [ ] Export of a non-approved Ad Version returns `not_approved`

## Journeys

J5.

Last live result: NOT RUN

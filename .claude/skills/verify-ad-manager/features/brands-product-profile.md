# Brands and Product Profile (#6)

Routes: `/settings` (Brands, Product Profile) · Roles: Admin edits; Marketer, Reviewer read · Run: seeded and empty

## States to prove

- [ ] **No Brands yet**: empty run → empty state with create Brand (Admin) or guidance (others).
- [ ] **Create Brand and fill Profile**: Admin fills prescription, compounded, compounding pharmacy, active ingredient, related brand-name drug, LegitScript and Google certification, required disclosure, safety information → saved; reload shows values. db readback.
- [ ] **Profile incomplete lists skipped checks**: Ad on the second seeded Brand (compounding unknown) → CheckResult names the skipped checker and the field that would enable it.
- [ ] **Profile changed since last Check**: edit the Profile, open an Ad checked before → Check marked stale.
- [ ] **Only Admin can edit**: Marketer and Reviewer see read-only fields or no edit controls; a forced edit returns the denied Reason.
- [ ] **Compounded + implied sameness → S1**.
- [ ] **Compounded + missing "not FDA-approved" disclosure → S1**.
- [ ] **Prescription Ad + no certification on file → S1 Platform**.

## Acceptance criteria

- [ ] Admin creates a Brand and fills its Product Profile
- [ ] A compounded Brand's Ad without the disclosure yields an S1 Finding
- [ ] With compounding status unknown, the CheckResult lists the skipped checker and the enabling field

## Journeys

J1 (Profile confirm step).

Last live result: NOT RUN

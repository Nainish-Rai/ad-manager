# Eval labeling screen (#25)

Routes: `/admin` labeling page · Roles: Admin (owner) · Run: seeded (needs #7 scraped letters)

## States to prove

- [ ] **Nothing scraped yet**: empty run → points to #7.
- [ ] **Pre-labeling running**.
- [ ] **Pre-label failed for an item** → retry offered (AI-down run).
- [ ] **Unreviewed / accepted / fixed / rejected** filters and actions: Accept, Fix (edit fields), Reject.
- [ ] **Progress counter** updates on each action.
- [ ] **Sample queue**: random 20% plus every low-confidence item.
- [ ] **Sample complete vs not**.
- [ ] **Set below 150 after rejections** → prompt to generate or pull more.
- [ ] **Eval export (JSON)**: only accepted or fixed items, with reviewer per item.
- [ ] **Wrong role**: non-Admin denied.

## Acceptance criteria

- [ ] AI pre-labels 100 violative examples and generates 50 compliant counterparts
- [ ] Labeling screen supports Accept, Fix, Reject with filters and progress counter
- [ ] Random 20% sample plus all low-confidence items queued
- [ ] Eval export contains only accepted or fixed items with reviewer
- [ ] Owner completed the spot-check (human; NOT RUN until done)

## Journeys

None core.

Last live result: NOT RUN

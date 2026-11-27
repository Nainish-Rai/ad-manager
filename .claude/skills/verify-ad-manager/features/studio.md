# Studio: Brief to Variants (#17)

Routes: `/studio` · Roles: Marketer · Run: seeded and AI down

## States to prove

- [ ] **Brief form**: Brand, audience, angle, channel required.
- [ ] **No Approved Claims warning**: Brief on a Brand with none → warns only non-claim copy possible.
- [ ] **Drafting** with plan card, reasoning steps, streaming text.
- [ ] **Checking round N of 3** visible per Variant.
- [ ] **Done**: 5 Variants, each with Verdict per Layer.
- [ ] **Done with unresolved Findings** after 3 rounds: Variant shows them, not hidden.
- [ ] **No health claim outside Approved Claims**: read each Variant against the seeded Claims; any extra health claim is a FAIL.
- [ ] **Model unavailable**: AI-down run → error with retry, no half-saved Variants.
- [ ] **Navigate away and return**: leave mid-run, return → run continued and finished.
- [ ] **Save Variant as Ad** → appears in `/ads` as Draft. db readback.

## Acceptance criteria

- [ ] Brief produces 5 Variants each with Verdict per Layer
- [ ] No Variant contains a health claim absent from the Approved Claims
- [ ] Leaving and returning shows the finished run

## Journeys

None core yet; add one when the slice lands.

Last live result: NOT RUN

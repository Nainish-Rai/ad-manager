# Rule-change queue, Policy Flags, re-check (#18)

Routes: `/admin` · Roles: Admin (operator); others denied · Run: seeded

## States to prove

- [ ] **Empty queue**: empty run → empty state.
- [ ] **Draft failed**: AI-down run, draft from an update → failed rendering.
- [ ] **Approve** a drafted Rule change → Rule Pack version bumped and shown. db version +1.
- [ ] **Reject** → removed from queue; version unchanged.
- [ ] **Policy Flag flip** (`adequate_provision_allowed`) → saved, audited, affects next Check.
- [ ] **Re-check running** after a bump.
- [ ] **Ads moved to Needs re-review vs none affected**: seeded Approved Ad → Needs re-review; a bump hitting nothing → "none affected".
- [ ] **Wrong role**: Marketer and Reviewer opening `/admin` → denied.

## Acceptance criteria

- [ ] Approving a drafted Rule change bumps the Rule Pack version
- [ ] Approved Ad that now produces a Finding is flagged Needs re-review

## Journeys

J4.

Last live result: NOT RUN

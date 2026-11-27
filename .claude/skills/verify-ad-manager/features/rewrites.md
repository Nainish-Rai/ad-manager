# Rewrites for Findings (#12)

Routes: `/ads/<id>` Finding → Rewrites · Roles: Marketer · Run: seeded and AI down

## States to prove

- [ ] **Generating**: open Rewrites on a Finding → generating rendering.
- [ ] **1–3 Rewrites offered**, each already re-checked.
- [ ] **Applied**: apply one → new Ad Version, Quick Check re-runs, the Finding is gone, no new Finding. db: Ad Version +1, Finding resolved by Rewrite.
- [ ] **None survived re-check**: explicit copy, never an empty panel (needs a Finding hard to rewrite; record the phrase).
- [ ] **Model unavailable**: AI-down run → error copy with retry.
- [ ] **Stale suggestions**: open Rewrites, edit the Ad text, return → suggestions marked stale or refreshed; applying a stale one is refused.

## Acceptance criteria

- [ ] A Finding shows a Rewrite that removes it without adding new ones
- [ ] No surviving candidate → UI says so

## Journeys

J2 (steps 4–5).

Last live result: NOT RUN

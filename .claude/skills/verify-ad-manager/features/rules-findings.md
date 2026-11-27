# Rule Packs, Findings and Verdict per Layer (#4, Precedents #7)

Routes: `/ads/<id>` Findings panel and Check result · Roles: Marketer, Reviewer · Run: seeded and AI down

## States to prove

- [ ] **Check running**: submit an Ad → running rendering with busy marker.
- [ ] **Completed**: Findings listed with Severity S1–S4, Layer, span highlighted, Rule citation with source text and effective date.
- [ ] **Completed with gaps**: AI-down run, submit "same active ingredient as Wegovy" → lexicon Findings still shown, coverage note says the judge was skipped. Never "no issues".
- [ ] **Model output failed validation**: only reachable if the app exposes a trigger; otherwise NOT RUN with reason.
- [ ] **Rule Pack version shown** on results. db: Check row records Rule Pack versions, model id, prompt hash.
- [ ] **Low confidence shown as S4** "possible issue": needs a borderline phrase; record the phrase used.
- [ ] **Verdict per Layer**: any S1 → Blocked; any S2/S3 → Non-compliant; only S4 → Compliant—review pending; overall = worse Layer. Use seeded Ads per state.
- [ ] **Never plain "Compliant"**: a clean Ad reads "Compliant — review pending" until approved.
- [ ] **Precedent card** (#7): an S1 sameness Finding shows "FDA cited similar wording in <company> letter, <date>" with a working link. NOT RUN until #7 data is seeded or scraped.
- [ ] **Stale Check**: Rule Pack bumped since the Check (see rule-change-queue) → result marked stale.

## Acceptance criteria

- [ ] "same active ingredient as Wegovy" → S1 Regulatory Finding, span highlighted, citation
- [ ] "Are you struggling with your weight?" → Platform (Meta) Finding
- [ ] MiniMax unavailable → Check completes with lexicon Findings; coverage says judge skipped
- [ ] Verdict per Layer follows the Severity rule

## Journeys

J2 (steps 2–3).

Last live result: NOT RUN

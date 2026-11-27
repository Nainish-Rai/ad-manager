# Notifications and digests (#21)

Routes: inbox in the app shell · Roles: Marketer, Reviewer · Run: seeded

## States to prove

- [ ] **No notifications**: empty run → empty inbox.
- [ ] **Review requested** → Reviewer inbox entry after J2 submit.
- [ ] **Changes requested** → author inbox entry.
- [ ] **Approved** → author inbox entry (J3).
- [ ] **Needs re-review** → entry after J4.
- [ ] **Unread vs read**: open an entry → marked read; reload persists.
- [ ] **Digest with matches vs weekly summary**: email logged to console (`app.log`); a day with a matching update → daily digest; no match → no daily digest, weekly summary only.

## Acceptance criteria

- [ ] Requesting changes notifies the author in the inbox
- [ ] A day without matches produces no daily digest

## Journeys

J3 (step 5); extend J4.

Last live result: NOT RUN

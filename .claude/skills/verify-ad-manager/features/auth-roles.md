# Auth and roles (#3)

Routes: `SIGNIN_PATH`, sign-up, `/dashboard` `/studio` `/ads` `/reviews` `/radar` `/claims` `/settings` `/onboarding` `/admin`
Roles: signed out, Marketer, Reviewer, Admin · Run: seeded and empty

## States to prove

- [ ] **Signed out**: open any app route in a fresh session → redirected to sign-in; no app data rendered.
- [ ] **Sign up with email and password**: fresh email on an empty run → an Organization is created and the user lands on the Dashboard placeholder. db: user, organization, member rows.
- [ ] **Signed in without Organization**: if the UI can reach it (e.g. invited member before accepting), expect a guided rendering, not a crash. NOT RUN with reason if unreachable.
- [ ] **Signed in as Marketer / Reviewer / Admin**: sign in as each seeded account → navigation shows only what the role may use; name and role visible.
- [ ] **Wrong role**: Marketer opens `/admin` and `/reviews` by URL → denied rendering with copy, not blank, not a 500.
- [ ] **Session expired**: `cookies clear` mid-flow, then act → sign-in redirect, no partial write.
- [ ] **Placeholder empty states**: every screen in the nav opens with an empty state, never a blank page (empty run).
- [ ] **Bad credentials**: wrong password on sign-in → error copy, stays on form.
- [ ] **No Google sign-in**: no Google button anywhere (decision on #1, #23 closed).

## Acceptance criteria

- [ ] Sign up with email → Organization → Dashboard placeholder
- [ ] Every nav screen opens a placeholder with an empty state

## Journeys

J1 (sign-up step). Every journey signs in through the form.

Last live result: NOT RUN

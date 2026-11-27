# Onboarding: site scan first, Product Profile second (#14)

Routes: sign-up, `/onboarding` · Roles: new user (becomes Admin/Marketer) · Run: empty (Destination fixture server)

## States to prove

- [ ] **Sign-up asks only email, password, website**.
- [ ] **Scan running** with progress copy.
- [ ] **Findings from homepage** with Precedents and Rewrites, no other input.
- [ ] **No Findings with full coverage vs gaps**: `clean` fixture → clean with full coverage; homepage fixture → "N checks skipped because we don't know your product yet".
- [ ] **Site unreachable or JS-only**: closed port or `js-only` fixture → offers paste an ad or sample GLP-1 ad.
- [ ] **Paste an ad / try sample**: fallback path produces a Check in under a minute.
- [ ] **Profile pre-fill**: fields pre-filled; uncertain fields marked.
- [ ] **Confirm Profile → re-check** enables skipped checkers.
- [ ] **Optional steps**: upload safety info or Approved Claims, invite Reviewer, choose Radar products; each skippable.
- [ ] **User skips steps** → lands in the app; skipped steps reachable later.
- [ ] **Returning user resumes** where they left (sign out mid-flow, sign in).
- [ ] **Habit events**: db rows for first Finding seen, Profile confirmed, Reviewer invited.
- [ ] **AI down**: AI-down run → scan reports judge skipped in coverage; pre-fill failure lets the user fill by hand.

## Acceptance criteria

- [ ] New user entering a website sees homepage Findings without other input
- [ ] Confirming the pre-filled Profile re-runs the Check and enables skipped checkers
- [ ] Inviting a Reviewer creates a pending member with the Reviewer role
- [ ] Habit events recorded for each step

## Journeys

J1.

Last live result: NOT RUN

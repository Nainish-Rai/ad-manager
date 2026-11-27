# Journeys

A journey is a user goal driven end to end across features, written as a
markdown step list. Run every journey whose **Features** intersect the scope
before driving single states. A journey PASSes only when every `expect` held
and every `db` readback matched; one failed step makes it FAIL with the
remaining steps NOT RUN.

## Format

```md
### J<n> <slug>
Features: <feature files>   Roles: <roles>   Run: seeded | empty | AI down
Pre: <seed fixtures or earlier journey it needs>

1. <role> <action in user words>
   expect: <visible copy or control state that must hold>
   shot: <feature>-<state>.png
   db: <read-only query and expected result>
```

Steps name intent and expected copy, not refs: refs change every run. Add a
journey when a new cross-feature path proves its worth; keep each one under
~15 steps. Append below, never rewrite an existing journey to make it pass.

## Core journeys

### J1 onboarding-scan
Features: onboarding, destination, brands-product-profile, auth-roles   Roles: new user   Run: empty
Pre: Destination fixture `homepage` URL.

1. Visitor opens `/` and signs up with a fresh email, password and the fixture homepage as company website.
   expect: no other field required; lands in onboarding with scan progress copy
   shot: onboarding-scan-running.png
2. Wait for the scan to finish.
   expect: Findings from the homepage text, each with Severity and Layer; "N checks skipped because we don't know your product yet"
   shot: onboarding-scan-results.png
   db: one Check row for the onboarding scan with coverage listing skipped checkers
3. Open the Product Profile step.
   expect: fields pre-filled from the scan; uncertain fields visibly marked
   shot: onboarding-profile-prefill.png
4. Confirm the Profile.
   expect: re-check runs; skipped count drops; newly enabled Findings appear
   shot: onboarding-recheck.png
   db: Product Profile row saved; habit events `first Finding seen` and `Profile confirmed`
5. Invite a Reviewer by email.
   expect: confirmation copy; member listed as pending Reviewer
   db: pending member with role Reviewer; habit event `Reviewer invited`
6. Sign out, sign back in.
   expect: resumes where it left off, not at step 1

### J2 marketer-blocked-rewrite-submit
Features: ads-editor, rules-findings, rewrites, review   Roles: marketer   Run: seeded
Pre: Brand "Verify GLP-1 (compounded)".

1. Marketer opens Ads, creates a Meta Ad for that Brand.
   expect: editor with primary text, headline, description, image, counters
2. Types primary text "Same active ingredient as Wegovy, delivered to your door."
   expect: after the pause, Quick Check shows an S1 Regulatory Finding with the span highlighted and a cited Rule
   shot: ads-quickcheck-s1.png
3. Clicks Submit.
   expect: full Check runs; overall Verdict Blocked; Submit refused with the `blocked` copy
   shot: ads-blocked.png
   db: new Ad Version; Check `completed` with Rule Pack versions and model id; Ad state Blocked
4. Opens the S1 Finding's Rewrites.
   expect: 1–3 Rewrites, or the explicit "none survived re-check" copy
   shot: rewrites-offered.png
5. Applies one Rewrite.
   expect: new Ad Version; Quick Check re-runs; the S1 Finding is gone and no new Finding appears
   db: Ad Version count +1; the prior Finding marked resolved by Rewrite
6. Submits again.
   expect: Compliant—review pending moves to In review, or Non-compliant asks for a Justification per S2/S3 Finding; supply them and submit
   shot: ads-in-review.png
   db: Ad state In review; Review row `pending` on this Ad Version; audit entries for each step

### J3 reviewer-approve-reauth
Features: review-signature-audit, notifications   Roles: marketer, reviewer   Run: seeded
Pre: J2 done, or the seeded In review Ad authored by `marketer`.

1. Reviewer (session `-b`) opens Reviews.
   expect: queue sorted by Severity; the Ad listed
   shot: reviews-queue.png
2. Opens the Ad.
   expect: Ad Version, Findings by Layer, Justifications, Destination results, diff from prior version
3. Clicks Approve, enters a wrong password.
   expect: `reauth_failed` copy; Ad still In review
   db: no approved Review row
4. Approves with the right password and a praise comment.
   expect: signature meaning "Approved for use" recorded; Ad shows Approved by <Reviewer>
   shot: reviews-approved.png
   db: Review `approved` with signer, meaning and timestamp on that exact Ad Version; audit entry
5. Marketer (session 1) reloads the Ad.
   expect: "Approved by <Reviewer>" with the praise comment; inbox entry Approved

### J4 rule-change-needs-rereview
Features: rule-change-queue, rules-findings, dashboard   Roles: admin, reviewer   Run: seeded
Pre: seeded Approved Ad and seeded drafted Rule change that hits it.

1. Admin opens `/admin` rule-change queue.
   expect: the drafted Rule change with its source Regulatory Update
   shot: admin-queue.png
2. Approves it.
   expect: Rule Pack version bumped and shown; re-check of Approved Ads runs
   db: rule pack version +1; audit entry
3. Wait for the re-check.
   expect: the seeded Approved Ad becomes Needs re-review; an unaffected Approved Ad (if seeded) stays Approved
   shot: ads-needs-rereview.png
   db: Ad state Needs re-review; new Check records the new Rule Pack version
4. Reviewer opens the Dashboard.
   expect: Needs re-review count includes the Ad and links to it

### J5 export-approved-ad
Features: export, review-signature-audit   Roles: marketer   Run: seeded
Pre: seeded Approved Ad (or J3 done).

1. Marketer opens a non-approved Ad.
   expect: export not offered, or refused with `not_approved` copy
   shot: export-denied.png
2. Opens the Approved Ad and clicks copy on the headline.
   expect: "Copied" confirmation; clipboard holds the exact headline
3. Downloads the ZIP.
   expect: ZIP contains creatives, a bulk-upload CSV and an approval certificate PDF naming the Ad Version, Findings, Rule Pack versions and Reviewer signature
   shot: export-zip.png
   db: export row and audit entry with actor and Ad Version

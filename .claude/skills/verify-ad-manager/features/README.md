# Feature map

Lookup from a changed issue or route to the states that must be proven. Start
from [the skill](../SKILL.md). Open only the files the change touches; this is
not a checklist to run in full.

| Feature | Issue | Routes | Last live result |
| --- | --- | --- | --- |
| [Auth and roles](auth-roles.md) | #3 | sign-in, sign-up, every screen placeholder | NOT RUN |
| [Rule Packs and Findings](rules-findings.md) | #4 (Precedents #7) | `/ads/<id>` Findings panel | NOT RUN |
| [Ads editor, lifecycle, Quick Check](ads-editor.md) | #5 | `/ads`, `/ads/<id>` | NOT RUN |
| [Brands and Product Profile](brands-product-profile.md) | #6 | `/settings` | NOT RUN |
| [Destination scan](destination.md) | #8 | `/ads/<id>` | NOT RUN |
| [Image checks](image-checks.md) | #9 | `/ads/<id>` | NOT RUN |
| [Approved Claims](approved-claims.md) | #10 | `/claims` | NOT RUN |
| [Review, signature, audit](review-signature-audit.md) | #11 | `/reviews`, `/reviews/<id>` | NOT RUN |
| [Rewrites](rewrites.md) | #12 | `/ads/<id>` | NOT RUN |
| [Radar](radar.md) | #13 | `/radar` | NOT RUN |
| [Onboarding](onboarding.md) | #14 | `/onboarding` | NOT RUN |
| [Dismissals](dismissals.md) | #15 | `/reviews/<id>` | NOT RUN |
| [Export](export.md) | #16 | `/ads/<id>` | NOT RUN |
| [Studio generation](studio.md) | #17 | `/studio` | NOT RUN |
| [Rule-change queue](rule-change-queue.md) | #18 | `/admin` | NOT RUN |
| [Dashboard](dashboard.md) | #19 | `/dashboard` | NOT RUN |
| [Data export](data-export.md) | #20 | `/settings` | NOT RUN |
| [Notifications](notifications.md) | #21 | inbox (shell) | NOT RUN |
| [Performance CSV](performance-csv.md) | #22 | `/ads`, `/studio` | NOT RUN |
| [Theme](theme.md) | #24 | every screen | NOT RUN |
| [Eval labeling](eval-labeling.md) | #25 | `/admin` | NOT RUN |

Sub-routes (`/<id>`) are expected shapes: on the F0 foundation only the
top-level pages exist. Confirm against `src/app/` when the slice lands and
correct the file. Seeded ids for `<id>` are in `run.json` under `fixtures`.

**Last live result** is history, not a verdict on new source. Every changed
state starts NOT RUN until this run's evidence proves it. One narrow run
updates only the states it covered ([Maintenance](../references/maintenance.md)).

## Every feature, every slice (#2)

Each feature file lists its own states. These apply to every screen too; prove
the ones the change touches:

- **Async view**: idle, loading, streaming, empty, success, partial, stale,
  error with retry, denied each has a distinct rendering, never a blank screen.
- **Empty vs clean vs unknown vs failed**: "no Ads yet", "checked and clean",
  "not checked yet" and "check failed" look different; "no issues" only with
  complete coverage.
- **Reasons**: every refusal shows the copy for its Reason (`blocked`,
  `stale_version`, `author_cannot_review`, `missing_justification`,
  `reauth_failed`, `not_approved`, …), never a raw code or stack trace.
- **Buttons follow `allowedActions`**: an action the service would deny is not
  offered; a forced attempt (direct URL, stale tab) still returns its Reason.
- **Session expired mid-action**: redirect to sign-in, no partial write.

## Feature file shape

Routes · Roles · Run variant · States to prove (checkbox, trigger → expect) ·
Acceptance criteria · Journeys · Last live result. Keep the states list equal to
the issue's States section plus the #2 implicit states that bite there; add
states the UI shows that the issue missed.

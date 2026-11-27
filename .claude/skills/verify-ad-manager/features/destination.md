# Destination scan and pixel check (#8)

Routes: `/ads/<id>` Destination field and results · Roles: Marketer; Reviewer sees results · Run: seeded (Destination fixture server)

Use `fixtures.destinations` URLs from `run.json`; unreachable is `http://127.0.0.1:9/`.

## States to prove

- [ ] **No Destination**: Ad without URL → Destination section says none added, coverage notes it.
- [ ] **Fetching**: submit with the `timeout` fixture and screenshot while busy.
- [ ] **Reached**: `violating` fixture → Findings labeled as Destination with the landing-page span.
- [ ] **Redirected**: `redirect` fixture → final URL shown.
- [ ] **Unreachable**: closed port → coverage gap, never clean.
- [ ] **Blocked (403 / robots)**: `403` and `robots` fixtures → blocked state, coverage gap.
- [ ] **Timed out**: `timeout` fixture → timed-out state, coverage gap.
- [ ] **JS-only page with no text**: `js-only` fixture → coverage gap, not "clean".
- [ ] **Pixel → S3**: `pixel` fixture → S3 health-data tracking Finding.
- [ ] **Clean page**: `clean` fixture → no Destination Findings with full coverage.

## Acceptance criteria

- [ ] Ad with a Destination shows landing-page Findings labeled Destination
- [ ] Page with a Meta Pixel yields an S3 tracking Finding
- [ ] Unreachable or JS-only page reported as a coverage gap, never clean

## Journeys

J1 (homepage scan uses the scanner).

Last live result: NOT RUN

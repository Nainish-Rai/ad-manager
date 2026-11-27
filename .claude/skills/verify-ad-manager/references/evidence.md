# Evidence

A state is PASS only with three things from **this run**: the action, the
settled result on screen, and for any write a fresh DB readback. A screenshot,
a redirect, `✓ Done` or a passing build alone proves nothing.

## Where evidence goes

Outside the repo, mode 700:

```
~/.ad-manager-verify/<run-id>/
  run.json        run metadata and seeded passwords (mode 600, never shared)
  app.log         dev server output
  seed.log
  screens/        <feature>-<state>.png, settled
  snapshots/      <feature>-<state>.txt (agent-browser snapshot)
  db/             <feature>-<state>.txt (query + output)
  downloads/      exports, ZIP contents listing
  coverage.md     one row per state in scope
  report.md       the comment posted to the issue
```

Never commit any of it. Never copy `run.json` contents anywhere.

## Settled screenshots

Wait per [Driving](driving.md#wait-for-a-settled-state), then:

```sh
$AB screenshot "$EVID/screens/ads-blocked.png"
$AB snapshot -c > "$EVID/snapshots/ads-blocked.txt"
```

Open each screenshot and check it shows the state named in its filename; a
spinner, a sign-in page or a stale frame is not evidence. Use `--full` (or
`scrollintoview` first) when the proof is below the fold. Capture before and
after for transitions.

## DB readback

Read the run's copy only, read-only:

```sh
q() { sqlite3 -readonly -header "$DB" "$1" | tee -a "$EVID/db/$2.txt"; }
q "select id, state, current_version_number from ads order by updated_at desc limit 5;" ads-blocked
q "select count(*) from ad_versions where ad_id = '<id>';" rewrites-applied
q "select actor_id, action, created_at from audit_log where subject_id = '<id>' order by created_at;" review-approved
```

Tables (from `src/server/db/schema/`): Better Auth's `user`, `session`,
`account`, `member`, `invitation`, `organization`; `brands`,
`product_profiles`, `source_documents`, `approved_claims`; `briefs`, `ads`,
`ad_versions` (`fields` is JSON); `checks`, `findings`, `dismissals`,
`justifications`; `reviews`; `rule_packs`, `rules`, `precedents`,
`policy_flags`, `organization_rule_packs`; `regulatory_updates`,
`rule_changes`, `radar_watches`; `exports`; `audit_log` (`subject_type`,
`subject_id`, `actor_id`), `habit_events`, `notifications`; `workflow_steps`.
Timestamps are integer milliseconds. When a slice adds a table, check
`sqlite3 -readonly "$DB" .tables` and `.schema <table>` and update this list.
Readback proves persistence: reload the page too, and check both agree. Never
write to the DB to create a state; drive it through the UI or the seed.

Audit trail entries are append-only: a readback that shows an update or delete
of an audit row is a FAIL even if the UI looks right.

## Coverage table

One row per state in scope, kept in `$EVID/coverage.md` and posted as the
report body:

```md
| Feature | State / criterion | Role | Trigger | Result | Evidence |
| --- | --- | --- | --- | --- | --- |
| ads-editor | Blocked submit refused | marketer | J2 step 3 | PASS | screens/ads-blocked.png, db/ads-blocked.txt |
| ads-editor | stale_version two tabs | marketer | tab new | FAIL | screens/ads-stale.png: saved silently, no reload offer |
| rules-findings | judge skipped coverage note | marketer | AI-down run | BLOCKED | AI-down launch failed, see app.log |
| destination | timed out | marketer | — | NOT RUN | Destination scan not built yet |
```

- **PASS**: every expectation held, evidence listed.
- **FAIL**: product behavior differs from the issue; name the observed behavior.
- **BLOCKED**: could not reach the state (env, fixture, harness); name the blocker.
- **NOT RUN**: in scope but not attempted; say why.

Head the table with run id, commit SHA (`git rev-parse HEAD`), branch, run
variant and date. Never mark a feature PASS from one state; each row stands
alone.

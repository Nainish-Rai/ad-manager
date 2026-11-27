# Diagnose a failed drive

Keep the failing screenshot, snapshot and logs. Never change an expectation,
rerun a write whose outcome is unknown, switch accounts or retry until green.
Check the [failure ledger](failures.md) first: a known symptom has a **Now**.

## Start here

```sh
tail -50 "$EVID/app.log"
grep -iE 'error|unhandled|compil' "$EVID/app.log" | tail -20
$AB console; $AB errors
$AB get url; $AB snapshot -c | head -40
```

## Observation table

| Observation | Next check | Boundary |
| --- | --- | --- |
| First visit to a route times out, `app.log` shows compiling | Wait, reload once | Cold compile, not a product failure |
| Launch never ready | `app.log`, port still free, migrations in `seed.log` | BLOCKED; fresh run id after fixing |
| Sign-in rejected for a seeded account | `seed.log`, users table readback | Seed bug (BLOCKED) or auth bug (FAIL); never try other credentials |
| Element missing or ambiguous | Fresh `snapshot -i`, role and permission, current Ad identity | Wrong role hides actions by design; do not pick the first match |
| Empty list | Busy marker gone? Error rendering? DB count | Empty, error and denied must look different (#2); a blank list with rows in DB is a FAIL |
| Check stuck `running` | `app.log` for workflow errors; leave and return; DB Check state | Stuck after 3 min with no log progress is a FAIL |
| "No issues" shown | Coverage panel: any skipped or failed checks? | "No Findings" with incomplete coverage is a FAIL (#2) |
| AI error in a seeded run | `MINIMAX_API_KEY` loaded? (`[ -n "$MINIMAX_API_KEY" ] && echo set`) | Key missing = BLOCKED env; provider outage = note it, AI-dependent states BLOCKED |
| Write did not appear | Reload, DB readback, `app.log` for the request | Unknown outcome: read state before any repeat |
| `.next` lock or EADDRINUSE | Another dev server in this checkout or port | Use the harness or another worktree; never kill another run's process |
| `database is locked` | Another writer on the same file | Run DB must be the run's copy only |
| Streaming never finishes | Network tab via `$AB network requests --filter api`, `app.log` | Record time waited; FAIL if the issue promises a terminal state |

A repaired environment is not a repaired product: rerun the failed state's
assertion on a fresh run before changing its result. Record the new symptom in
[failures.md](failures.md) per [Maintenance](maintenance.md).

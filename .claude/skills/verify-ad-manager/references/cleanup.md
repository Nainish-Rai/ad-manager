# Cleanup

Clean up on success and failure. The EXIT trap set at launch
([Setup](setup.md)) is the safety net; run cleanup explicitly too.

## Cleanup a run

```sh
agent-browser --session "$RUN_ID" close
agent-browser --session "$RUN_ID-b" close
$VERIFY_CLEANUP                                  # marks run.json cleaned; idempotent
# by hand: kill -TERM -- -"$APP_PID"; rm -rf "$TMP"
#          jq '.status="cleaned"' "$EVID/run.json" > "$EVID/run.tmp" && mv "$EVID/run.tmp" "$EVID/run.json"
```

Done when all hold:

- `lsof -nP -iTCP:"$PORT" -sTCP:LISTEN` prints nothing (also the fixture server port).
- `agent-browser session list` shows neither run session.
- The temp dir is gone; the evidence dir still has `screens/`, `db/` and `coverage.md`.
- The developer's `DB_FILE` was never opened for writing.

A second cleanup is harmless.

## Stale runs

```sh
pnpm -s verify:cleanup --stale          # runs not cleaned whose processes are gone
pnpm -s verify:cleanup --run-id <id>    # then clean each one
```

The harness records each process's pid, process group, `ps` start time and
command line in `run.json` and checks all of them before signalling.

Signal a recorded pid only when `ps` shows it is still the dev server started
for that run (command line and start time match). A pid reused by another
process is left alone and the run marked cleaned with a note. Stop processes by
recorded pid or process group only; killing `next` or `node` by name can take
down the developer's own `pnpm dev` or another run.

Evidence dirs are kept until the report is posted and the feature's Last live
result points at them. Delete old ones by hand when no report links them.

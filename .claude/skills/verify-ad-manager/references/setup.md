# Isolated run: launch, seed, variants

Every verification drives its **own run**: a copy of the SQLite DB in a temp
dir, the dev server on a free port, seeded accounts for each role, its own
agent-browser sessions and an evidence dir. Writes land only in the copy, so no
fixture needs restoring and parallel runs never collide.

## Placeholders (fill when #3 and #26 merge)

This table is the single source for app commands. Everything else in the skill
uses these names. Replace each `TBD` with the real value from the merged
`package.json`, `.env.example` and README, then delete this sentence.

| Name | Meaning | Value |
| --- | --- | --- |
| `VERIFY_LAUNCH` | Harness launch, prints run JSON ([#26](https://github.com/Nainish-Rai/ad-manager/issues/26)) | TBD, expected `pnpm verify:launch` |
| `VERIFY_CLEANUP` | Harness cleanup by run id (#26) | TBD, expected `pnpm verify:cleanup --run-id "$RUN_ID"` |
| `DEV_CMD` | Dev server command (#3) | TBD, expected `pnpm dev` |
| `DB_ENV` | Env var naming the SQLite file (#3) | TBD, e.g. `DATABASE_URL=file:$DB` (points at the run's copy) |
| `DB_FILE` | Developer DB path, the copy source (#3) | TBD |
| `MIGRATE_CMD` | Apply Drizzle migrations to `DB_ENV` (#3) | TBD, e.g. `pnpm db:migrate` |
| `SEED_CMD` | Seed role accounts and fixtures (#26) | TBD |
| `SIGNIN_PATH` | Sign-in route (#3) | TBD, e.g. `/sign-in` |
| `FIXTURES_DIR` | Fixture images, PDFs, CSVs (#26) | TBD, expected `scripts/verify/fixtures/` |

Until #26 merges, launch by hand (below). Until #3 merges there is no app:
every state is NOT RUN.

## Prerequisites

Node and pnpm matching the lockfile, `pnpm install --frozen-lockfile` done in the
checkout, `sqlite3`, `lsof`, `agent-browser` 0.42+ (`agent-browser --version`).
Load the MiniMax key into the environment without printing it:

```sh
set -a; source ~/.config/ad-manager/secrets.env; set +a
```

Never `cat`, `echo` or log that file or the variable.

## Launch with the harness (#26)

```sh
RUN_ID="v-$(date +%Y%m%d-%H%M%S)-<issue>"            # fresh per launch, even after a failure
EVID=~/.ad-manager-verify/$RUN_ID
$VERIFY_LAUNCH --run-id "$RUN_ID" > /dev/null        # writes $EVID/run.json (mode 600)
trap '$VERIFY_CLEANUP; agent-browser --session "$RUN_ID" close; agent-browser --session "$RUN_ID-b" close' EXIT
URL=$(jq -r .url "$EVID/run.json"); DB=$(jq -r .dbPath "$EVID/run.json")
curl -s -o /dev/null -w '%{http_code}\n' "$URL$SIGNIN_PATH"   # expect 200
```

Read accounts with `jq -r '.accounts.reviewer.email' "$EVID/run.json"`; pass
passwords straight into `agent-browser fill` from `jq`, never echo them.

## Launch by hand (until #26 merges)

```sh
RUN_ID="v-$(date +%Y%m%d-%H%M%S)-<issue>"
EVID=~/.ad-manager-verify/$RUN_ID; mkdir -p "$EVID"/{screens,snapshots,db,downloads}; chmod 700 "$EVID"
TMP=$(mktemp -d); DB=$TMP/app.db
cp "$DB_FILE" "$DB"                                   # or start empty and run $MIGRATE_CMD
PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
URL=http://127.0.0.1:$PORT
( export $DB_ENV; $MIGRATE_CMD && $SEED_CMD ) > "$EVID/seed.log" 2>&1
set -m; ( export $DB_ENV; exec $DEV_CMD --hostname 127.0.0.1 --port "$PORT" ) > "$EVID/app.log" 2>&1 &
APP_PID=$!; set +m
jq -n --arg id "$RUN_ID" --arg url "$URL" --arg db "$DB" --arg tmp "$TMP" --argjson pid "$APP_PID" \
  '{runId:$id,url:$url,dbPath:$db,tmpDir:$tmp,pid:$pid,status:"running"}' > "$EVID/run.json"; chmod 600 "$EVID/run.json"
trap 'kill -TERM -- -$APP_PID 2>/dev/null; agent-browser --session "$RUN_ID" close; agent-browser --session "$RUN_ID-b" close; rm -rf "$TMP"' EXIT
until curl -sf -o /dev/null "$URL$SIGNIN_PATH"; do sleep 2; done   # first compile can take a minute
```

`set -m` puts the dev server in its own process group so the trap stops it and
its children only. A second `next dev` in the same checkout fights over `.next`:
run one hand launch per checkout, or use a separate worktree. The harness (#26)
removes this limit.

Without seed (#26 not merged), create accounts through the UI sign-up form and
record them in `run.json` by hand; promote roles from the Admin's Settings.

## Seed contract

What journeys and feature files assume exists after `SEED_CMD` (#26 defines it):

| Fixture | Use |
| --- | --- |
| Accounts `marketer`, `marketer2`, `reviewer`, `admin` in one Organization | Each role; `marketer2` for "another author" |
| Brand "Verify GLP-1 (compounded)", complete Product Profile, no certification on file | S1 sameness, disclosure and certification Findings |
| Second Brand, compounding status unknown | Skipped checks, incomplete Profile |
| Source PDF + two Approved Claims on a page | Claim matched / unmatched |
| One Ad per state: Draft, Blocked, Non-compliant, Compliant—review pending, In review, Approved | Lifecycle, queue, export |
| In review Ad Version authored by `reviewer` | `author_cannot_review` |
| Regulatory Update with a drafted Rule change hitting the Approved Ad | Rule-change queue, Needs re-review |
| Destination fixture server URLs (clean, pixel, violating, JS-only, 403, robots, redirect, timeout, homepage) | Destination and onboarding states |
| Images, PDFs, CSVs in `FIXTURES_DIR` | Upload states |

Unreachable Destination needs no server: `http://127.0.0.1:9/`.

## Run variants

Launch a separate run for each; env is fixed per process.

| Variant | How | Reaches |
| --- | --- | --- |
| Seeded (default) | as above | Most states |
| Empty org | harness `--empty`, or migrate without seed and sign up fresh | No Brands, no Ads, no notifications, brand-new dashboard, onboarding |
| AI down | harness `--no-ai`, or start the dev server with `env -u MINIMAX_API_KEY` | Judge skipped, model unavailable, vision gap, Rewrites and Studio failures |

Never fake AI-down with a wrong key you invent and then report rate limits; an
unset key is the defined trigger. Rate-limit and timeout states stay NOT RUN
unless the app exposes a switch for them.

# Isolated run: launch, seed, variants

Every verification drives its **own run**: a copy of the SQLite DB in a temp
dir, the dev server on a free port, seeded accounts for each role, its own
agent-browser sessions and an evidence dir. Writes land only in the copy, so no
fixture needs restoring and parallel runs never collide.

## Commands

This table is the single source for app commands. Everything else in the skill
uses these names.

| Name | Meaning | Value |
| --- | --- | --- |
| `VERIFY_LAUNCH` | Harness launch, prints run JSON ([#26](https://github.com/Nainish-Rai/ad-manager/issues/26)) | `pnpm -s verify:launch` (flags `--run-id ID`, `--no-ai`, `--empty`) |
| `VERIFY_CLEANUP` | Harness cleanup by run id | `pnpm -s verify:cleanup --run-id "$RUN_ID"` (`--stale` lists forgotten runs) |
| `DEV_CMD` | Dev server command | `pnpm dev` |
| `DB_ENV` | Env var naming the SQLite file | `DATABASE_URL=file:$DB` (points at the run's copy) |
| `DB_FILE` | Developer DB path | `local.db` in the checkout root (the default when `DATABASE_URL` is unset). The harness never opens it: it migrates a fresh DB in the run's temp dir |
| `MIGRATE_CMD` | Apply Drizzle migrations to `DB_ENV` | Automatic: the server migrates at start (`src/instrumentation.ts`); the harness migrates before seeding. By hand: `pnpm db:migrate` |
| `SEED_CMD` | Seed role accounts and fixtures | `pnpm -s verify:seed --db "$DB" --out "$EVID/seed.json" --destinations <fixture-base-url>` (passwords only in `--out`, mode 600; refuses a seeded DB) |
| `SIGNIN_PATH` | Sign-in route | `/sign-in` |
| `FIXTURES_DIR` | Fixture images, PDFs, CSVs | `scripts/verify/fixtures/` (paths also under `fixtures.files` in `run.json`) |

`pnpm -s` keeps pnpm's banner off stdout so it is one JSON object. Launch takes
about 10 s on a warm checkout; the first page compile adds more.

## Prerequisites

Node and pnpm matching the lockfile (Node 22.18+: the seed imports
`src/server/rules/seed.ts` directly), `pnpm install --frozen-lockfile` done in the
checkout, `sqlite3`, `lsof`, `agent-browser` 0.42+ (`agent-browser --version`).
Load the MiniMax key into the environment without printing it:

```sh
set -a; source ~/.config/ad-manager/secrets.env; set +a
```

Never `cat`, `echo` or log that file or the variable.

## Launch with the harness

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

## Launch by hand (fallback)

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
its children only. A second `next dev` in the same checkout fights over `.next`
(Next 16 locks it): run one hand launch per checkout, or use the harness, which
gives each run its own build dir (`VERIFY_DIST_DIR` under
`node_modules/.cache/ad-manager-verify/`, with a per-run tsconfig under
`.next/verify/`, read by `next.config.ts`).

## Seed contract

What journeys and feature files assume exists after `SEED_CMD`. Seed ids are
fixed (`00000000-0000-4000-8000-000000000NNN`) and printed under `fixtures` in
`run.json`: `fixtures.ads.<key>.adId`, `fixtures.brands.glp1.id`, and so on.
To add a fixture, append to the lists in `scripts/verify/seed.mjs` (`ACCOUNTS`,
`BRANDS`, `APPROVED_CLAIMS`, `ADS`) or `destination-server.mjs` (`DESTINATIONS`).

| Fixture | Use |
| --- | --- |
| The app's Rule Packs (FDA, FTC, Meta, Google from `src/server/rules/seed.ts`), inserted before anything else | Seeded Findings and the Rule change carry real Rule ids, as a full Check writes them, so Precedents and Rewrites behave as after a real Check |
| Accounts `marketer`, `marketer2`, `reviewer`, `admin` in Organization "Verify Health Co" | Each role; `marketer2` for "another author" |
| Account `operator` (in `OPERATOR_EMAILS`), Admin of a separate Organization "Verify Concierge" | Rule-change queue, Policy Flags, cross-Organization isolation |
| Brand "Verify GLP-1 (compounded)", complete Product Profile, no certification on file | S1 sameness, disclosure and certification Findings |
| Second Brand, compounding status unknown | Skipped checks, incomplete Profile |
| Source PDF + two Approved Claims on a page | Claim matched / unmatched |
| One Ad per state: Draft, Blocked (S1), Non-compliant (S2, S3), Compliant—review pending (S4), In review, Approved (signed Review) | Lifecycle, queue, export; Meta channel, completed full Checks |
| In review Ad Version authored by `reviewer` | `author_cannot_review` |
| Regulatory Update with a drafted Rule change (`add_rule`, lexicon "doctor-trusted") hitting the Approved Ad's headline | Rule-change queue, Needs re-review |
| Destination fixture server URLs (clean, pixel, violating, JS-only, 403, robots, redirect, timeout, homepage) | Destination and onboarding states |
| Images (text overlay "Lose 30 lbs", before/after, no text, oversized 26 MB generated per run, GIF wrong type), PDFs (text, image-only), CSVs (Meta matching seed Ads by Ad ID, Google, partial match, unrecognized columns) | Upload states |

Unreachable Destination is a closed port: `fixtures.destinations.unreachable`.
`fixtures.destinationStates` names the scan state each URL should produce.
The scanner refuses private addresses, so the harness sets
`DESTINATION_ALLOWED_PRIVATE_HOSTS` to the fixture server's and the closed
port's `host:port`; a hand launch must export the same before `$DEV_CMD`, or
every fixture comes back `blocked`. Any other private address is still refused.

## Run variants

Launch a separate run for each; env is fixed per process.

| Variant | How | Reaches |
| --- | --- | --- |
| Seeded (default) | as above | Most states |
| Empty org | harness `--empty` (no accounts either: sign up fresh), or migrate without seed | No Brands, no Ads, no notifications, brand-new dashboard, onboarding |
| AI down | harness `--no-ai` (sets the key empty so `.env.local` cannot refill it), or `MINIMAX_API_KEY= $DEV_CMD` | Judge skipped, model unavailable, vision gap, Rewrites and Studio failures |

Never fake AI-down with a wrong key you invent and then report rate limits; an
unset key is the defined trigger. Rate-limit and timeout states stay NOT RUN
unless the app exposes a switch for them.

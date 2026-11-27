# Verification harness

Isolated runs for the `verify-ad-manager` skill (`.claude/skills/verify-ad-manager/`): a fresh migrated
SQLite DB in a temp dir, seed data, Destination fixtures and `next dev` on free ports, each run in its own
process groups and Next build dir.

```sh
pnpm -s verify:launch [--run-id ID] [--no-ai] [--empty]   # prints run JSON (no passwords)
pnpm -s verify:cleanup --run-id ID                        # idempotent
pnpm -s verify:cleanup --stale                            # runs not cleaned whose processes are gone
pnpm -s verify:seed --db FILE --out FILE [--destinations URL] [--uploads DIR]
```

Each run writes `~/.ad-manager-verify/<runId>/` (mode 700): `run.json` (mode 600, the only place
passwords appear), `app.log`, `seed.log`, `destinations.log`, and empty `screens/`, `snapshots/`, `db/`,
`downloads/` for evidence. Cleanup keeps this dir and marks `run.json` `status: "cleaned"`.

| File                     | What                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `launch.mjs`             | Run lifecycle: run id, temp dir, migrate, seed, start servers, wait for `/sign-in` 200         |
| `seed.mjs`               | Accounts and fixtures. Append to `ACCOUNTS`, `BRANDS`, `APPROVED_CLAIMS` or `ADS` to add one   |
| `destination-server.mjs` | Destination fixture pages. Append to `DESTINATIONS` to add one                                 |
| `cleanup.mjs`            | Stops recorded process groups after checking command line and start time; never kills by name  |
| `lib.mjs`                | Shared helpers                                                                                 |
| `fixtures/`              | Images, PDFs and performance CSVs for upload states (the oversized image is generated per run) |

Isolation from a developer's `pnpm dev`: `launch` sets `VERIFY_DIST_DIR` (under
`node_modules/.cache/ad-manager-verify/<runId>`) and `VERIFY_TSCONFIG` (`.next/verify/<runId>.tsconfig.json`,
extending the repo's), which `next.config.ts` reads. Without them Next 16 refuses a second `next dev` in the
same checkout and rewrites `tsconfig.json`. `launch` also restores `next-env.d.ts`, which `next dev` points at
its build dir. Every env var the app reads (`DATABASE_URL`, `BETTER_AUTH_*`, `OPERATOR_EMAILS`, and
`MINIMAX_API_KEY` under `--no-ai`) is set explicitly so `.env.local` cannot override it.

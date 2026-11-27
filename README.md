<img src="assets/icon.svg" width="64" height="64" alt="">

# ad-manager

A workspace where telehealth Marketers create Ads and Reviewers sign off on them, with AI checking every Ad
against current US regulatory and platform rules. Spec: issue #1. Conventions: issue #2. Glossary: [CONTEXT.md](CONTEXT.md).

## Run locally

Requirements: Node 22+ and pnpm 10.

1. `pnpm install`
2. Create `.env.local` with the variables listed in `.env.example` (table below).
3. `pnpm dev`, then open http://localhost:3000.

The SQLite database (`local.db` by default) is created and migrated when the server starts. Choose
**Create an account** and you land on the Dashboard as the Admin of a new Organization. Invitees open
`/sign-up?invitation=<id>` and join the inviting Organization with the invited role; each person belongs to
one Organization. The rule-change queue (`/admin`) is global and open only to emails in `OPERATOR_EMAILS`.

| Variable             | Needed for  | Notes                                                     |
| -------------------- | ----------- | --------------------------------------------------------- |
| `DATABASE_URL`       | database    | libSQL URL; defaults to `file:local.db`                   |
| `BETTER_AUTH_SECRET` | sign-in     | random string, 32+ characters (`openssl rand -hex 32`)    |
| `BETTER_AUTH_URL`    | sign-in     | defaults to `http://localhost:3000`                       |
| `MINIMAX_API_KEY`    | AI features | MiniMax OpenAI-compatible API; never logged               |
| `OPERATOR_EMAILS`    | operators   | comma-separated emails allowed into the rule-change queue |

## Scripts

| Command                            | What it does                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm dev`                         | dev server                                                                        |
| `pnpm typecheck`                   | `tsc --noEmit`                                                                    |
| `pnpm lint`                        | ESLint, including `switch-exhaustiveness-check`                                   |
| `pnpm build`                       | production build                                                                  |
| `pnpm format`                      | Prettier                                                                          |
| `pnpm db:generate --name <change>` | new migration from the schema                                                     |
| `scripts/merge-gate.sh <pr>`       | rebase a PR on `origin/main` and run the gates; prints the head SHA, never merges |
| `pnpm ingest:regulatory`           | daily Radar ingest of every regulatory source; cron line in the script's header   |

There is no test suite yet, by decision; typecheck, lint and build are the gates, and CI runs all three.
`/states` (not in the navigation) shows every rendering of the shared async view for manual testing.
`/states/creatives` (not in the navigation) shows every state of the Ad image upload component.

## Where code lives

```
src/
  app/                    routes only; (app) needs a member of an Organization, (auth) is public
  features/<screen>/      screen components; shared/ holds the async view, message maps and the screen frame
  server/
    services/             one file per lane (owner issue in each file's header), one function per user intent
    domain/               pure: Result, roles, verdicts, explicit states, the Ad lifecycle table
    compliance/           pure engine: check(input) → CheckResult; checkers/index.ts is the checker list
    ai/                   MiniMax via the AI SDK; models.ts maps each task to a model
    auth/                 Better Auth (email + password, organization plugin) and requireActor(role?)
    db/                   Drizzle schema per area behind schema/index.ts, migrations
    generation/ destination/ regulatory/ export/ workflows/   filled by later slices
  ui/                     nainish-agents-kit components; ui/theme/ holds the theme tokens
```

## Shared files: add lines only

Parallel slices meet in a few files. Change them only by adding lines, so rebases conflict trivially:

- `src/server/db/schema/index.ts` (one `export *` per area schema file)
- `src/server/compliance/checkers/index.ts` (one checker per line)
- `src/features/shell/navigation.ts` (one screen per line)
- `src/features/shared/messages/index.ts` (one area per line)

Migrations: each slice generates its own (`pnpm db:generate --name <slice>`) after rebasing on `main`, so the
Drizzle journal stays linear. If two slices race, the second one regenerates after rebasing.

## Theme

Light only for the MVP: no dark styles and no toggle. `src/ui/theme/glaze.css` is the Glaze theme from
nainish-agents-kit (the `/r/glaze/theme.json` registry item), kept byte-for-byte with the kit and imported once in
`src/app/globals.css`, which also holds the app-only roles (`sidebar`). Fonts are Geist and Geist Mono; Glaze's
licensed PP Neue Montreal wins wherever it is installed. Components in `src/ui/` read only theme tokens and carry no
`dark:` classes.

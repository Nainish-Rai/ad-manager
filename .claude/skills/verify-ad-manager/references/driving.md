# Drive the UI with agent-browser

`agent-browser` (0.42+) is the only driver. It runs its own Chrome per
`--session`; nothing inherits a personal profile. `agent-browser skills get core`
prints its version-matched guide; `agent-browser <cmd> --help` one command.

## Sessions

- One session per signed-in role: `--session "$RUN_ID"` for the first role,
  `--session "$RUN_ID-b"` for a second (Marketer and Reviewer at once). Each has
  its own cookies. Close both in the cleanup trap.
- Two tabs of one session share a login: use `tab new`, `tab 0`, `tab 1` for
  `stale_version`.
- Isolation boundary: use no `--profile`, `--auto-connect`, `--restore`,
  `--state`, `auth save/login` or cookie import. Sign in only through the form.
  No `network route` mocks as evidence: the server, not the browser, calls
  MiniMax and fetches Destinations, so a browser mock proves nothing.

```sh
AB="agent-browser --session $RUN_ID"
$AB open "$URL$SIGNIN_PATH"
```

## Sign in as a role

```sh
$AB open "$URL$SIGNIN_PATH"
$AB wait --text 'Sign in'                     # landmark first, then snapshot
$AB snapshot -i                               # read refs for email, password, submit
$AB fill @eE "$(jq -r .accounts.reviewer.email "$EVID/run.json")"
$AB fill @eP "$(jq -r .accounts.reviewer.password "$EVID/run.json")"
$AB click @eS
$AB wait --url '**/dashboard'
$AB get text body | grep -i 'review'          # role-gated nav or name visible
```

Replace `@eE/@eP/@eS` with refs from the latest snapshot; never reuse refs across
navigations. If the sign-in form's labels are stable, prefer
`find label 'Email' fill ...`. A rejected sign-in on a seeded account is a FAIL
to diagnose, not a reason to retry with other credentials. Sign out through the
UI before switching roles inside one session.

## Locate, act, read back

1. `wait --text 'LANDMARK'` or `wait '[data-testid=...]'` after every navigation.
2. `snapshot -i` (add `-s 'main'` to scope) and pick the ref by its accessible
   name and the row text around it.
3. Act: `click`, `fill`, `select`, `check`, `upload @ref "$FIXTURES_DIR/x.png"`.
4. Read back: `get text @ref`, `get value @ref`, `is enabled @ref`, or
   `snapshot --delta`. `✓ Done` and exit 0 are not proof; `fill ""` with an empty
   ref silently fills nothing.

Prefer, in order: `data-testid`, label, role+name, visible text. Bind any
row action (Approve, Dismiss, Apply Rewrite) to its Ad or Finding by text in the
same row, never by position.

## Wait for a settled state

A state is settled when its landmark is present and no busy indicator remains:

```sh
$AB wait --text 'Blocked'
$AB wait --fn "!document.querySelector('[aria-busy=\"true\"], [data-state=\"loading\"]')"
```

- **Quick Check** debounces after typing stops (`QUICK_CHECK_DEBOUNCE_MS`). Type
  with `keyboard type` (real keystrokes trigger the debounce; `fill` may not),
  then wait for the Findings panel to change, not a fixed sleep.
- **Streaming** (Studio, Rewrites, onboarding scan): wait for the terminal state
  text ("done", "5 Variants", "No Rewrite survived"), then for the busy marker to
  clear. Screenshot one mid-stream frame only when the state under test is
  streaming itself.
- **Full Check / workflows**: may outlive the page. To prove "leave and return",
  `open "$URL/dashboard"` mid-run, wait 10 s, return, and wait for the result.
- Cold compile: the first visit to each route compiles; allow 60 s on first
  load before calling it a failure ([Debugging](debugging.md)).

## Triggers the UI cannot produce alone

| State | Trigger |
| --- | --- |
| Model unavailable / judge skipped / vision gap | AI-down run ([Setup](setup.md#run-variants)) |
| `stale_version` | `tab new`, open the same Ad in both tabs, save in tab 1, then save or approve in tab 0 |
| Double submit | `dblclick` the Submit ref, then count new Ad Versions / Reviews in the DB |
| `author_cannot_review` | Sign in as `reviewer`, open the seeded Ad Version authored by `reviewer` |
| Wrong role | Sign in as `marketer`, `open "$URL/admin"`, `"$URL/reviews"`; expect the denied rendering, not a crash or blank page |
| Session expired | `$AB cookies clear` mid-flow, then act; expect redirect to sign-in and no partial write |
| `reauth_failed` | Enter a wrong password in the approval re-auth prompt |
| Character limit | `keyboard type` past the field's counter limit |
| Destination states | Destination fixture URLs from `run.json` `fixtures.destinations`, `http://127.0.0.1:9/` for unreachable |
| Upload states | Fixture files in `FIXTURES_DIR` |

## Downloads and clipboard

```sh
$AB download @eZip "$EVID/downloads/ad-export.zip"
unzip -l "$EVID/downloads/ad-export.zip"
$AB click @eCopyHeadline; $AB clipboard read
```

Inspect contents (CSV columns, certificate text via `pdftotext` if installed);
a finished download alone is not an export PASS.

## Light theme check

`$AB set media dark` then reload: the app must stay light (MVP is light only).

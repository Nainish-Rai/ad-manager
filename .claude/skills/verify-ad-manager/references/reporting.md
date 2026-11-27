# Reporting

Post every verification's outcome on the slice's GitHub issue, and again on
every later change of state (fix pushed and re-verified, PR merged, scope
changed). The newest comment must match the current state.

## Comment

Write `$EVID/report.md`, then:

```sh
gh issue comment <N> -R Nainish-Rai/ad-manager --body-file "$EVID/report.md"
```

Shape:

```md
## Browser verification — <PASS | FAIL | partial>

Run `<run-id>` · commit `<sha>` on `<branch>` · variants: seeded, AI down · <date>

| State / criterion | Role | Result | Evidence |
| --- | --- | --- | --- |
| Blocked submit refused with `blocked` copy | marketer | PASS | J2 step 3; DB: Ad state Blocked |
| stale_version offers reload | marketer | FAIL | Second tab saved silently; no reload offered |
| Destination timed out | marketer | NOT RUN | Destination scan not built yet |

**Failures:** <one line each: observed vs expected, steps to reproduce>
**Not covered:** <states left NOT RUN or BLOCKED and why>
Evidence kept locally at `~/.ad-manager-verify/<run-id>/` (not shared).
```

Every in-scope state from the feature file gets a row, including NOT RUN.
Acceptance criteria from the issue appear as rows by their exact wording.

## Rules

- Never paste `run.json`, passwords, the MiniMax key, cookies or session tokens.
- Screenshots in a comment or PR show only seed fixtures. Never post screenshots
  or text of real customer data, partner ads or partner Product Profiles; when a
  run used them, describe the result in words.
- PASS only for what this run proved on this commit; a later commit starts NOT
  RUN.
- Post the comment yourself; it is part of the loop, not a draft for someone
  else. Do not close or relabel the issue: the issue owner decides done.

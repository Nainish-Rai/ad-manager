#!/usr/bin/env bash
# Rebase a PR onto origin/main in a throwaway worktree and run the gates. Never merges.
# Usage: scripts/merge-gate.sh <pr-number>
# On success it prints the head SHA; the lead merges with:
#   gh pr merge <pr> --squash --match-head-commit <sha>
set -euo pipefail

pr="${1:?usage: scripts/merge-gate.sh <pr-number>}"
repo_root="$(git rev-parse --show-toplevel)"
worktree="$(mktemp -d "${TMPDIR:-/tmp}/merge-gate-${pr}-XXXXXX")"

cleanup() {
  git -C "$repo_root" worktree remove --force "$worktree" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> Fetching origin/main and PR #${pr}"
git -C "$repo_root" fetch --quiet origin main
git -C "$repo_root" fetch --quiet origin "pull/${pr}/head"
head_sha="$(git -C "$repo_root" rev-parse FETCH_HEAD)"

echo "==> Checking out ${head_sha}"
git -C "$repo_root" worktree add --quiet --detach "$worktree" "$head_sha"
cd "$worktree"

echo "==> Rebasing onto origin/main"
if ! git rebase --quiet origin/main; then
  git rebase --abort || true
  echo "FAIL: PR #${pr} does not rebase cleanly onto origin/main; the author must rebase." >&2
  exit 1
fi

export BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-merge-gate-placeholder-secret-000000000000}"
export NEXT_TELEMETRY_DISABLED=1

echo "==> pnpm install"
pnpm install --frozen-lockfile
echo "==> pnpm typecheck"
pnpm typecheck
echo "==> pnpm lint"
pnpm lint
echo "==> pnpm build"
pnpm build

if [ "$(git rev-parse HEAD)" != "$head_sha" ]; then
  echo "NOTE: PR #${pr} is behind origin/main; the gates ran on the rebased result."
  echo "      --match-head-commit uses the PR head below; ask the author to rebase and push if main moved in a conflicting way."
fi
echo "PASS: PR #${pr}"
echo "head ${head_sha}"

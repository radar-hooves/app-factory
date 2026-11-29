#!/usr/bin/env bash
# The repo's own .pre-commit-config.yaml, run as CI: over the files between $PRECOMMIT_BASE
# and HEAD, or every file when no base is known (a first push, a manual run). A hook that
# takes no filenames or is always_run sees the whole tree either way. Hook environments
# live in $HOME/.cache/pre-commit, which survives the ephemeral runner as uv's does.
# Usage: PRECOMMIT_BASE=<sha> precommit.sh <repo-dir>
. "$(dirname "$0")/lib.sh"
cd "${1:-.}"
[ -f .pre-commit-config.yaml ] || die "no .pre-commit-config.yaml here: unset CHANGE_PRECOMMIT"
base=${PRECOMMIT_BASE:-}
if [ -n "$base" ] && git cat-file -e "$base^{commit}" 2>/dev/null; then
  range=(--from-ref "$base" --to-ref HEAD)
else
  range=(--all-files)
fi
timed "pre-commit ${range[*]}" uvx --with pre-commit-uv pre-commit run "${range[@]}" --show-diff-on-failure --color never

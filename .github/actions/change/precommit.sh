#!/usr/bin/env bash
# The repo's own .pre-commit-config.yaml, run as CI: over the files between $PRECOMMIT_BASE
# and HEAD. A push that creates a branch (before = forty zeros) or a manual run has no such
# base, so it takes the merge-base with origin/$PRECOMMIT_DEFAULT (the default branch); every
# file only when that is unknown or is HEAD itself (a run on the default branch). A hook that
# takes no filenames or is always_run sees the whole tree either way. Hook environments
# live in $HOME/.cache/pre-commit, which survives the ephemeral runner as uv's does.
# A `language: system` hook whose command is a `household-*` wrapper is skipped when the
# runner lacks it (the wrappers exec a master-project checkout a runner has not got; those
# gates run on the committer's machine). Each skipped hook is named in the log and the
# summary; any other missing command still fails the job.
# Usage: PRECOMMIT_BASE=<sha> precommit.sh <repo-dir>
. "$(dirname "$0")/lib.sh"
cd "${1:-.}"
# uv's managed Python finds no CA bundle on the NixOS runners (no /etc/ssl/cert.pem, an unhashed
# /etc/ssl/certs), so a hook environment that downloads a toolchain (language: golang, node, ...)
# fails verification. The runner's own system bundle is the one trust store the host maintains.
export SSL_CERT_FILE=${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}
[ -f .pre-commit-config.yaml ] || die "no .pre-commit-config.yaml here: unset CHANGE_PRECOMMIT"
base=${PRECOMMIT_BASE:-}
if ! { [ -n "$base" ] && git cat-file -e "$base^{commit}" 2>/dev/null; }; then
  base=$(git merge-base HEAD "origin/${PRECOMMIT_DEFAULT:-main}" 2>/dev/null || true)
  [ "$base" != "$(git rev-parse HEAD)" ] || base=
fi
if [ -n "$base" ]; then
  range=(--from-ref "$base" --to-ref HEAD)
else
  range=(--all-files)
fi
skip=$(uvx --with pre-commit python - <<'PY'
import shlex
import shutil

import yaml

cfg = yaml.safe_load(open(".pre-commit-config.yaml"))
ids = {
    h["id"]
    for r in cfg.get("repos", [])
    for h in r.get("hooks", [])
    if h.get("language") == "system"
    and (c := next((w for w in shlex.split(h.get("entry") or "") if w.startswith("household-")), None))
    and not shutil.which(c)
}
print(",".join(sorted(ids)))
PY
)
if [ -n "$skip" ]; then
  note "pre-commit hooks SKIPPED on this runner, household command absent: $skip"
  echo "- pre-commit hooks skipped, household command absent: $skip" >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
  export SKIP=$skip
fi
# uvx reads no .python-version, and a `language: system` hook's `python` is this environment's.
python=()
[ ! -s .python-version ] || python=(--python "$(head -n1 .python-version)")
timed "pre-commit ${range[*]}" unstuck uvx "${python[@]}" --with pre-commit-uv pre-commit run "${range[@]}" --show-diff-on-failure --color never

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
# A repo whose CHANGE_PRECOMMIT is not 'true' runs only those household hooks (a stamped app's other
# hooks need node_modules and a venv this job never installs) and passes when it has no config.
# Usage: PRECOMMIT_BASE=<sha> precommit.sh <repo-dir>
. "$(dirname "$0")/lib.sh"
cd "${1:-.}"
# uv's managed Python finds no CA bundle on the NixOS runners (no /etc/ssl/cert.pem, an unhashed
# /etc/ssl/certs), so a hook environment that downloads a toolchain (language: golang, node, ...)
# fails verification. The runner's own system bundle is the one trust store the host maintains.
export SSL_CERT_FILE=${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}
if [ ! -f .pre-commit-config.yaml ]; then
  [ "${CHANGE_PRECOMMIT:-}" != true ] || die "no .pre-commit-config.yaml here: unset CHANGE_PRECOMMIT"
  note "no .pre-commit-config.yaml here: no household gate to run"
  exit 0
fi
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
out=$(ONLY_HOUSEHOLD=$([ "${CHANGE_PRECOMMIT:-}" = true ] || echo 1) uvx --with pre-commit python - <<'PY'
import os
import shlex
import shutil

import yaml

cfg = yaml.safe_load(open(".pre-commit-config.yaml"))
absent, other = set(), set()
for r in cfg.get("repos", []):
    for h in r.get("hooks", []):
        words = shlex.split(h.get("entry") or "") if h.get("language") == "system" else []
        cmd = next((w for w in words if w.startswith("household-")), None)
        if cmd and not shutil.which(cmd):
            absent.add(h["id"])
        elif not cmd and os.environ["ONLY_HOUSEHOLD"]:
            other.add(h["id"])
print(",".join(sorted(absent)))
print(",".join(sorted(other)))
PY
)
skip=$(sed -n 1p <<<"$out")
if [ -n "$skip" ]; then
  note "pre-commit hooks SKIPPED on this runner, household command absent: $skip"
  echo "- pre-commit hooks skipped, household command absent: $skip" >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
fi
skip=${skip:+$skip,}$(sed -n 2p <<<"$out")
skip=${skip%,}
[ -z "$skip" ] || export SKIP=$skip
timed "pre-commit ${range[*]}" uvx --with pre-commit-uv pre-commit run "${range[@]}" --show-diff-on-failure --color never

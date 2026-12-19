#!/usr/bin/env bash
# Whether a green run of <workflow> on a non-pull-request event already passed <job> on this very tree
# (lib.sh tested), so a job whose result this tree already holds is not run again: `reused=true|false`
# on the step's output. A lookup that fails leaves `false`, and the job runs.
# Usage: reuse.sh <workflow file> <job name>   (in a checkout of the commit, GITHUB_REPOSITORY set)
. "$(dirname "$0")/lib.sh"
repo=$PWD head=$(git rev-parse HEAD) base='' slug=${GITHUB_REPOSITORY:?}
reused=false
[ -z "$(tested "$1" "$2" || true)" ] || reused=true
echo "reused=$reused" >>"${GITHUB_OUTPUT:-/dev/stdout}"

#!/usr/bin/env bash
# An internal library's sweep, its own job after the library's leg on a run that ships: an early
# warning that never ships, since a consumer takes the library at its own next change and its own
# leg checks it then. The dependents named are type-checked against it; then, when CHANGE_CONTRACT
# (a comma list of members) is set, the repo's contract suite (root tests/) runs with it as
# CHANGED_MEMBERS: only where the repo root is a uv member, since elsewhere `repo suites` runs it.
# plan.sh names in each only what no other leg of the run does.
# Usage: library.sh <member-dir> [dependent-name...]
. "$(dirname "$0")/lib.sh"
ws "${1:-.}"
meta=$(cd "$root" && uv workspace metadata --preview-features workspace-metadata)
paths=$(jq -r '.members[] | select(.name | IN($ARGS.positional[])) | .path' --args "${@:2}" <<<"$meta")
dirs=()
[ -z "$paths" ] || mapfile -t dirs <<<"$paths"
rc=0
if [ "${#dirs[@]}" -gt 0 ]; then
  typecheck_all "$root" "${dirs[@]}" || rc=1
else
  note "$name: no dependents to type-check here"
  locked_sync "$root" --all-packages --all-extras
fi
top=$(git -C "$dir" rev-parse --show-toplevel)
[ -z "${CHANGE_CONTRACT:-}" ] || tests "$root" "$top" tests "CHANGED_MEMBERS=$CHANGE_CONTRACT" || rc=1
exit "$rc"

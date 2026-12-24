#!/usr/bin/env bash
# An internal library's sweep, its own job after the library's leg: an early warning that
# never ships, since a consumer takes the library at its own next change and its own leg
# checks it then. Its workspace dependents are type-checked against it, bar those in
# CHANGED_MEMBERS, whose own legs do; then the repo's contract suite (root tests/) runs with
# CHANGED_MEMBERS set to the library and all of them, but on a check leg (CHANGE_FAST), whose
# suite main's run runs. A green sweep that is no check leg says `swept` (plan.sh reuses it).
# Usage: library.sh <member-dir> [dependent-name...]
. "$(dirname "$0")/lib.sh"
ws "${1:-.}"
meta=$(cd "$root" && uv workspace metadata --preview-features workspace-metadata)
deps=("${@:2}") check=()
for d in "${deps[@]}"; do [[ ",${CHANGED_MEMBERS:-}," == *",$d,"* ]] || check+=("$d"); done
[ "${#check[@]}" -eq "${#deps[@]}" ] ||
  note "$name: $((${#deps[@]} - ${#check[@]})) dependents left to their own legs to type-check"
paths=$(jq -r '.members[] | select(.name | IN($ARGS.positional[])) | .path' --args "${check[@]}" <<<"$meta")
dirs=()
[ -z "$paths" ] || mapfile -t dirs <<<"$paths"
rc=0
if [ "${#dirs[@]}" -gt 0 ]; then
  typecheck_all "$root" "${dirs[@]}" || rc=1
else
  note "$name: no workspace dependents to type-check here"
  locked_sync "$root" --all-packages --all-extras
fi
top=$(git -C "$dir" rev-parse --show-toplevel) changed=("$name" "${@:2}")
[ ! -d "$top/tests" ] || [ "${CHANGE_FAST:-}" = true ] || tests "$root" "$top" tests "CHANGED_MEMBERS=$(IFS=,; echo "${changed[*]}")" || rc=1
if [ "$rc" = 0 ] && [ "${CHANGE_FAST:-}" != true ]; then
  digest=$(pipeline)
  echo "swept=swept $name with $digest" >>"${GITHUB_OUTPUT:-/dev/stdout}"
fi
exit "$rc"

#!/usr/bin/env bash
# A uv member's leg: install only its closure (plus the workspace's default groups,
# which carry the test tooling), type-check it, and only once that passes run its own tests/.
# Usage: uv.sh <member-dir>
. "$(dirname "$0")/lib.sh"
ws "${1:-.}"
[ -f "$root/uv.lock" ] || { note "$name has no lock and no workspace: its image's smoke tests it"; exit 0; }
timed "$name uv sync" locked_sync "$root" --package "$name" --all-extras
timed "$name mypy" typecheck "$root" "$dir" "$name" || die "$name: the type check failed, so its tests did not run"
timed "$name tests (all)" suite "$root" "$dir" "$name" || exit 1

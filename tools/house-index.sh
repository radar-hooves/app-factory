#!/usr/bin/env bash
# The household index is named by the environment, never by this public tree: pyproject.toml and
# uv.lock carry https://index.invalid/, and this points both at UV_INDEX_GODSWOOD_URL. While they
# are pointed git ignores the two files, so the address cannot be committed.
#
#   tools/house-index.sh <command...>   point, run the command, put the placeholder back
#   tools/house-index.sh                point, and leave them pointed
#   tools/house-index.sh --restore      put the placeholder back, keeping any lock change
#
# A command run while they are already pointed leaves them pointed.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
files=("$root/pyproject.toml" "$root/uv.lock")
placeholder=https://index.invalid/
: "${UV_INDEX_GODSWOOD_URL:?set it to the household index\'s simple URL, ending +simple/}"
real=${UV_INDEX_GODSWOOD_URL%+simple/}

swap() { # <from> <to>
	local f
	for f in "${files[@]}"; do
		sed -i.bak "s#$1+#$2+#g" "$f"
		rm "$f.bak"
	done
}
point() {
	git -C "$root" update-index --assume-unchanged pyproject.toml uv.lock
	swap "$placeholder" "$real"
}
restore() {
	swap "$real" "$placeholder"
	git -C "$root" update-index --no-assume-unchanged pyproject.toml uv.lock
}

if [ "${1:-}" = --restore ]; then
	restore
elif ! grep -qF "$placeholder" "${files[0]}"; then
	[ $# -eq 0 ] || exec "$@"
elif [ $# -eq 0 ]; then
	point
else
	point
	trap restore EXIT
	"$@"
fi

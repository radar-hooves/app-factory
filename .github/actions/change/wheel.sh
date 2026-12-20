#!/usr/bin/env bash
# Publish one uv member's wheel to the household index, versioned by the AEST committer
# time of the last commit that changed its directory: unchanged content always builds the
# same version, so a version the index already holds (409) is done and a re-run is safe.
# A member the root pyproject names in `[tool.change] pin = [...]` is published pinned, as an MCP
# server is (mcp.sh): its Requires-Dist is its lock closure with `==`, all extras, each workspace
# sibling at the version this script publishes for it, and its own version also moves with
# uv.lock, the root pyproject (the pin list) and those siblings. A sibling must be unpinned: its wheel keeps its ranges.
# Usage: wheel.sh <member-dir> [name sha]   (the deploy signature; name and sha are unused.
# Needs the member's history: not a shallow clone.)
. "$(dirname "$0")/lib.sh"
need CHANGE_INDEX_URL CHANGE_INDEX_USER
[ -z "${CHANGE_INDEX_PASSWORD_FILE:-}" ] || [ -r "$CHANGE_INDEX_PASSWORD_FILE" ] || die "CHANGE_INDEX_PASSWORD_FILE is not readable by $(id -un)"
ws "${1:-.}"
[ "$(git -C "$dir" rev-parse --is-shallow-repository)" = false ] || die "a shallow clone cannot date $name's last change"
stamp() { (cd "$root" && TZ=Australia/Brisbane git log -1 --format=%cd --date=format-local:%Y.%-m.%-d%H%M%S -- "$@"); }
pinned() {  # <member name>: the root pyproject's [tool.change] pin names it
  python3 -c 'import sys, tomllib
c = tomllib.load(open(sys.argv[1] + "/pyproject.toml", "rb")).get("tool", {}).get("change", {})
sys.exit(sys.argv[2] not in c.get("pin", []))' "$root" "$1"
}
out=$(mktemp -d) sibs=()
if pinned "$name"; then
  args=(--no-hashes --frozen --no-header --no-annotate --package "$name" --all-extras --no-default-groups)
  (cd "$root" && uv export "${args[@]}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$out/pins"
  (cd "$root" && uv export "${args[@]:1}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$out/pins.lock"
  meta=$(cd "$root" && uv workspace metadata --preview-features workspace-metadata)
  closure=$(cd "$root" && uv export "${args[@]}")
  while read -r rel; do
    sib=$(cd "$root/$rel" && pwd -P)
    [ "$sib" != "$dir" ] || continue
    sn=$(jq -r --arg p "$sib" '.members[] | select(.path == $p) | .name' <<<"$meta")
    ! pinned "$sn" || die "$name pins its sibling $sn, which is pinned too: pin only the leaf"
    sibs+=("${sib#"$root"/}")
    echo "$sn==$(stamp "${sib#"$root"/}")" >>"$out/pins"
  done < <(sed -n 's/^-e \([^ ;]*\).*/\1/p' <<<"$closure")
  version=$(stamp "${dir#"$root"/}" uv.lock pyproject.toml "${sibs[@]}")
else
  version=$(stamp "${dir#"$root"/}")
fi
[[ $version =~ ^[0-9]{4}\.([1-9]|1[0-2])\.[1-9][0-9]*$ ]] || die "$name: '$version' is not YYYY.M.N"
cp "$dir/pyproject.toml" "$out/"
trap 'cp "$out/pyproject.toml" "$dir/" && rm -rf "$out"' EXIT
(cd "$root" && uv version --frozen --package "$name" "$version" && uv build --package "$name" --wheel --out-dir "$out/dist")
whl=$(echo "$out"/dist/*.whl)
[ "$(basename "$whl" | cut -d- -f2)" = "$version" ] || die "$whl does not carry the version $version"
if [ -f "$out/pins" ]; then
  slug=${GITHUB_REPOSITORY:-$(cd "$root" && gh repo view --json nameWithOwner -q .nameWithOwner)}
  python3 "$here/pin_wheel.py" "$whl" "$out/pins" "https://github.com/$slug/commit/$(git -C "$dir" rev-parse HEAD)" "$out/pins.lock"
fi
export TWINE_PASSWORD
index_password
if log=$(uvx --from 'twine==7.0.0' twine upload --non-interactive --disable-progress-bar \
  --repository-url "$CHANGE_INDEX_URL" -u "$CHANGE_INDEX_USER" "$whl" 2>&1); then
  printf '%s\n' "$log"
elif grep -qE 'HTTPError: 409' <<<"$log"; then
  note "$name $version is already on the index"
else
  printf '%s\n' "$log" >&2 && exit 1
fi

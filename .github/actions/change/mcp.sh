#!/usr/bin/env bash
# An MCP server's deploy: its wheel, pinning its whole runtime closure exactly, and the
# wheels of the workspace libraries it pins, handed to this host's CHANGE_MCP_RELEASE,
# which gives the server a venv of its own and keeps it only if the server stays up. The
# wheels reach the index only after that release succeeds, so a host following the index
# installs only bytes this one has run.
# Its wheel also carries the closure with hashes, dist-info/requirements.lock.
# A wheel's version is the AEST committer time of the last commit that changed what it
# carries: the server's directory, the lock and its libraries for the server; its own
# directory for a library.
# A group leg runs the two halves apart, CHANGE_OUT naming the directory between them: `build`
# makes the wheels in the workspace, and `release` hands them to the host and the index,
# reading nothing of the workspace, so releases of different servers overlap (group.sh).
# Usage: mcp.sh <member-dir> <name> [sha] [build|release]   (needs the member's history: not a shallow clone)
. "$(dirname "$0")/lib.sh"
need CHANGE_MCP_RELEASE CHANGE_INDEX_URL CHANGE_INDEX_USER
[ -z "${CHANGE_INDEX_PASSWORD_FILE:-}" ] || [ -r "$CHANGE_INDEX_PASSWORD_FILE" ] || die "CHANGE_INDEX_PASSWORD_FILE is not readable by $(id -un)"
phase=${4:-}
[ -z "$phase" ] || need CHANGE_OUT

release() {  # <name>: the wheels in $out, onto this host and then the index
  local server version locks live w
  server=$(basename "$(cd "$dir" && pwd -P)") version=$(<"$out/version")
  export TWINE_PASSWORD
  [ -n "${TWINE_PASSWORD:-}" ] || index_password || die "no password for the index, so nothing is released"
  # A re-run of an older run, or a roll beside a newer push, must never roll this host's
  # server back; the same version releases again harmlessly. A release is named
  # <version>-<hash>. The check and the release hold the server's host lock, as image.sh does.
  locks=${CHANGE_LOCKS:-/var/lib/ci-locks}
  if [ -d "$locks" ] && command -v flock >/dev/null; then
    exec 9>"$locks/mcp-$server.lock"
    flock 9
  fi
  if live=$(readlink -e "/var/lib/mcp-release/servers/$server/current"); then
    live=${live##*/} && live=${live%%-*}
    [ "$(printf '%s\n' "$live" "$version" | sort -V | tail -1)" = "$version" ] ||
      die "$(uname -n) runs $server $live, which is newer than $version; refusing to roll it back, nothing released"
  fi
  note "releasing $server: $1 $version on $(uname -n)"
  "$CHANGE_MCP_RELEASE" "$server" "$out"/dist/*.whl || die "$server did not release here, so nothing was published"
  for w in "$out"/dist/*.whl; do
    upload "$w" || die "$server is live here but $(basename "$w") did not publish"
  done
  [ -z "${CHANGE_SHIPPED:-}" ] || shipped "$1"
}
if [ "$phase" = release ]; then
  dir=${1:-.} out=$CHANGE_OUT
  release "$2"
  exit
fi

ws "${1:-.}"
sha=${3:-$(git -C "$dir" rev-parse HEAD)}
[ "$(git -C "$dir" rev-parse --is-shallow-repository)" = false ] || die "a shallow clone cannot date $name's last change"
stamp() { (cd "$root" && TZ=Australia/Brisbane git log -1 --format=%cd --date=format-local:%Y.%-m.%-d%H%M%S -- "$@"); }
slug=${GITHUB_REPOSITORY:-$(cd "$root" && gh repo view --json nameWithOwner -q .nameWithOwner)}

out=${CHANGE_OUT:-$(mktemp -d)} touched=() libs=()
mkdir -p "$out"
restore() {
  for i in "${!touched[@]}"; do cp "$out/pyproject.$i" "${touched[i]}"; done
  [ -n "$phase" ] || rm -rf "$out"
}
trap restore EXIT
build() {  # <name> <dir> <version>
  cp "$2/pyproject.toml" "$out/pyproject.${#touched[@]}" && touched+=("$2/pyproject.toml")
  (cd "$root" && uv version --frozen --package "$1" "$3" >/dev/null &&
    unstuck uv build --package "$1" --wheel --out-dir "$out/dist")
}

both() { [ -f "$1/server_config.json" ] && [ -f "$1/Dockerfile" ]; }
# A server that also ships as an image and is another server's library has one wheel, its
# pinned one at the version its own release publishes, so the index never holds two builds
# of a version. Its own libraries' wheels are built by the closure loop below.
pinned_lib() {  # <name> <dir>
  local a=(--no-hashes --frozen --no-header --no-annotate --package "$1" --all-extras --no-default-groups)
  local p="$out/pins.$1" ls=() rel l ln v
  (cd "$root" && uv export "${a[@]}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$p"
  (cd "$root" && uv export "${a[@]:1}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$p.lock"
  while read -r rel; do
    l=$(cd "$root/$rel" && pwd -P)
    [ "$l" != "$2" ] || continue
    ! both "$l" || die "$1 is a server and a library, and pins the server and library $rel: not released here"
    ln=$(jq -r --arg p "$l" '.members[] | select(.path == $p) | .name' <<<"$meta")
    ls+=("${l#"$root"/}")
    echo "$ln==$(stamp "${l#"$root"/}")" >>"$p"
  done < <(cd "$root" && uv export "${a[@]}" | sed -n 's/^-e \([^ ;]*\).*/\1/p')
  v=$(stamp "${2#"$root"/}" uv.lock "${ls[@]}")
  build "$1" "$2" "$v"
  python3 "$here/pin_wheel.py" "$out/dist/$(tr - _ <<<"$1")-$v-"*.whl "$p" "https://github.com/$slug/commit/$sha" "$p.lock"
  echo "$1==$v" >>"$out/pins"
}

args=(--no-hashes --frozen --no-header --no-annotate --package "$name" --all-extras --no-default-groups)
(cd "$root" && uv export "${args[@]}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$out/pins"
(cd "$root" && uv export "${args[@]:1}" --no-emit-workspace) | grep -v '^[[:space:]]*\(#\|$\)' >"$out/pins.lock"
meta=$(cd "$root" && uv workspace metadata --preview-features workspace-metadata)
# Captured first: a process substitution's failure never reaches set -e.
(cd "$root" && uv export "${args[@]}") >"$out/closure"
while read -r rel; do
  lib=$(cd "$root/$rel" && pwd -P)
  [ "$lib" != "$dir" ] || continue
  libname=$(jq -r --arg p "$lib" '.members[] | select(.path == $p) | .name' <<<"$meta")
  [ -n "$libname" ] || die "$rel is in $name's closure but is no workspace member"
  # One recipe per name: a server's wheel is pinned, a library's is not, so a server
  # is a library only where it also ships as an image, and then as its pinned wheel.
  [ ! -f "$lib/server_config.json" ] || [ -f "$lib/Dockerfile" ] ||
    die "$name uses the server $libname as a library; a server released here cannot also ship as one"
  libs+=("${lib#"$root"/}")
  if both "$lib"; then
    pinned_lib "$libname" "$lib"
    continue
  fi
  v=$(stamp "${lib#"$root"/}")
  build "$libname" "$lib" "$v"
  echo "$libname==$v" >>"$out/pins"
done < <(sed -n 's/^-e \([^ ;]*\).*/\1/p' "$out/closure")

# The server's wheel carries its pins, so its version moves with any library it pins too.
version=$(stamp "${dir#"$root"/}" uv.lock "${libs[@]}")
build "$name" "$dir" "$version"
whl=$(echo "$out/dist/$(tr - _ <<<"$name")-$version-"*.whl)
[ -f "$whl" ] || die "no wheel for $name $version in $out/dist"
python3 "$here/pin_wheel.py" "$whl" "$out/pins" "https://github.com/$slug/commit/$sha" "$out/pins.lock"
echo "$version" >"$out/version"
if [ "$phase" != build ]; then release "$name"; fi

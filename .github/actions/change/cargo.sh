#!/usr/bin/env bash
# A Cargo member's leg: `cargo check` over every target, then `cargo test` but on a check leg
# (CHANGE_FAST), both held to the lock and over the whole workspace at a workspace root (fmt and
# clippy are pre-commit's).
# cargo's default home, ~/.cargo, keeps the crate cache in the persistent HOME.
# Usage: cargo.sh <member-dir>
. "$(dirname "$0")/lib.sh"
dir=$(cd "${1:-.}" && pwd)
all=()
# A workspace root that is also a package otherwise builds only itself.
if grep -q '^\[workspace\]' "$dir/Cargo.toml"; then all=(--workspace); fi
in_flake "$dir" cargo check --locked --all-targets "${all[@]}"
[ "${CHANGE_FAST:-}" = true ] || in_flake "$dir" cargo test --locked "${all[@]}"
# A desktop app's flake.nix carries kitHash, the source hash of the app-factory revision
# src-tauri/Cargo.lock pins, which a kit bump leaves stale. Checked when a file that decides it
# moved since $CHANGE_BASE, fetched when a shallow clone lacks it; a base that cannot be had counts
# as moved. Run plain: the script needs only nix and jq, both on the NixOS runners' PATH.
top=$(git -C "$dir" rev-parse --show-toplevel)
if [ -f "$top/scripts/update-kit-hash.sh" ]; then
  base=${CHANGE_BASE:-}
  git -C "$top" cat-file -e "$base^{commit}" 2>/dev/null ||
    git -C "$top" fetch -q --no-tags --depth=1 origin "$base" 2>/dev/null || base=
  if [ -z "$base" ] || ! git -C "$top" diff --quiet "$base" HEAD -- flake.nix flake.lock src-tauri/Cargo.lock; then
    timed "kitHash" unstuck bash -c 'cd "$1" && scripts/update-kit-hash.sh --check' _ "$top"
  fi
fi

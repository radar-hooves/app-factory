#!/usr/bin/env bash
# A group leg: several members share one runner, tested in turn (plan.sh's `groups`), each
# its own test leg and, on a shipping run, its own wait and deploy. An MCP server's release, a
# restart and a hold it only waits on, runs behind the members that follow it, CHANGE_RELEASES
# (two) at a time, and prints as its own group once it ends. A member that fails never
# stops the rest; the leg ends red naming every one that failed. Gradle members run first, in
# batches of six per invocation (gradle.sh confirms each green member from the build's output), and
# every member's flake shell is one profile realised once (lib.sh's in_flake), never a fetch
# per member.
# Usage: group.sh   (env: MEMBERS the group's plan rows as JSON, HEAD_SHA, SHIP, CHANGE_*)
. "$(dirname "$0")/lib.sh"
need MEMBERS HEAD_SHA
ship=${SHIP:-false} releases=${CHANGE_RELEASES:-2} green=() red=() names=()
CHANGE_FLAKE_ROOTS=$(mktemp -d) GRADLE_PASSED=$(mktemp) wheels=$(mktemp -d)
export CHANGE_FLAKE_ROOTS GRADLE_PASSED
declare -A done_rc=() bad=() out=() releasing=()  # releasing: pid => member
shipped() {  # <name>: it is out; SHIPPED keeps the group's order
  local n list=()
  out[$1]=1
  for n in "${names[@]}"; do [ -z "${out[$n]:-}" ] || list+=("$n"); done
  echo "SHIPPED=${list[*]}" >>"${GITHUB_ENV:-/dev/null}"
}
running() { jobs -rp | grep -c . || true; }
reap() {  # each release that has ended: its log, whole, and its verdict
  local pid n rc live
  live=" $(jobs -rp | tr '\n' ' ') "
  for pid in "${!releasing[@]}"; do
    [[ $live != *" $pid "* ]] || continue
    n=${releasing[$pid]} rc=0
    wait "$pid" || rc=$?
    unset "releasing[$pid]"
    echo "::group::release $n"
    cat "$wheels/$n/log"
    echo "::endgroup::"
    if [ "$rc" = 0 ]; then shipped "$n"; else bad[$n]=1; fi
  done
}
# However the leg ends, no release it started outlives it, and what each had said is printed.
halt() {
  local pid
  reap  # one that ended while a member was still testing is out, not cut off
  for pid in "${!releasing[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait
  for pid in "${!releasing[@]}"; do
    printf '::group::release %s (cut off)\n' "${releasing[$pid]}"
    cat "$wheels/${releasing[$pid]}/log"
    echo "::endgroup::"
  done
  rm -rf "$CHANGE_FLAKE_ROOTS" "$GRADLE_PASSED" "$wheels"
}
trap halt EXIT
# `-` for no base: read's tab IFS folds an empty field into its neighbour.
rows=$(jq -r '.[] | [.name, (.path | if . == "" then "." end), .toolchain, .test, .deploy, .deploy_now,
  .workers, (.base // "-"), (.fast // false), (.select // "" | if . == "" then "-" end), ((.waits + .pwaits) | join(" "))] | @tsv' <<<"$MEMBERS")
gnames=() gpaths=()
while IFS=$'\t' read -r name path toolchain test _; do
  [ "$toolchain" = gradle ] && [ "$test" = true ] || continue
  gnames+=("$name") gpaths+=("$path")
done <<<"$rows"
for ((i = 0; i < ${#gnames[@]}; i += 6)); do
  echo "::group::gradle ${gnames[*]:i:6}"
  : >"$GRADLE_PASSED"
  "$here/gradle.sh" "${gpaths[@]:i:6}" || true
  # A member passes only when gradle.sh confirmed it; a failed, skipped or unnamed one fails.
  for ((j = i; j < i + 6 && j < ${#gnames[@]}; j++)); do
    done_rc[${gnames[j]}]=1
    ! grep -qxF "$(cd "${gpaths[j]}" && pwd)" "$GRADLE_PASSED" || done_rc[${gnames[j]}]=0
  done
  echo "::endgroup::"
done
while IFS=$'\t' read -r name path toolchain test deploy now workers base fast select waits; do
  echo "::group::$name"
  rc=0 release=
  names+=("$name")
  [ "$base" != - ] || base=
  [ "$select" != - ] || select=
  if [ -n "${done_rc[$name]:-}" ]; then rc=${done_rc[$name]}
  else
    [ "$test" != true ] || CHANGE_BASE=$base CHANGE_WORKERS=$workers CHANGE_FAST=$fast CHANGE_TESTS=$select \
      "$here/$toolchain.sh" "$path" || rc=1
  fi
  # A check leg (fast) is no evidence either way; a ship that fails later says nothing of the suite.
  if [ "$test" = true ] && [ "$fast" != true ]; then
    if [ "$rc" = 0 ]; then green+=("$name"); else red+=("$name"); fi
    printf 'SUITE_PASSED=%s\nSUITE_FAILED=%s\n' "${green[*]}" "${red[*]}" >>"${GITHUB_ENV:-/dev/null}"
  fi
  if [ "$rc" = 0 ] && [ "$ship" = true ] && [ "$now" = true ] && [[ $deploy =~ ^(wheel|mcp)$ ]]; then
    # Per member, as the single leg's steps are: 26 minutes to wait, 20 to deploy (for an MCP
    # server, 20 to build and 20 to release).
    [ -z "$waits" ] || timeout 1560 "$here/wait.sh" "$path" $waits || rc=1
    if [ "$rc" = 1 ]; then :
    elif [ "$deploy" = wheel ]; then
      if timeout 1200 "$here/wheel.sh" "$path" "$name" "$HEAD_SHA"; then shipped "$name"; else rc=1; fi
    else
      # The password is read here, so its mask reaches the job's log and no file.
      mkdir "$wheels/$name"
      if CHANGE_OUT=$wheels/$name timeout 1200 "$here/mcp.sh" "$path" "$name" "$HEAD_SHA" build &&
        { [ -n "${TWINE_PASSWORD:-}" ] || index_password; }; then
        release=1
      else rc=1
      fi
    fi
  fi
  [ -z "$release" ] || echo "$name releases behind the next members: its log is the group 'release $name'"
  echo "::endgroup::"
  [ "$rc" = 0 ] || bad[$name]=1
  reap
  if [ -n "$release" ]; then
    while [ "$(running)" -ge "$releases" ]; do wait -n || true; reap; done
    TWINE_PASSWORD=$TWINE_PASSWORD CHANGE_OUT=$wheels/$name timeout 1200 \
      "$here/mcp.sh" "$path" "$name" "$HEAD_SHA" release >"$wheels/$name/log" 2>&1 &
    releasing[$!]=$name
  fi
done <<<"$rows"
while [ "${#releasing[@]}" -gt 0 ]; do wait -n || true; reap; done
failed=()
for n in "${names[@]}"; do [ -z "${bad[$n]:-}" ] || failed+=("$n"); done
for n in "${failed[@]}"; do echo "::error title=test $n failed::$n failed in ${GROUP:-its group}"; done
[ "${#failed[@]}" -eq 0 ] || die "${#failed[@]} failed: ${failed[*]}"

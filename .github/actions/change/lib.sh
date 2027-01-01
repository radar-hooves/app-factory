# shellcheck shell=bash
# Sourced by the step scripts beside it; never run on its own.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# wait lets a signal to this shell reach the supervisor even on a quiet command.
unstuck() {
  local pid rc=0 previous
  previous=$(trap -p TERM INT)
  python3 "$here/unstuck.py" "$@" <&0 &
  pid=$!
  trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true; exit 143' TERM
  trap 'kill -INT "$pid" 2>/dev/null || true; wait "$pid" || true; exit 130' INT
  wait "$pid" || rc=$?
  trap - TERM INT
  eval "$previous"
  return "$rc"
}

note() { echo "${GITHUB_ACTIONS:+::notice::}$*"; }
die() { echo "${GITHUB_ACTIONS:+::error::}$*" >&2; exit 1; }
need() { for v; do [ -n "${!v:-}" ] || die "$v is unset: the runner environment must carry it"; done; }

# <cmd...> timed: its wall time becomes a line of the run's summary page, and its exit status is
# its own. The summary shows where a job's minutes go.
timed() {  # <label> <cmd...>
  local t=$SECONDS rc=0
  "${@:2}" || rc=$?
  echo "- $1: $((SECONDS - t)) s$([ "$rc" = 0 ] || echo " (exit $rc)")" >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
  return "$rc"
}

# <title> <cmd...>: its output, and on failure its last 100 lines on the run's summary page too.
reported() {  # <title> <cmd...>
  local out rc=0
  out=$(mktemp)
  "${@:2}" 2>&1 | tee "$out" || rc=$?
  [ "$rc" = 0 ] || printf '%s\n' "$1 failed:" '' '```' "$(tail -n 100 "$out")" '```' >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
  rm -f "$out"
  return "$rc"
}

# <gh api args...>: prints the response. A read GitHub did not answer (a dropped connection, a 5xx) is
# asked again, 10 s then 30 s later; a 4xx fails at once. Failing, it prints what GitHub said instead.
gh_read() {
  local out err pause rc=1
  err=$(mktemp)
  for pause in 10 30 ''; do
    if out=$(gh api "$@" </dev/null 2>"$err"); then rc=0 && break; fi
    out=$(<"$err")
    printf '%s\n' "$out" >&2
    ! grep -qE 'HTTP 4[0-9]{2}' <<<"$out" && [ -n "$pause" ] || break
    sleep "$pause"
  done
  rm -f "$err"
  printf '%s\n' "$out"
  return "$rc"
}

# <url> <user> <var>: sets <var> to the password from the runner's keyring and masks it in Actions logs; an
# unreachable broker, an undeclared host or an empty answer is asked again, 10 s then 30 s later, then
# dies. It sets a variable, never prints: a command
# substitution would capture the ::add-mask:: line with the secret, and the runner would never see it.
keyring_password() {
  local pw pause
  for pause in 10 30 ''; do
    pw=$(keyring get "$1" "$2") && [ -n "$pw" ] && break
    [ -n "$pause" ] || { echo "${GITHUB_ACTIONS:+::error::}keyring has no login for $1 as $2" >&2; return 1; }
    sleep "$pause"
  done
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$pw"
  printf -v "$3" %s "$pw"
}

# Sets TWINE_PASSWORD: from CHANGE_INDEX_PASSWORD_FILE when the runner still has one, else from the keyring.
index_password() {
  if [ -n "${CHANGE_INDEX_PASSWORD_FILE:-}" ]; then
    TWINE_PASSWORD=$(<"$CHANGE_INDEX_PASSWORD_FILE")
    [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$TWINE_PASSWORD"
  else
    keyring_password "$CHANGE_INDEX_URL" "$CHANGE_INDEX_USER" TWINE_PASSWORD
  fi
}

# <wheel>: to the index (the caller exports TWINE_PASSWORD), up to three tries, 10 s then 30 s apart.
# A 409 is done: the index holds it, a failed try's bytes included. Any other 4xx fails at once.
upload() {
  local log pause
  for pause in 10 30 ''; do
    if log=$(uvx --from 'twine==7.0.0' twine upload --non-interactive --disable-progress-bar \
      --repository-url "$CHANGE_INDEX_URL" -u "$CHANGE_INDEX_USER" "$1" 2>&1); then
      note "published $(basename "$1")"
      return 0
    fi
    if grep -qE 'HTTPError: 409' <<<"$log"; then
      note "$(basename "$1") is already on the index"
      return 0
    fi
    printf '%s\n' "$log" >&2
    ! grep -qE 'HTTPError: 4[0-9]{2}' <<<"$log" || return 1
    [ -z "$pause" ] || sleep "$pause"
  done
  return 1
}

# <member>: it is out. CHANGE_SHIPPED, a group leg's directory, holds the group's order and a mark
# per member out, and SHIPPED (which plan.sh reads off the leg) names them in that order. The lock
# makes each line written hold all the last one did. Whatever ships a member calls this itself:
# a cancel never tells the leg's shell.
shipped() {
  (
    flock 8
    touch "$CHANGE_SHIPPED/$1"
    out=$(while read -r n; do [ ! -e "$CHANGE_SHIPPED/$n" ] || printf '%s ' "$n"; done <"$CHANGE_SHIPPED/.order")
    echo "SHIPPED=${out% }" >>"${GITHUB_ENV:-/dev/null}"
  ) 8>"$CHANGE_SHIPPED/.lock"
}

# <root> <uv sync args...>: uv sync --frozen into the root's venv, which a runner keeps between runs. uv
# only reinstalls a package whose version changed, so a file an earlier install left behind survives and
# can shadow the locked wheel. The venv is therefore rebuilt (from uv's warm cache) whenever uv.lock
# differs from the one it was last synced to, and kept as it is while the lock is unchanged.
locked_sync() {
  local root=$1 stamp="$1/.venv/.change-lock" want
  want=$(sha256sum "$root/uv.lock" | cut -d' ' -f1)
  [ "$(cat "$stamp" 2>/dev/null)" = "$want" ] || rm -rf "$root/.venv"
  unstuck env -C "$root" uv sync --frozen "${@:2}" || return
  printf %s "$want" >"$stamp"
}

# <cmd> from <dir>, inside the repo's flake shell when its root holds a flake.nix: the shell
# its own CI used, carrying the JDK, the SDKs and system libraries such as webkitgtk. Under
# CHANGE_FLAKE_ROOTS (a group leg's scratch dir) the shell is realised once as a profile there,
# a GC root: auto-GC on a full store otherwise deletes it between members, and each next one
# fetched it again (rootstock run 44321045841: 5 h).
in_flake() {  # <dir> <cmd...>
  local top shell scratch= rc=0
  top=$(git -C "$1" rev-parse --show-toplevel) || return
  if [ -f "$top/flake.nix" ]; then
    if [ -n "${CHANGE_FLAKE_ROOTS:-}" ]; then
      shell=$CHANGE_FLAKE_ROOTS/$(cksum <<<"$top" | cut -d' ' -f1)
    else
      scratch=$(mktemp -d) || return
      shell=$scratch/shell
    fi
    # -L makes work in the build daemon visible as writes by the client.
    [ -e "$shell" ] || unstuck --realise nix develop -L --accept-flake-config --profile "$shell" "$top" --command true || rc=$?
    set -- "$1" nix develop --accept-flake-config "$shell" --command "${@:2}"
  fi
  if [ "$rc" = 0 ]; then
    unstuck env -C "$1" "${@:2}" || rc=$?
  fi
  [ -z "$scratch" ] || rm -rf "$scratch"
  return "$rc"
}

# uv's own map of the workspace holding member dir $1: sets root, dir and name.
ws() {
  local meta
  dir=$(cd "$1" && pwd -P)
  meta=$(cd "$dir" && uv workspace metadata --preview-features workspace-metadata)
  root=$(jq -r .workspace_root <<<"$meta")
  name=$(jq -r --arg p "$dir" '.members[] | select(.path == $p) | .name' <<<"$meta")
  [ -n "$name" ] || die "$1 is not a member of the uv workspace at $root"
}

# mypy as the repo configures it: a mypy.ini at the workspace root, else the member's
# own [tool.mypy] over the `files` it names, else its src/, else the member.
typecheck() {  # <root> <dir> <name>
  local cwd args cache rel=${2#"$1"}
  rel=${rel#/}
  if [ -f "$1/mypy.ini" ]; then
    cwd=$1 args=(--config-file mypy.ini "${rel:-.}")
  elif grep -q '^\[tool\.mypy\]' "$2/pyproject.toml"; then
    cwd=$2 args=()
    python3 -c 'import sys, tomllib; sys.exit(0 if tomllib.load(open(sys.argv[1], "rb"))["tool"]["mypy"].get("files") else 1)' \
      "$2/pyproject.toml" || { [ -d "$2/src" ] && args=(src); } || args=(.)
  else
    note "$3: no mypy config, so no type-check" && return 0
  fi
  # A cache per member (every member has a tests.conftest, and a shared cache serves one the
  # other's), kept in the runner unit's persistent HOME so a library leg's sweep runs warm.
  cache="${HOME:-${TMPDIR:-/tmp}}/.cache/change-mypy/${GITHUB_REPOSITORY:-local}/$(cksum <<<"${2#"$1"}" | cut -d' ' -f1)"
  echo "== mypy $3 =="
  reported "mypy $3" unstuck env -C "$cwd" MYPY_CACHE_DIR="$cache" uv run --no-sync mypy "${args[@]}"
}

# pytest on <path> from <cwd> in the workspace env at <root>, CHANGE_WORKERS workers (the
# member's [tool.change] workers, default two) when xdist is there: each worker holds the app
# (about 0.75 GB), and at four workers four legs filled the host's 16G runner pool and were
# OOM-killed (01/11), so a member raises it only for a measured footprint. The paths go absolute: a conftest that changes
# directory at import would otherwise start xdist's workers where a relative path names nothing.
tests() {  # <root> <cwd> <path>... [NAME=value...]
  local args=(-p no:cacheprovider) paths=() env=() a
  for a in "${@:3}"; do
    if [[ $a =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then env+=("$a"); else paths+=("$a"); fi
  done
  (cd "$1" && uv run --no-sync python -c 'import xdist' 2>/dev/null) && args+=(-n "${CHANGE_WORKERS:-2}")
  # A scoped run judges the tests it ran: the repo's whole-suite coverage floor is main's run's.
  if [ -n "${scoped_run:-}" ] && (cd "$1" && uv run --no-sync python -c 'import pytest_cov' 2>/dev/null); then
    args+=(--cov-fail-under=0)
  fi
  # pytest's slowest 30 tests go to the run's summary page; its own output and status stand.
  local out rc=0 t=$SECONDS label=$3
  [ "${#paths[@]}" -eq 1 ] || label="${#paths[@]} test files"
  out=$(mktemp)
  (cd "$2" && mapfile -t abs < <(realpath "${paths[@]}") &&
    unstuck env "${env[@]}" uv run --no-sync --project "$1" python -m pytest "${abs[@]}" "${args[@]}" --durations=30 --durations-min=0) | tee "$out" || rc=$?
  {
    echo "- pytest $label: $((SECONDS - t)) s$([ "$rc" = 0 ] || echo " (exit $rc)")"
    echo "<details><summary>pytest $label: slowest tests</summary>"
    echo
    echo '```'
    sed -n '/ slowest .* durations /,/^=\+ .* =\+$/p' "$out" | sed '$d'
    echo '```'
    echo "</details>"
  } >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
  rm -f "$out"
  return "$rc"
}

# Every tracked tests/ in the repo at <top> outside the members at the given paths (the root
# member's aside), the planner's ignored dirs and any other project: sets found.
repo_tests() {  # <top> [member-path...]
  local t p files dirs
  found=()
  files=$(git -C "$1" ls-files) || return
  mapfile -t dirs < <(awk -F/ '{for (i = 1; i < NF; i++) if ($i == "tests") {
    s = $1; for (j = 2; j <= i; j++) s = s "/" $j; print s; break }}' <<<"$files" | sort -u)
  for t in "${dirs[@]}"; do
    case $t in docs/* | .claude/* | .github/* | .vscode/*) continue ;; esac
    for p in "${@:2}"; do
      if [ -n "$p" ] && [[ $t == "$p/"* ]]; then continue 2; fi
    done
    p=$(dirname "$t")
    while [ "$p" != . ]; do
      if [ -f "$1/$p/pyproject.toml" ] || [ -f "$1/$p/package.json" ] || [ -f "$1/$p/copier.yaml" ]; then
        note "$t is inside $p, a project that is not a member: not run" && continue 2
      fi
      p=$(dirname "$p")
    done
    found+=("$t")
  done
}

# Its own tests/, run from the workspace root as the repos' own runners do, under any
# build.smoke_env its server_config.json declares; on a leg the plan scoped, only the test
# files of CHANGE_TESTS (paths in the member), in one run, and on any other check leg
# (CHANGE_FAST) none. The repo's root member owns every path the other members do not, so it
# runs every tests/ repo_tests finds.
suite() {  # <root> <dir> <name>
  local smoke=() found=() members=() t known top rc=0 rel=${2#"$1"} scoped=
  rel=${rel#/}
  # Explicit: uv.sh tests this with ||, which turns off set -e in here.
  top=$(cd "$(git -C "$2" rev-parse --show-toplevel)" && pwd -P) || return
  if [ -n "${CHANGE_TESTS:-}" ]; then
    read -ra found <<<"$CHANGE_TESTS"
    scoped=1
    note "$3: ${#found[@]} test files reach the change; main's run tests it whole"
    found=("${found[@]/#/${rel:+$rel/}}")
  elif [ "${CHANGE_FAST:-}" = true ]; then
    note "$3: no test file reaches the change short of the whole suite; main's run tests it" && return 0
  elif [ "$2" = "$top" ]; then
    known=$(python3 "$here/plan.py" --repo "$top" --head HEAD --base HEAD) || return
    mapfile -t members < <(jq -r '.members[].path' <<<"$known")
    repo_tests "$top" "${members[@]}" || return
  elif [ -d "$2/tests" ]; then
    found=("${rel:+$rel/}tests")
  fi
  [ "${#found[@]}" -gt 0 ] || { note "$3: no tests/, nothing to run"; return 0; }
  [ -f "$2/server_config.json" ] &&
    mapfile -t smoke < <(jq -r '.build.smoke_env // {} | to_entries[] | "\(.key)=\(.value)"' "$2/server_config.json")
  if [ -n "$scoped" ]; then scoped_run=1 tests "$1" "$1" "${found[@]}" "${smoke[@]}" || rc=1
  else for t in "${found[@]}"; do tests "$1" "$1" "$t" "${smoke[@]}" || rc=1; done
  fi
  return "$rc"
}

# The workspace at $1 installed whole, then the members at the given dirs (every member,
# given none) type-checked four at a time.
typecheck_all() {  # <root> [member-dir...]
  # Explicit: callers test this with ||, which turns off set -e in here.
  locked_sync "$1" --all-packages --all-extras || return
  if [ $# -gt 1 ]; then printf '%s\n' "${@:2}"; else
    (cd "$1" && uv workspace metadata --preview-features workspace-metadata) | jq -r '.members[].path'
  fi | xargs -r -P 4 -n 1 "$here/typecheck.sh"
}

# <workflow> <label...>: the labels (`test <member>` or a job's name) that a run of <workflow>
# passed on a tree where nothing they read differs from head's, printed one per line as
# `<label><TAB><why>`. Read newest first: the first 30 of this repo's own among its last 100 completed runs
# (a fork's run carries its own workflow; a pull request's run tests its merge ref, not its
# head, so it is no evidence). A run at or below the base is main's own history, which the base
# already answers. Reads $repo, $head, $base, $slug.
# A `test` label is answered by the step that ran the suite, never by its job's or run's status:
# a leg's `suite`, or a group's `suite passed:`/`suite failed:` names. It holds when the plan from
# that run's head to this one reaches neither the member nor, transitively, a workspace member it
# depends on. The newest such run that ran the suite decides: passed, it is not run again;
# failed, it is. A run that cannot be read ends the search: what it holds is unknown.
# Any other label is a job that succeeded, and reads the whole tree, so only a run on this very
# tree (its branch, before it landed and however it was rebased) answers it.
# shellcheck disable=SC2154
tested() {
  local wf=$1 need runs id sha l n why reached ran
  shift
  need=$(printf '%s\n' "$@")
  [ -n "$need" ] || return 0
  runs=$(gh_read "repos/$slug/actions/workflows/$wf/runs?status=completed&per_page=100" \
    --jq '[.workflow_runs[] | select(.event != "pull_request" and .head_repository.full_name == .repository.full_name)][:30][] | "\(.id) \(.head_sha)"') ||
    { note "$wf's runs cannot be listed: no older run answers" >&2; return 0; }
  while read -r id sha; do
    [ -n "$need" ] || return 0
    [ -n "$id" ] && [ "$id" != "${GITHUB_RUN_ID:-}" ] || continue
    ! { [ -n "$base" ] && git -C "$repo" merge-base --is-ancestor "$sha" "$base" 2>/dev/null; } || continue
    # One line per verdict: a label it passed, or `!label` for a suite it failed.
    ran=$(gh_read --paginate "repos/$slug/actions/runs/$id/jobs?per_page=100" \
      --jq '.jobs[] | (.name | sub("^[^ ]+ / "; "")) as $job
        | (($job | capture("^(test|library) (?<n>.+)$").n) // null) as $m
        | (.conclusion == "success") as $ok
        | (select($ok and $m == null) | $job),
          (.steps[]? | select(.conclusion == "success" or .conclusion == "failure")
            | (if .conclusion == "success" then "" else "!" end) as $not
            | if .name == "suite" and $m != null then $not + "test " + $m
              elif .conclusion != "success" then empty
              elif .name | startswith("suite passed: ") then .name | ltrimstr("suite passed: ") | split(" ")[] | "test " + .
              elif .name | startswith("suite failed: ") then .name | ltrimstr("suite failed: ") | split(" ")[] | "!test " + .
              else empty end)') || { note "run $id's jobs cannot be read: it may hold a red suite, so no older run answers" >&2; return 0; }
    grep -qxFf <(printf '%s\n' "$need"; sed 's/^/!/' <<<"$need") <<<"$ran" || continue
    git -C "$repo" cat-file -e "$sha^{commit}" 2>/dev/null ||
      git -C "$repo" fetch -q --no-tags origin "$sha" 2>/dev/null ||
      { note "run $id's commit ${sha:0:12} cannot be fetched: no older run answers" >&2; return 0; }
    reached=
    if grep -q '^test ' <<<"$need"; then
      reached=$(python3 "$here/plan.py" --repo "$repo" --head "$head" --base "$sha" 2>/dev/null |
        jq -r '(.members | map({key: .name, value: .dependents}) | from_entries) as $d
          | def down: . as $s | ($s + [$s[] | $d[.][]?]) | unique | if . == $s then . else down end;
          [(.members[] | select(.test) | .name)]
          | down | .[]') ||
        { note "run $id at ${sha:0:12} cannot be planned from: no older run answers" >&2; return 0; }
    fi
    while IFS= read -r l; do
      grep -qxF -e "$l" -e "!$l" <<<"$ran" || continue
      if [[ $l == "test "* ]]; then
        n=${l#test }
        ! grep -qxF "$n" <<<"$reached" || continue
        if grep -qxF "!$l" <<<"$ran"; then
          note "$n failed its suite in run $id at ${sha:0:12} and nothing it reads moved since: tested again" >&2
          need=$(grep -vxF "$l" <<<"$need" || true)
          continue
        fi
        why="passed run $id at ${sha:0:12}, and nothing it reads moved since: not tested again"
        note "$n $why" >&2
      else
        git -C "$repo" diff --quiet "$sha" "$head" || continue
        why="passed run $id on this very tree (${sha:0:12}): not run again"
        note "$l $why" >&2
      fi
      printf '%s\t%s\n' "$l" "$why"
      need=$(grep -vxF "$l" <<<"$need" || true)
    done <<<"$need"
  done <<<"$runs"
}

#!/usr/bin/env bash
# Resolve head and bases for the event, run plan.py, and hand its legs to the workflow.
# A pull request diffs from its merge-base. A push or dispatch diffs from the newest run of
# this workflow on main that went green and whose head is an ancestor of this one, so code a
# red run left unshipped ships with the next green one, carried once (see walk); an image diffs from the
# revision running live. A root image whose containers carry household.run-from-source=true
# serves code its host fast-forwards from a checkout, so it builds only when its environment
# moved, and waits on no test. A fork's pull request fails the plan: its code never runs here, so nothing would check it.
# A tag plans nothing either: it releases through the repo's own release workflow.
# A member whose own suite a non-pull-request run of this workflow passed, on a tree where
# nothing it reads differs from this push's, skips its test leg and ships on that test, whatever
# else that run did. The repo's pre-commit job and its `repo typecheck` and `repo suites` legs skip on
# a run that passed them on this very tree (lib.sh tested). Each reuse is in the plan's reasons.
# Only a run that ships sweeps its libraries, each for what no other leg of the run does. A changed
# library makes the repo suites due, over it and its dependents, unless the repo root is a uv member.
# A pull request, or any other run that ships nothing, checks (plan.py --fast): its legs are
# named `check <member>` and pass no tree on, so main's own run tests the member whole. A uv
# member tests the files its change reaches (src/ or a flat layout); one it can select none for
# (a lock, a migration, a composing module) tests whole. The landing gate, a dispatch on a
# branch that foreman fast-forwards onto main when it goes green, tests its members whole, its
# legs named `test <member>`, so main's run at the same commit skips them (above), and ships
# nothing. A root image that runs from source goes live at landing, so its
# members test whole before it unless its host puts back a commit main's run turns red (its
# containers' household.puts-back-red=true).
# More than CHANGE_GROUPS members of one runner class share that many group legs (group.sh),
# Gradle's past CHANGE_GRADLE_GROUPS, its pool's size; a library, an image's member or a
# declared-runner member keeps its own leg. A member that ships with a library of this run
# (a carrier) has its legs, or groups, of its own, which start once the library legs end.
# Usage: plan.sh <repo-dir> [head [base]]   (outputs on stdout, summary on stderr by hand)
. "$(dirname "$0")/lib.sh"
repo=$(cd "${1:-.}" && pwd) head=${2:-} base=${3:-}
ev=${GITHUB_EVENT_NAME:-} event=${GITHUB_EVENT_PATH:-/dev/null} roll=${ROLL:-}
bases=() whole=() fast=() history='' partial_runs=() planned_from=()
ship=false precommit_reused=false sweeps='[]'
[ "${GITHUB_REF:-}" = refs/heads/main ] && [[ $ev =~ ^(push|workflow_dispatch)$ ]] && ship=true
landing=false
[ "$ship" = true ] || [ "$ev" != workflow_dispatch ] || landing=true
[ "$ship" = true ] || [ "$landing" = true ] || fast=(--fast)
none='{"members":[],"artefacts":[],"libraries":[],"repo_suites":false,"typecheck_all":false,"changed_members":"","reasons":{}}'

# The newest run of this workflow on main that went green and whose head is an ancestor of
# this one: sets base, and history when main has any completed run at all. A run that did not
# go green may have left some of what it planned unshipped, so it is no base: the next run diffs
# from the last green one and takes the failed run's code with it. partial_runs gets each red or
# cancelled run since, as "id sha", newest first: what it did publish is planned from there.
# A red run's code is carried once: when a second run since the last green one also went red,
# the first was carried and failed again, so the base moves up to its head and the next run
# carries only what the second added. A leg that keeps failing is fixed forward by a change to
# it, not re-run by every push. Reds are distinct commits (a retry dispatch on one commit is
# one), never the head itself. A run that may have tested nothing (cancelled, skipped,
# startup_failure, stale, neutral, action_required) counts for neither side: only a conclusion
# of failure or timed_out, which means a leg ran and went red, is a carry. With no green run
# in the window there is no base, as before.
walk() {
  local runs id sha kind end reds=()
  runs=$(gh_read "repos/$slug/actions/workflows/change.yaml/runs?branch=main&status=completed&per_page=20" \
    --jq '.workflow_runs[] | "\(.id) \(.head_sha) \(.event) \(.conclusion)"') || {
    [[ $runs != *'HTTP 40'[34]* ]] ||
      die "cannot list $slug's change.yaml runs: the caller must grant actions: read (by hand, pass a base)"
    die "cannot list $slug's change.yaml runs: $runs"
  }
  [ -z "$runs" ] || history=1
  while read -r id sha kind end; do
    [ -n "$id" ] && [ "$kind" != pull_request ] || continue
    git -C "$repo" merge-base --is-ancestor "$sha" "$head" 2>/dev/null || continue
    case $end in
      success)
        if [ "${#reds[@]}" -ge 2 ]; then
          base=${reds[1]}
          note "base: red run at ${base:0:12}: its code was carried once and went red again"
        else
          base=$sha
          note "base: run $id at ${sha:0:12}"
        fi
        return ;;
      cancelled) partial_runs+=("$id $sha") ;;
      skipped | startup_failure | stale | neutral | action_required) ;;
      *)
        partial_runs+=("$id $sha")
        [ "$sha" = "$head" ] || [[ " ${reds[*]-} " == *" $sha "* ]] || reds+=("$sha")
        ;;
    esac
  done <<<"$runs"
  [ -z "$history" ] || note "no green run among main's last 20: no base, so every member tests and none ships"
}

fork=$(jq -r '.pull_request.head.repo.full_name // empty' "$event")
if [ "${GITHUB_REF_TYPE:-}" = tag ]; then
  note "a tag releases through the repo's own release workflow, for an outside consumer: nothing is planned"
  plan=$none
elif [ -n "$fork" ] && [ "$fork" != "${GITHUB_REPOSITORY:-}" ]; then
  die "pull request from the fork $fork: a fork's code never runs on a household runner, so nothing checked it. Push the branch to ${GITHUB_REPOSITORY:-this repo} and open the pull request from there (a collaborator without write access asks for it)."
else
  if [ "$ev" = pull_request ]; then
    head=$(jq -r .pull_request.head.sha "$event")
    base=$(git -C "$repo" merge-base "$(jq -r .pull_request.base.sha "$event")" "$head")
  else
    head=$(git -C "$repo" rev-parse "${head:-HEAD}")
    slug=${GITHUB_REPOSITORY:-$(cd "$repo" && gh repo view --json nameWithOwner -q .nameWithOwner)}
    if [ -n "$base" ]; then
      base=$(git -C "$repo" rev-parse "$base")
    else
      walk
      [ -n "$base$history" ] || base=$(git -C "$repo" rev-parse -q --verify "$(jq -r '.before // empty' "$event")^{commit}" || true)
    fi
  fi
  # Names only, so images map to their live revisions. A pull request reads only its root
  # images, and none on a runner that names no registry, which serves none of them.
  known=$(python3 "$here/plan.py" --repo "$repo" --head "$head" --base "$head")
  roots=$(jq -r '.artefacts[].image' <<<"$known")
  images=()
  [ "$ev" = pull_request ] && [ -z "${CHANGE_REGISTRY:-}" ] ||
    mapfile -t images < <(jq -r --arg ev "$ev" '.artefacts[].image,
      (.members[] | select(.deploy == "image" and $ev != "pull_request") | .name)' <<<"$known")
  for img in "${images[@]}"; do
    live=$("$here/live.sh" "$img")
    rev=${live%%$'\t'*} rest=${live#*$'\t'}
    source=${rest%%$'\t'*} back=${rest#*$'\t'}
    if [ "$ship" = false ] && [ "$source" = true ] && [ "$back" != true ] && grep -qxF "$img" <<<"$roots"; then
      whole+=(--whole "$img")
    fi
    [ "$ev" != pull_request ] || continue
    if [ -n "$rev" ] && git -C "$repo" rev-parse -q --verify "$rev^{commit}" >/dev/null; then
      bases+=(--base "$img=$rev")
    fi
    if [ "$source" != true ]; then :
    elif grep -qxF "$img" <<<"$roots"; then bases+=(--source "$img")
    else note "$img runs from source, but only a root image builds as one: it builds as before"
    fi
  done
  # What a red or cancelled run newer than base published is not published again: that member is
  # planned from the run's commit. Never an image's name: its deploy may have failed though its wheel
  # published.
  if [ "$ev" != pull_request ] && [ -n "$base" ]; then
    names=$(jq -r '.members[].name' <<<"$known")
    answered=$(printf '%s\n' "${images[@]}")
    for run in "${partial_runs[@]}"; do
      read -r id sha <<<"$run"
      ! git -C "$repo" merge-base --is-ancestor "$sha" "$base" || continue
      published=$(gh_read --paginate "repos/$slug/actions/runs/$id/jobs?per_page=100" \
        --jq '.jobs[] | (.name | sub("^[^ ]+ / "; "")) as $job
          | (select(.conclusion == "success" and ($job | startswith("publish "))) | $job | ltrimstr("publish ")),
            (.steps[]? | select(.conclusion == "success" and (.name | startswith("shipped: ")))
              | .name | ltrimstr("shipped: ") | split(" ")[])') ||
        { note "run $id's jobs cannot be read: no older run answers for what was published"; break; }
      while read -r n; do
        grep -qxF -e "$n" <<<"$names" || continue
        ! grep -qxF -e "$n" <<<"$answered" || continue
        answered+=$'\n'$n
        bases+=(--base "$n=$sha")
        planned_from+=("$n")
        note "$n: published by run $id at ${sha:0:12}, so it is planned from there"
      done <<<"$published"
    done
  fi
  plan=$(python3 "$here/plan.py" --repo "$repo" --head "$head" ${base:+--base "$base"} "${bases[@]}" "${fast[@]}" "${whole[@]}" --roll "$roll")
  # Root tests/ are the gate on a library's dependents, unless the root is a uv member, whose own leg
  # runs them. A library a red run published counts too, so a suite it failed runs again.
  suite=false
  ! git -C "$repo" cat-file -e "$head:tests" 2>/dev/null || suite=true
  gate=$suite
  ! jq -e 'any(.members[]; .path == "" and .toolchain == "uv")' <<<"$known" >/dev/null || gate=false
  # The repo suites check the contracts of changed_members: a published member's is among them.
  plan=$(jq -c --argjson gate "$gate" '.libraries as $l
    | [.members[] | select($gate and ((.test and (.name | IN($l[]))) or (.library and (.name | IN($ARGS.positional[])))))] as $libs
    | if $libs != [] then .repo_suites = true | .reasons.repo_suites += [$libs[] | "library " + .name] else . end
    | if .repo_suites then .changed_members |= (split(",") + $ARGS.positional + [$libs[] | .name, .dependents[]] | unique | join(",")) else . end' \
    --args "${planned_from[@]}" <<<"$plan")
  # Before reuse drops a suite or the repo type-check. A library's `check` is its dependents with
  # no leg to type-check them (`repo typecheck` does every member); its `contract` is who the repo's
  # root tests/ runs for, less those `repo suites` runs it for.
  if [ "$ship" = true ]; then
    sweeps=$(jq -c --argjson suite "$suite" --argjson gate "$gate" '. as $p | [.libraries[] as $n | $p.members[] | select(.name == $n and .test)
      | {name, path, check: (if $p.typecheck_all then [] else .dependents - $p.legs end),
         contract: (if $suite then [.name] + .dependents | if $p.repo_suites then . - (if $gate then $p.changed_members | split(",") else $p.legs end) else . end | join(",") else "" end)}
      | select(.check != [] or .contract != "")]' <<<"$plan")
  fi
  if [ "$ev" != pull_request ] && [ -z "$roll" ]; then
    # A dispatch on main checks every file, which an earlier run's range did not: its precommit runs.
    mapfile -t labels < <({ [ "$ev" = push ] || [ "$landing" = true ]; } && echo precommit
      jq -r '(.members[] | select(.test) | "test " + .name), (select(.repo_suites) | "repo suites"), (select(.typecheck_all) | "repo typecheck")' <<<"$plan")
    mapfile -t passed < <(tested change.yaml "${labels[@]}")
    ! grep -q $'^precommit\t' < <(printf '%s\n' "${passed[@]-}") || precommit_reused=true
    # A library keeps its leg, suite skipped: its pass marker in this run is what its dependents ship on.
    [ "${#passed[@]}" -eq 0 ] || plan=$(jq -c 'reduce ($ARGS.positional[] | split("\t")) as [$label, $why] (.;
      if $label == "precommit" then .reasons.precommit = [$why]
      elif $label == "repo suites" then .repo_suites = false | .reasons.repo_suites = [$why]
      elif $label == "repo typecheck" then .typecheck_all = false | .reasons.typecheck_all = [$why]
      else ($label | ltrimstr("test ")) as $n
        | (.members[] | select(.name == $n)).test = false | (.members[] | select(.name == $n)).reused = true | .reasons[$n] += [$why] end)' --args "${passed[@]}" <<<"$plan")
  fi
fi

# A marker per member: its own leg's `passed` step, which wait.sh reads. A member's `waits`
# are the markers of this run's libraries it ships with, transitively (`carried_by`): it ships
# none of them red. Libraries run dependencies first, since each runs alone and may wait on another.
plan=$(jq -c 'def marker: "passed-" + gsub("[^A-Za-z0-9._-]"; "_");
  (.members | map({key: .name, value: .carried_by}) | from_entries) as $deps
  | def below: . as $s | ($s + [$s[] | $deps[.][]?]) | unique | if . == $s then . else below end;
  (.libraries | map({key: ., value: (([.] | below) - [.])}) | from_entries) as $under
  | .members |= map(.name as $n | . + {marker: ($n | marker),
      waits: [$under | to_entries[] | select(any(.value[]; . == $n)) | .key | marker]})
  | .libraries |= sort_by(. as $l | [$under[] | select(any(.[]; . == $l))] | length)' <<<"$plan")
# A leg that publishes a wheel or an MCP server, and its `pwaits`: the libraries it waits on whose own
# publish this run makes, since a dependant publishes only once its library has.
plan=$(jq -c --argjson s "$ship" 'def pub: if .mcp then "mcp" else .deploy end;
  def rel: .deploy_now and $s and (pub | IN("wheel", "mcp"));
  def marker: gsub("[^A-Za-z0-9._-]"; "_");
  .libraries as $l | [.members[] | select(rel and (.name | IN($l[]))) | "published-" + (.name | marker)] as $lp
  | .members |= map(. + {pwaits: [.waits[] | sub("^passed-"; "published-") | select(IN($lp[]))]})' <<<"$plan")
# Images build after the tests, off the test legs: BuildKit's memory is outside every runner's cap.
# One whose build runner differs from its deploy runner is `split`: it builds in its own job.
deploys=$(jq -c --argjson s "$ship" '(.members | map({key: .name, value: .}) | from_entries) as $by
  | [.members[] | select(.deploy_now and .deploy == "image")
     | {kind: "image", path: (.path | if . == "" then "." end), name, markers: ([.marker] + .waits), build_on, deploy_on}]
  + [.artefacts[] | select(.build) | {kind: "image", path: ".", name: .image,
     markers: (if .source then [] else [.members[] | $by[.] | (select(.test or (.deploy_now and $s)) | .marker), .waits[]] | unique end),
     build_on, deploy_on}]
  | map(. + {split: ((.build_on | sort) != (.deploy_on | sort))} | . + {phase: (if .split then "release" else "" end)})' <<<"$plan")
groups=${CHANGE_GROUPS:-6} gradle=${CHANGE_GRADLE_GROUPS:-2}
# A carrier waits on its libraries' markers, and a leg waiting on one of an unfinished leg holds
# a runner that leg needs: four did, on the four test units, for 1.5 h.
split=$(jq -c --argjson s "$ship" --argjson n "$groups" --argjson gn "$gradle" 'def pub: if .mcp then "mcp" else .deploy end;
  def rel: .deploy_now and $s and (pub | IN("wheel", "mcp"));
  def class: if .toolchain == "gradle" then "gradle-" elif rel and .waits != [] then "carrier-" elif rel then "release-" else "" end;
  .libraries as $l | [.artefacts[].members[]] as $held
  | [.members[] | select((.test or (.deploy_now and $s)) and (.name | IN($l[]) | not))] as $run
  | [$run[] | select((has("test_on") | not) and .deploy != "image" and (.name | IN($held[]) | not))] as $el
  | def legs($cs): [$cs[] as $c | (if $c == "gradle-" then $gn else $n end) as $k
     | [$el[] | select(class == $c)] | select(length > $k) | to_entries | group_by(.key % $k)
     | to_entries[] | {name: ($c + "group-" + (.key + 1 | tostring)), release: ($c | IN("release-", "carrier-")),
       gradle: ($c == "gradle-"), members: (.value | map(.value))}
     | . + {fast: all(.members[]; .fast),
       deep: ($s and any(.members[]; .deploy_now))}];
  legs(["", "release-", "gradle-"]) as $g | legs(["carrier-"]) as $cg
  | ($run - [$g[].members[], $cg[].members[]]) as $own
  | {groups: $g, members: [$own[] | select(class != "carrier-")],
     carrier_groups: $cg, carriers: [$own[] | select(class == "carrier-")]}' <<<"$plan")
# A wheel or an MCP server of a leg of its own publishes after its leg passed, in `publish-library`
# (a library, one at a time and dependencies first) or `publish` (the rest, once the libraries are on
# the index); a group's members publish inside the group's leg.
ship_row='def pub: if .mcp then "mcp" else .deploy end; select(.deploy_now and $s and (pub | IN("wheel", "mcp")))
  | {kind: pub, path: (.path | if . == "" then "." end), name, markers: ([.marker] + .waits + .pwaits)}'
ships=$(jq -c --argjson s "$ship" --argjson sp "$split" '([$sp.members[], $sp.carriers[]] | map(.name)) as $legs
  | [.members[] | select(.name | IN($legs[])) | '"$ship_row"']' <<<"$plan")
lib_ships=$(jq -c --argjson s "$ship" '. as $p | [.libraries[] as $n | $p.members[] | select(.name == $n) | '"$ship_row"']' <<<"$plan")
{
  echo "plan=$plan"
  echo "head=$head"
  echo "base=$base"
  echo "members=$(jq -c .members <<<"$split")"
  echo "groups=$(jq -c .groups <<<"$split")"
  echo "carriers=$(jq -c .carriers <<<"$split")"
  echo "carrier_groups=$(jq -c .carrier_groups <<<"$split")"
  echo "libraries=$(jq -c '[.libraries[] as $n | .members[] | select(.name == $n)]' <<<"$plan")"
  echo "sweeps=$sweeps"
  echo "deploys=$deploys"
  echo "ships=$ships"
  echo "lib_ships=$lib_ships"
  echo "builds=$(jq -c '[.[] | select(.split) | .phase = "build"]' <<<"$deploys")"
  echo "repo=$(jq -c '[(.repo_suites | select(.) | "suites"), (.typecheck_all | select(.) | "typecheck")] | select(. != [])' <<<"$plan")"
  echo "changed=$(jq -r .changed_members <<<"$plan" | tr -cd 'A-Za-z0-9._,-')"
  echo "ship=$ship"
  echo "precommit_reused=$precommit_reused"
} >>"${GITHUB_OUTPUT:-/dev/stdout}"
{
  echo "### change: \`${base:0:12}\` → \`${head:0:12}\`"
  jq -r 'if .reasons == {} then "Nothing changed that runs anything."
    else .reasons | to_entries[] | "- **\(.key)**: \(.value | join(", "))" end' <<<"$plan"
} >>"${GITHUB_STEP_SUMMARY:-/dev/stderr}"

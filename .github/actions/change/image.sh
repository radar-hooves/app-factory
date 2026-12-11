#!/usr/bin/env bash
# An image member's deploy: build once on the household builder, pushing :<sha> from BuildKit, pull and smoke it,
# point :latest at it, have the host's stack-up recreate this host's containers of :latest on it
# and on their declared compose config, then watch them come up healthy on that very image.
# A failed or interrupted go-live points :latest back at the digest it replaced, has stack-up
# recreate them again and watches that too. Its state waits in $RUNNER_TEMP until then, so
# `--rollback`, the deploy job's step after a cancel or a failure, finishes what a killed run could not.
# A container labelled household.run-from-source=true is its host's to move onto a new image:
# none is counted, recreated or watched, here or in a rollback.
# The build context is the member, or the repo-relative `[tool.change] context` its
# pyproject.toml declares; the Dockerfile is always the member's own. Its `secrets` table
# maps a BuildKit secret id to the runner environment variable naming the file that holds it
# (`secrets = { npmrc = "NPM_CONFIG_USERCONFIG" }`; a `//host/:tokenHelper=<script>` line in it is mounted as `//host/:_authToken=<the token the script prints>`, handed to BuildKit by environment); `netrc` is $NETRC unless declared; with no $NETRC it is built at job time from
# `keyring get` for the private index (UV_INDEX_GODSWOOD_URL, UV_INDEX_GODSWOOD_USERNAME) and handed to BuildKit by environment, never on disk or in argv.
# A build also attaches the image's CycloneDX SBOM and SLSA provenance by digest and signs it, as OCI referrers, offline: it needs
# cosign and syft on PATH and CHANGE_SIGNING_KEY_FILE, the private key's path (empty password), and fails "not released" without them.
# The image ref is <registry>/<owner>/<name>, lowercased.
# A phase splits the work across two runners: `build` builds and pushes :<sha> from BuildKit, then pulls and smokes it;
# `release` (on the host that runs it) points :latest at that :<sha> and goes live. Without
# one, a single runner does both.
# Where the host keeps its locks, two runs rolling one image here take turns: the second waits,
# then skips when this host already runs its commit or a newer one. A build phase only waits.
# A host without the directory (or flock) rolls unlocked.
# Usage: image.sh <member-dir> <image-name> <sha> [build|release]
#        image.sh <member-dir> <image-name> --rollback
. "$(dirname "$0")/lib.sh"
. "$(dirname "$0")/live.sh"
# <npmrc> <var>: sets <var> to it with each `tokenHelper=<script>` line replaced by the `_authToken=` the script prints
# (a leading "Bearer " dropped). A variable, never stdout, so the mask line stays out of the body.
resolve_npmrc() {
  local line cmd tok out=
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ $line =~ ^(.*):tokenHelper=(.*)$ ]]; then
      cmd=${BASH_REMATCH[2]}
      tok=$("$cmd") && tok=${tok#Bearer } && [ -n "$tok" ] || die "the token helper $cmd gave no token"
      [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$tok"
      out+=${BASH_REMATCH[1]}:_authToken=$tok$'\n'
    else
      out+=$line$'\n'
    fi
  done <"$1"
  printf -v "$2" %s "$out"
}
dir=$(cd "$1" && pwd) name=${2,,} sha=$3 phase=${4:-all}
case $phase in all | build | release) ;; *) die "unknown phase '$phase'" ;; esac
[ "$sha" != --rollback ] || phase=release
need CHANGE_REGISTRY
files=()
[ -z "${CHANGE_REGISTRY_CREDENTIAL_FILE:-}" ] || files+=(CHANGE_REGISTRY_CREDENTIAL_FILE)
if [ "$phase" != release ]; then
  need CHANGE_SIGNING_KEY_FILE
  files+=(CHANGE_SIGNING_KEY_FILE)
  for t in cosign syft; do command -v "$t" >/dev/null || die "$t is not on PATH: the runner must carry it to sign what it publishes"; done
  cfg='{}'
  [ ! -f "$dir/pyproject.toml" ] || cfg=$(python3 -c 'import json, sys, tomllib; print(json.dumps(tomllib.load(open(sys.argv[1], "rb")).get("tool", {}).get("change", {})))' "$dir/pyproject.toml")
  declare -A secret_env=([netrc]=NETRC)
  rows=$(jq -r '(.secrets // {}) | to_entries[] | [.key, (.value | tostring)] | @tsv' <<<"$cfg") ||
    die "[tool.change] secrets must be a table of secret id to environment variable name"
  while IFS=$'\t' read -r id var; do
    [ -n "$id" ] || continue
    [[ $id =~ ^[A-Za-z0-9_.-]+$ && $var =~ ^[A-Z_][A-Z0-9_]*$ ]] || die "[tool.change] secrets: '$id' = '$var' needs an id and an UPPER_CASE environment variable name"
    secret_env[$id]=$var
  done <<<"$rows"
  secrets=()
  for id in "${!secret_env[@]}"; do
    if [ "$id" = netrc ] && [ -z "${NETRC:-}" ] && [ -z "$(jq -r '.secrets.netrc // empty' <<<"$cfg")" ]; then
      need UV_INDEX_GODSWOOD_USERNAME UV_INDEX_GODSWOOD_URL
      index=$UV_INDEX_GODSWOOD_URL
      pw=$(keyring get "$index" "$UV_INDEX_GODSWOOD_USERNAME") && [ -n "$pw" ] || die "keyring has no login for $index as $UV_INDEX_GODSWOOD_USERNAME"
      [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$pw"
      host=${index#*://} host=${host%%/*}
      export CHANGE_NETRC_SECRET="machine $host login $UV_INDEX_GODSWOOD_USERNAME password $pw"
      unset pw
      secrets+=(--secret "id=netrc,env=CHANGE_NETRC_SECRET")
      continue
    fi
    need "${secret_env[$id]}"
    f=${!secret_env[$id]}
    if [ -r "$f" ] && grep -q ':tokenHelper=' "$f"; then
      # The mounted file cannot name a helper the build container lacks: it carries the token the helper prints.
      v=CHANGE_SECRET_${id//[^A-Za-z0-9]/_}
      resolve_npmrc "$f" "$v"
      export "${v?}"
      secrets+=(--secret "id=$id,env=$v")
      continue
    fi
    files+=("${secret_env[$id]}")
    secrets+=(--secret "id=$id,src=$f")
  done
fi
if [ "$phase" != build ]; then
  need CHANGE_STACK_UP
fi
for f in "${files[@]}"; do
  [ -r "${!f}" ] || die "$f (${!f}) is not readable by $(id -un)"
done
ref=$CHANGE_REGISTRY/$(printf %s "${GITHUB_REPOSITORY_OWNER:-radar-hooves}" | tr A-Z a-z)/$name
state=${RUNNER_TEMP:-${TMPDIR:-/tmp}}/change-image-$name.rollback
art=${RUNNER_TEMP:-${TMPDIR:-/tmp}}/change-image-$name
# A signal exits through the EXIT trap, so whatever is armed there runs.
trap 'exit 130' INT
trap 'exit 143' TERM

# No smoke script: the image must start, and pass its healthcheck, or with none stay up 20 s.
boot() {  # <image>
  local s i ok=1
  box=change-smoke-${GITHUB_RUN_ID:-local}-$$-$RANDOM
  trap 'docker rm -f "$box" >/dev/null 2>&1 || true' EXIT
  docker run -d --name "$box" "$1" >/dev/null || return
  for i in $(seq 60); do
    sleep 2
    s=$(docker inspect --format '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$box")
    case $s in
      running/starting) continue ;;
      running/none) [ "$i" -ge 10 ] || continue; ok=0 ;;
      running/healthy) ok=0 ;;
    esac
    break
  done
  [ "$ok" = 0 ] || { docker logs --tail 50 "$box" 2>&1; echo "smoke: $1 is $s, not up and healthy" >&2; }
  docker rm -f "$box" >/dev/null
  trap - EXIT
  return "$ok"
}

# With a credential file, its password goes to stdin, never through a variable or argv. Without one the
# runner's ~/.docker/config.json names a credential helper that answers every push and pull, so there is no login.
login() {
  [ -n "${CHANGE_REGISTRY_CREDENTIAL_FILE:-}" ] || return 0
  cut -d: -f2- "$CHANGE_REGISTRY_CREDENTIAL_FILE" |
    docker login "$CHANGE_REGISTRY" -u "$(cut -d: -f1 "$CHANGE_REGISTRY_CREDENTIAL_FILE")" --password-stdin >/dev/null
}

# Attaches $ref@$1's CycloneDX SBOM and SLSA provenance, then its signature: by digest, with the key, offline (no
# Rekor, Fulcio, timestamp authority or TUF), stored as OCI 1.1 referrers (cosign 3's way with a key) so no tag is added to count against retention.
# Provenance is BuildKit's own record, the metadata file of the build, given this run's builder, source and workflow.
attest() {  # <digest>
  local sub=$ref@$1 prefix
  local cs=(--key "$CHANGE_SIGNING_KEY_FILE" --use-signing-config=false --tlog-upload=false -y)
  export COSIGN_PASSWORD=
  [ "$(jq -r '.["containerimage.digest"]' "$art.meta")" = "$1" ] || { echo "the build's metadata names another digest than $1" >&2; return 1; }
  prefix=$(git -C "$dir" rev-parse --show-prefix)
  jq -e --arg sha "$sha" --arg repo "${GITHUB_REPOSITORY:-}" --arg srv "${GITHUB_SERVER_URL:-}" --arg wf "${GITHUB_WORKFLOW_REF:-}" \
    --arg run "${GITHUB_RUN_ID:-}" --arg runner "${RUNNER_NAME:-}" --arg df "${prefix}Dockerfile" '
    .["buildx.build.provenance"]
    | .builder.id = "household-buildx" + (if $runner == "" then "" else "@" + $runner end)
    | if $repo == "" then . else .invocation.configSource |= {uri: ("git+" + $srv + "/" + $repo), digest: {sha1: $sha}, entryPoint: $df} end
    | .invocation.environment += ({github_run_id: $run, github_workflow_ref: $wf} | with_entries(select(.value != "")))' \
    "$art.meta" >"$art.prov" || { echo "the build gave no provenance" >&2; return 1; }
  timed "image sbom" syft "registry:$sub" -q -o "cyclonedx-json=$art.sbom" &&
    timed "image attest sbom" cosign attest "${cs[@]}" --type cyclonedx --predicate "$art.sbom" "$sub" &&
    timed "image attest provenance" cosign attest "${cs[@]}" --type slsaprovenance --predicate "$art.prov" "$sub" &&
    timed "image sign" cosign sign "${cs[@]}" "$sub"
}

# running()'s rows on stdin that this pipeline moves: not a source-run one, whose host
# adopts a new image itself, holding off while a job runs inside.
moved() { awk -F'\t' '$6 != "true"'; }

# `CHANGE_STACK_UP <container>...` pulls each one's image, then, holding its stack's lock as
# every recreator on the host does, recreates its compose service when the image its tag
# names or its declared config moved (yggdrasil's stack-up). A rollback restores the image
# alone; reverting config is reverting its commit.
stack_up() { [ "$before" -eq 0 ] || "$CHANGE_STACK_UP" "${names[@]}"; }

# The registry answers :latest with digest $1, within a minute: stack-up pulls it moments later.
serves() {
  local i d
  # An absent digest would match an absent read.
  case $1 in "" | null) die "no digest to wait for $ref:latest to answer with" ;; esac
  for i in $(seq 12); do
    d=$(docker buildx imagetools inspect --format '{{json .Manifest}}' "$ref:latest" 2>/dev/null | jq -r .digest) || d=
    [ "$d" = "$1" ] && return 0
    sleep 5
  done
  echo "the registry still answers $ref:latest with ${d:-nothing}, not $1" >&2
  return 1
}

# As many containers of :latest here as before that this pipeline moves, each on image $1 (on any
# image but X when $1 is !X) and healthy or running; when one has no healthcheck, all
# unchanged 30 s on.
up() {  # <image id, or !id>
  local a b
  a=$(running "$ref" | moved | sort) || return
  awk -F'\t' -v n="$before" -v w="$1" '(w ~ /^!/ ? $5 == substr(w, 2) : $5 != w) || $2 !~ /^(healthy|running)$/ {bad = 1}
    END {exit bad || NR < n}' <<<"$a" || return
  grep -q $'\trunning\t' <<<"$a" || return 0
  sleep 30
  b=$(running "$ref" | moved | sort) && [ "$a" = "$b" ]
}

watch() {  # <image id, or !id>: up within 5 minutes
  local end=$((SECONDS + 300))
  until up "$1"; do
    [ "$SECONDS" -lt "$end" ] || {
      echo "after 5 minutes, $ref:latest here is (revision, health, container, restarts, image, run-from-source):" >&2
      running "$ref" >&2
      return 1
    }
    sleep 10
  done
}

# Puts :latest back at the digest it replaced, has stack-up recreate, watches this host return to
# the image it ran, and says what is true.
rollback() {
  trap '' INT TERM
  trap - EXIT
  local was="$name $sha did not go live"
  if [ -z "$prev" ]; then
    rm -f "$state"
    echo "$was; there was no :latest before it, so :latest stays $sha" >&2
    return 1
  fi
  if ! { login && docker buildx imagetools create --prefer-index=false -t "$ref:latest" "$ref@$prev"; }; then
    echo "$was, and restoring :latest to $prev failed: :latest is still $sha" >&2
    return 1
  fi
  # The state stays until this host is back, so a later --rollback asks and watches again.
  serves "$prev" || true
  stack_up || { echo "$was; :latest is back at $prev, but stack-up failed, so this host may still run $sha" >&2; return 1; }
  [ "$held" -eq 0 ] || note "$was; :latest is back at $prev, for this host to adopt in its $held source-run container(s) of it"
  if [ "$before" -eq 0 ]; then
    rm -f "$state"
    [ "$held" -gt 0 ] || note "$was; :latest is back at $prev. Nothing runs it on this host, so the restore is unverified here"
    return 0
  fi
  watch "${oldimg:-!$img}" || { echo "$was; :latest is back at $prev, but this host did not come back healthy on its previous image" >&2; return 1; }
  rm -f "$state"
  note "$was; :latest is back at $prev, and this host is healthy on ${old:-its previous image} again"
}

tree() {  # <pid>: its descendants, deepest first, then itself
  local c kids
  kids=$(cat /proc/"$1"/task/*/children 2>/dev/null || true)
  for c in $kids; do tree "$c"; done
  echo "$1"
}

if [ "$sha" = --rollback ]; then
  [ -f "$state" ] || { note "$name: nothing to roll back"; exit 0; }
  # shellcheck source=/dev/null
  . "$state"
  # The run that wrote it outlives a cancelled step: stop it and all it started first.
  if grep -qsa image.sh "/proc/$pid/cmdline"; then
    mapfile -t pids < <(tree "$pid")
    kill -KILL "${pids[@]}" 2>/dev/null || true
  fi
  if rollback; then exit 0; fi
  exit 1
fi

locks=${CHANGE_LOCKS:-/var/lib/ci-locks}
if [ -d "$locks" ] && command -v flock >/dev/null; then
  exec 9>"$locks/image-$name.lock"
  flock 9
fi
if [ "$phase" != build ]; then
  cur=$(running "$ref" | sole 1)
  if [ -n "$cur" ] && git -C "$dir" cat-file -e "$cur^{commit}" 2>/dev/null && git -C "$dir" merge-base --is-ancestor "$sha" "$cur"; then
    note "$name: this host already runs $cur, which is $sha or newer; skipping"
    exit 0
  fi
fi

if [ "$phase" != release ]; then
  ctx=$dir
  c=$(jq -r '.context // ""' <<<"$cfg")
  [ -z "$c" ] || ctx=$(cd "$(git -C "$dir" rev-parse --show-toplevel)/$c" && pwd)
  builder=household
  bk=buildx_buildkit_${builder}0
  want=${CONTAINER_CGROUP_PARENT:-}
  if [ -n "$want" ]; then
    # buildx stores a cgroup-parent driver option but does not apply it under the systemd cgroup driver, so with
    # CONTAINER_CGROUP_PARENT set the builder is a buildkitd this script starts itself in that slice, under the
    # same container and state volume, and a builder sitting elsewhere is replaced once, its cache kept.
    # Builds hold the builder's lock shared; the replacing job takes it exclusive without waiting, so a
    # replacement never lands under a running build (the host converges on a later build instead).
    if [ -d "$locks" ] && command -v flock >/dev/null; then exec 8>"$locks/builder-$builder.lock"; lk=1; else lk=; fi
    cur=$(docker inspect -f '{{.HostConfig.CgroupParent}}' "$bk" 2>/dev/null) || cur=
    if [ "$cur" != "$want" ] || ! docker buildx inspect "$builder" >/dev/null 2>&1; then
      if [ -z "$lk" ] || flock -x -n 8; then
        bxdir=${BUILDX_CONFIG:-$HOME/.docker/buildx}
        mkdir -p "$bxdir/instances"
        mount=()
        [ ! -f "$bxdir/buildkitd.default.toml" ] || mount=(-v "$bxdir/buildkitd.default.toml:/etc/buildkit/buildkitd.toml:ro")
        # buildx refuses its default buildkitd config for a remote driver: create the builder through a view of
        # its store without that file (the builder's own config is the mount above).
        view=$(mktemp -d)
        for f in "$bxdir"/*; do [ "${f##*/}" = buildkitd.default.toml ] || ln -s "$f" "$view/"; done
        docker buildx rm "$builder" --keep-state >/dev/null 2>&1 || true
        docker rm -f "$bk" >/dev/null 2>&1 || true
        docker run -d --name "$bk" --privileged --network host --cgroup-parent "$want" \
          -v "${bk}_state:/var/lib/buildkit" "${mount[@]}" --restart unless-stopped \
          moby/buildkit:buildx-stable-1 --allow-insecure-entitlement=network.host >/dev/null &&
          BUILDX_CONFIG=$view docker buildx create --name "$builder" --driver remote "docker-container://$bk" >/dev/null ||
          { rm -rf "$view"; die "cannot start the household builder in $want"; }
        rm -rf "$view"
      fi
    fi
    [ -z "$lk" ] || flock -s 8
  else
    # Two first deploys may race to create it: the loser takes the winner's.
    docker buildx inspect "$builder" >/dev/null 2>&1 ||
      docker buildx create --name "$builder" --driver docker-container --driver-opt network=host >/dev/null ||
      docker buildx inspect "$builder" >/dev/null 2>&1 ||
      die "cannot create the household builder"
  fi
  login
  timed "image build+push" env BUILDX_METADATA_PROVENANCE=min docker buildx build --builder household --push --provenance=false --sbom=false \
    --metadata-file "$art.meta" --pull --build-arg "GIT_SHA=$sha" "${secrets[@]}" -f "$dir/Dockerfile" -t "$ref:$sha" "$ctx"
  docker pull -q "$ref:$sha" >/dev/null
  img=$(docker image inspect --format '{{.ID}}' "$ref:$sha")
  [ "$(docker image inspect --format "$revision" "$ref:$sha")" = "$sha" ] ||
    die "$ref:$sha does not carry REVISION=$sha (its Dockerfile needs ARG GIT_SHA and ENV REVISION=\${GIT_SHA}), so no watch could see it go live; not released"

  probe=$dir/.github/image-smoke.sh
  [ -f "$probe" ] || probe=$dir/image-smoke.sh
  if [ -f "$probe" ]; then
    timed "image smoke" env IMAGE=$ref:$sha bash "$probe" || die "smoke: ${probe#"$dir"/} failed on $ref:$sha; not released"
  else
    timed "image smoke" boot "$ref:$sha" || die "smoke: $ref:$sha did not come up; not released"
  fi
  digest=$(docker buildx imagetools inspect --format '{{json .Manifest}}' "$ref:$sha" | jq -r .digest)
  case $digest in "" | null) die "cannot read the digest of $ref:$sha; not released" ;; esac
  attest "$digest" || { rm -f "$art".*; die "$ref@$digest could not be given its SBOM, provenance and signature; not released"; }
  rm -f "$art".*
else
  # Built elsewhere: the image id a container here runs is the config digest of the :<sha> manifest.
  login
  manifest=$(docker buildx imagetools inspect --raw "$ref:$sha") || die "cannot read $ref:$sha; the build job pushes it first"
  img=$(jq -r '.config.digest // empty' <<<"$manifest")
  [ -n "$img" ] || die "$ref:$sha is not a single-platform manifest, so no watch could tell its image"
fi

[ "$phase" != build ] || exit 0
if out=$(docker buildx imagetools inspect --format '{{json .Manifest}}' "$ref:latest" 2>&1); then
  prev=$(jq -r .digest <<<"$out")
else
  grep -q 'not found' <<<"$out" || die "cannot read $ref:latest: $out"
  prev=
fi
rows=$(running "$ref")
taken=$(moved <<<"$rows")
before=$(grep -c . <<<"$taken" || true)
held=$(($(grep -c . <<<"$rows" || true) - before))
live=$(sole 1 <<<"$rows") old=$(sole 1 <<<"$taken") oldimg=$(sole 5 <<<"$taken")
mapfile -t names < <(cut -f7 <<<"$taken" | sed -n 's#^/##p')
# A re-run of an older run must never roll production back, a source-run container's included.
[ -z "$live" ] || [ "$live" = "$sha" ] || no_rollback "$dir" "$name" "$live" "$sha" || exit 1

pid=$$
declare -p ref name sha img prev old oldimg before held names pid >"$state"
trap 'rollback || :; exit 1' EXIT
# Moved in the registry, not by a local tag: the live stacks share this daemon's :latest.
docker buildx imagetools create --prefer-index=false -t "$ref:latest" "$ref:$sha"
serves "$(docker buildx imagetools inspect --format '{{json .Manifest}}' "$ref:$sha" | jq -r .digest)" ||
  die "$ref:latest did not move to $sha"
stack_up || die "the host's stack-up did not recreate $name's containers on $sha"
[ "$held" -eq 0 ] || note "$ref:latest is $sha, for this host to adopt in its $held source-run container(s) of it"
if [ "$before" -gt 0 ]; then
  watch "$img" || die "$name $sha did not come up healthy on this host"
  note "$ref:latest is $sha, healthy on this host"
elif [ "$held" -eq 0 ]; then
  note "nothing runs $ref:latest on this host, so nothing here verifies it: :latest is $sha, unverified on this host"
fi
rm -f "$state"
trap - EXIT

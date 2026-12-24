#!/usr/bin/env bash
# One element, two placements, in a real browser (factory-selftest.yaml). The
# self-test render serves <selftest-card> (template/frontend/src/elements/); a
# second, ordinary stamp in another palette places it with its one line, typed
# from the service's own build; both pages must render it in the kit, each in
# its own palette (drive.mjs).
#
#   tests/elements/proof.sh <self-test render>   # dependencies installed, as CI leaves it
#
# INDEX_NAME and UV_INDEX_GODSWOOD_URL name the package index, as CI sets them.
#
# Both pages sit outside (protected)/: the proof has no forward-auth and no
# database to sign anyone in, and placing an element is the same on any page.
set -euo pipefail

factory=$(cd "$(dirname "$0")/../.." && pwd)
service=$(realpath "$1")
placer="${service}-placer"
# Two ports the host has free now: a run beside this one on a shared runner holds others.
read -r service_port placer_port < <(python3 -c '
import socket
held = [socket.socket() for _ in range(2)]
for s in held: s.bind(("127.0.0.1", 0))
print(*(s.getsockname()[1] for s in held))')
service_url=http://127.0.0.1:$service_port
placer_url=http://127.0.0.1:$placer_port

rm -rf "$placer"
python3 "$factory/tests/template/render.py" "$placer" factory_selftest=false project_name=factory-placer \
	backend_port=8397 frontend_port=5197 frontend_e2e_port=5227
# A repo of its own, as a real app is: inside an ignored directory Tailwind scans all of node_modules.
git init -q "$placer"

# The placer's one palette knob, its accent, moved off the factory default.
sed -i 's/oklch(\(0\.[0-9]*\) 0\.12 145)/oklch(\1 0.16 25)/' "$placer/frontend/src/app.css"

page=src/routes/proof/+page.svelte
mkdir -p "$(dirname "$service/frontend/$page")" "$(dirname "$placer/frontend/$page")"
echo '<selftest-card></selftest-card>' >"$service/frontend/$page"
echo '<selftest-card app="factory-placer" count={3}></selftest-card>' >"$placer/frontend/$page"

# No identity to vend under and no database to reach: neither page needs one, and the
# rate limiter keeps its counters in that database, so it is off.
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT
serve() { # <app dir> <package> <port> [VAR=value...]
	local dir=$1 package=$2 port=$3
	shift 3
	(cd "$dir/backend" && env "${package^^}_VEND=off" "${package^^}_RATE_LIMIT_ENABLED=false" DATABASE__POSTGRES_PORT=1 "$@" \
		uv run --no-sync uvicorn --factory "$package.main:create_app" --host 127.0.0.1 --port "$port") &
	pids+=($!)
	# A cold uv run, import and startup can pass 60 s on a loaded runner.
	timeout 180 sh -c "until curl -sf -o /dev/null http://127.0.0.1:$port/openapi.json; do sleep 1; done"
}

# The placer's backend installs while the service's front end builds; the kits as the self-test render
# took them, from this checkout, not the indexes.
(
	cd "$placer/backend"
	for kit in "$factory"/kits/python/*/; do uv add --frozen --editable "$kit"; done
	uv sync --no-default-groups
) &
install=$!
pids+=("$install")

# The build's own warnings fail the proof: a rule the kit emits that CSS cannot read.
(cd "$service/frontend" && pnpm build) 2>&1 | tee "$service/build.log"
if grep -q 'warning.* while optimizing generated CSS' "$service/build.log"; then
	echo 'FAIL the elements build warns while optimising its CSS' >&2
	exit 1
fi
serve "$service" factory_selftest "$service_port" CORS_ORIGINS=$placer_url

wait "$install"
cd "$placer/frontend"
# All three, as the service took them: the template may pin a kit version npm does not have
# until this change merges, and pnpm resolves every dependency whenever it adds one.
kit_spec() { node -p "require('$service/frontend/package.json').dependencies['@poodle64/$1']"; }
pnpm add "@poodle64/design-tokens@$(kit_spec design-tokens)" "@poodle64/ui@$(kit_spec ui)" "@poodle64/librarian@$(kit_spec librarian)"
pnpm exec svelte-kit sync
ELEMENT_ORIGINS=$service_url pnpm generate:elements
# The derived types bind: a word where the element declares a number is the check's one error.
mkdir -p src/routes/proof/wrong
echo '<selftest-card count="three"></selftest-card>' >src/routes/proof/wrong/+page.svelte
if refused=$(pnpm check 2>&1); then
	echo 'FAIL the placer type-checks count="three" against a Number attribute' >&2
	exit 1
fi
# svelte-check words its count differently for a person and for an agent.
if ! grep -qE 'found 1 error | 1 ERRORS ' <<<"$refused" || ! grep -q 'proof/wrong/+page.svelte' <<<"$refused"; then
	echo "$refused" >&2
	exit 1
fi
rm -r src/routes/proof/wrong
pnpm build
serve "$placer" factory_placer "$placer_port" ELEMENT_ORIGINS=$service_url

SERVICE_URL=$service_url PLACER_URL=$placer_url FRONTEND="$service/frontend" node "$factory/tests/elements/drive.mjs"

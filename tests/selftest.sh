#!/usr/bin/env bash
# The factory's self-test (factory-selftest.yaml), in lanes that run side by side.
#
#   tests/selftest.sh <lane>   one lane, on the renders `tests/selftest.sh render` leaves
#   tests/selftest.sh          every lane, a lane that needs another after it; renders first if none
#
# SCRATCH names the scratch app, default scratch/: the other renders sit beside it, under .gitignore's
# /scratch*, which also keeps them out of the snapshot copier takes of this checkout.
# INDEX_NAME and UV_INDEX_GODSWOOD_URL name the package index, as CI sets them.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
SCRATCH=$(realpath -m "${SCRATCH:-$root/scratch}")
export SCRATCH
lean_omits='omitted_slices=[agent, alerts, feedback, files]'

# The kits the app's pyproject names, from this checkout rather than the index: a lean render that
# declares no agent must not get agent-common back.
add_kits() {
	local kit
	for kit in "$root"/kits/python/*/; do
		if grep -q "\"$(basename "$kit")>=" pyproject.toml; then uv add --frozen --editable "$kit"; fi
	done
}

# The TypeScript kits as a publish would ship them, since the stamp may pin a version npm does not have
# until this merges. `pnpm add` does not always run the app's `prepare`, so svelte-kit sync is run by name.
add_packs() {
	local kit specs=()
	for kit; do specs+=("@poodle64/$kit@file:$(ls "$SCRATCH-packs/poodle64-$kit"-[0-9]*.tgz)"); done
	pnpm add "${specs[@]}"
	# What superforms-field.test.ts renders; a stamp carries none of them.
	pnpm add -D sveltekit-superforms formsnap zod
	pnpm exec svelte-kit sync
}

# The app's prettier hook must change nothing in a fresh stamp.
# Vitest sizes its pool from the host's cores, not the runner's CPU quota, and the lanes share one
# memory limit, so the pool is named.
front_end() {
	pnpm exec prettier --check .
	VITEST_MAX_WORKERS=4 pnpm test -- --run
	pnpm check
}

render() {
	local py=$root/tests/template/render.py full lean
	python3 "$py" "$SCRATCH" &
	full=$!
	python3 "$py" "$SCRATCH-lean" "$lean_omits" &
	lean=$!
	wait "$full"
	wait "$lean"
	# Pristine copies, each taken before anything installs: the parity check's, and the backend and
	# floors lanes' own trees, at the same depth so a kit's relative path holds.
	local copy
	for copy in parity backend floors; do cp -a "$SCRATCH" "$SCRATCH-$copy"; done
	# A repo of its own, as a real app is: inside an ignored directory Tailwind scans all of node_modules.
	for copy in "$SCRATCH"{,-lean,-parity}; do git init -q "$copy"; done
}

factory() {
	cd "$root"
	# Its own environment: the kits lane re-syncs the workspace's .venv under it.
	UV_PROJECT_ENVIRONMENT=$SCRATCH-venv nix shell nixpkgs#jq --command \
		uv run --frozen pytest -q tests/desktop tests/migrations tests/template
	node --test tests/arbitrary-values/ratchet.test.mjs tests/layout-gate/{routes,record,rule}.test.mjs \
		tests/layout-ownership/ownership.test.mjs
	# The app's own parity check passes on a pristine stamp. The manifest tool runs from a clean clone, as
	# in a real stamp: copier copies the factory it renders from, and this checkout holds nested repos.
	cd "$SCRATCH-parity"
	clone=$(mktemp -d)
	trap 'rm -rf "$clone"' EXIT
	git clone -q "$root" "$clone"
	uvx --from copier python "$clone/tools/template-parity-manifest.py" HEAD factory_selftest=true
	python3 .github/template-parity.py
}

# The root uv workspace's own committed lock, so frozen here, unlike a scratch app. One layer only for
# each gate: nothing in pre-commit runs them (kits/python/README.md).
kits() {
	export UV_FROZEN=1
	local kit
	for kit in "$root"/kits/python/*/; do
		cd "$kit"
		uv sync
		uv run ruff format --check src tests
		uv run ruff check src tests
		uv run mypy src tests
		uv run pytest -q
	done
}

# Never UV_FROZEN on a scratch app: template/ ships no uv.lock, so there is nothing to freeze against.
# Base and dev only, as every real app's change pipeline syncs.
install() {
	cd "$SCRATCH/backend"
	add_kits
	uv lock
	local copy
	for copy in backend floors; do cp pyproject.toml uv.lock "$SCRATCH-$copy/backend/"; done
	uv sync --no-default-groups --group dev
}

pack() {
	cd "$root/kits/typescript"
	pnpm install --frozen-lockfile
	pnpm --filter @poodle64/design-tokens --filter @poodle64/ui --filter @poodle64/librarian run build
	rm -rf "$SCRATCH-packs"
	local kit
	for kit in design-tokens ui librarian; do
		pnpm --filter "@poodle64/$kit" pack --pack-destination "$SCRATCH-packs"
	done
	cd "$SCRATCH/frontend"
	add_packs design-tokens ui librarian
}

# Its own tree: a front-end build beside the backend mounts a catch-all route and fails backend tests.
backend() {
	cd "$SCRATCH-backend/backend"
	uv sync --no-default-groups --group dev
	# The stamp is already as the app's ruff-format hook leaves it, or a re-stamp can never commit clean.
	uv run ruff format --check .
	uv run mypy src
	uv run pytest -q -n 4
}

# A floor is the oldest release the template's code runs on, and `uv sync` takes the newest, so a floor
# below what the template calls ships green. The household packages and SQLAlchemy install at their
# floors, everything else as locked; the types are checked there and every module imported.
floors() {
	cd "$SCRATCH-floors/backend"
	python3 "$root/tests/template/pin_to_floors.py" .
	uv sync --no-default-groups --group dev --resolution lowest-direct
	uv run --no-sync mypy src
	uv run --no-sync pytest -qq --collect-only
	# By file, not pkgutil: the app's subpackages are namespace packages, which walk_packages passes over.
	FACTORY_SELFTEST_VEND=off uv run --no-sync python -c '
import importlib, pathlib
for file in pathlib.Path("src").rglob("*.py"):
    importlib.import_module(".".join(file.relative_to("src").with_suffix("").parts).removesuffix(".__init__"))'
}

frontend() {
	cd "$SCRATCH/frontend"
	front_end
	# POSTGRES_* names an address nothing answers, so a backend that inherited it fails.
	# A port the kernel picks: the render's own 5228 is another job's on a shared host.
	FACTORY_SELFTEST_E2E_PORT=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])') \
		LAYOUT_GATE_JUDGE=off POSTGRES_HOST=192.0.2.1 POSTGRES_PORT=1 POSTGRES_USER=unreachable \
		POSTGRES_PASSWORD=unreachable pnpm layout-gate / /settings
	# What an app runs on its first commit, which `ruff format` and `prettier` alone never did
	# (app-factory#63 and #76). Only the hooks that need nothing but the app's own install; the household
	# hooks are left out. Drift banks its baseline on its first run, so that run comes before staging.
	cd "$SCRATCH"
	node frontend/scripts/check-ui-drift.mjs
	git add .
	local hook
	# pre-commit runs a copy of each hook per core of the host, not of the runner's quota: 28 eslints at
	# ~150 MB each overrun the runner's memory limit.
	export PRE_COMMIT_NO_CONCURRENCY=1
	for hook in ruff gateway-only-models stylelint stylelint-svelte eslint \
		design-arbitrary-values colour-surface layout-ownership design-craft design-drift; do
		uvx pre-commit run "$hook" --all-files
	done
	# One element, two placements, in a real browser.
	"$root/tests/elements/proof.sh" "$SCRATCH"
	# The rendered gunicorn.conf.py answers on the front door's network only (app-factory#109).
	"$root/tests/listener/proof.sh" "$SCRATCH/backend" 8398
}

# The shape with agent, alerts, feedback and files left out, so both sides of every branch in a template
# file are run. Its own shell.test.ts runs here with the chat client really absent.
lean() {
	cd "$SCRATCH-lean/backend"
	add_kits
	uv sync --no-default-groups --group dev
	uv run ruff format --check .
	uv run ruff check .
	uv run mypy src
	uv run pytest -q tests/test_schema_contract.py
	cd ../frontend
	add_packs design-tokens ui
	front_end
	pnpm exec eslint .
}

# Listed with each lane after the ones it follows. `after` only spaces lanes out, in the time the frontend
# lane takes anyway, to hold the peak memory down and keep the two Postgres-backed suites apart.
lanes=(factory install pack backend floors frontend kits lean)
declare -A needs=([backend]=install [floors]=install [frontend]='install pack' [lean]=pack)
declare -A after=([kits]=backend [lean]=factory)
declare -A state started running

report() { # <lane> <outcome>
	echo "::group::$1: $2"
	cat "$logs/$1" 2>/dev/null || true
	echo '::endgroup::'
}

# Start every lane whose needs have passed and `after` lanes have ended; one whose need failed is not run.
schedule() {
	local lane need ready
	for lane in "${lanes[@]}"; do
		[ -z "${state[$lane]:-}" ] || continue
		ready=1
		for need in ${needs[$lane]:-}; do
			case ${state[$need]:-} in
			passed) ;;
			failed | 'not run') state[$lane]='not run' ;;
			*) ready= ;;
			esac
		done
		for need in ${after[$lane]:-}; do
			case ${state[$need]:-} in '' | running) ready= ;; esac
		done
		if [ "${state[$lane]:-}" = 'not run' ]; then
			report "$lane" 'not run'
		elif [ -n "$ready" ]; then
			state[$lane]=running
			started[$lane]=$SECONDS
			# Its own session, so a cancel reaches everything it started.
			setsid "$root/tests/selftest.sh" "$lane" >"$logs/$lane" 2>&1 &
			running[$!]=$lane
		fi
	done
}

cancel() {
	local pid
	for pid in "${!running[@]}"; do
		report "${running[$pid]}" cancelled
		kill -TERM -- "-$pid" 2>/dev/null || true
	done
	# Playwright starts `vite dev` in a session of its own, which outlives that; its cwd is in a render.
	for pid in $(find /proc/[0-9]*/cwd -maxdepth 0 \( -lname "$SCRATCH/*" -o -lname "$SCRATCH-*" \) -printf '%h ' 2>/dev/null); do
		kill -TERM "${pid#/proc/}" 2>/dev/null || true
	done
	exit 130
}

every_lane() {
	[ -e "$SCRATCH/frontend/package.json" ] || "$root/tests/selftest.sh" render
	logs=$(mktemp -d)
	trap 'rm -rf "$logs"' EXIT
	trap cancel INT TERM
	schedule
	local pid lane outcome failed=()
	while [ ${#running[@]} -gt 0 ]; do
		outcome=passed
		wait -n -p pid "${!running[@]}" || outcome=failed
		lane=${running[$pid]}
		unset "running[$pid]"
		state[$lane]=$outcome
		report "$lane" "$outcome in $((SECONDS - started[$lane]))s"
		schedule
	done
	for lane in "${lanes[@]}"; do
		[ "${state[$lane]}" = passed ] || failed+=("$lane (${state[$lane]})")
	done
	if [ ${#failed[@]} -gt 0 ]; then
		echo "::error::self-test lanes: ${failed[*]}"
		exit 1
	fi
}

if [ $# -eq 0 ]; then every_lane; else "$1"; fi

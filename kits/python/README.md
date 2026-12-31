# kits/python

Shared Python app code, published to the household's private index and consumed as an ordinary dependency, never copied into an app. Same rule as [`kits/rust`](../rust/README.md): the stamped skeleton stays thin, and a kit holds what every app would otherwise carry a copy of.

## Packages

- [`agent-common`](agent-common) — the household's Claude Code agent: `cli` (the driver: argv, environment, a spawn in its own process group, the idle-timeout read loop, the stderr tail, the kill, stream-json stdin turns), `sandbox` (Landlock confinement of every session), `bridge` (a session's own stdio MCP servers, run outside it) and `remote` (an HTTP server whose header a helper mints, relayed so the helper runs as the app), `persona` (load a persona directory and seed its writable home), `transcript` (read and forget a session as turns), `agent` (the `Agent` interface a chat asks through, and `LocalAgent`, which keeps each document version its persona writes), `documents` (Word and PDF in a brand's templates, and a Word attachment's text; the `documents` extra), `collections` (`Collections`: the library's collections read as the person asking, through api-clients' `library` client — which they may read, the documents a question draws on with their passages, a cited document — and the `passages_block` appended to a question) and `sse` (the frame). Design: [`docs/design/agent-console.md`](../../docs/design/agent-console.md). The stamped `api/agent/` slice binds it to the app's settings, data directory and exceptions.
- [`app-slices`](app-slices) — the web app's shared slices, mounted rather than stamped. An app mounts the parts it wants: each with tables has its own `models` (with its workspace exemptions) and `migrations`, an Alembic branch of its own ([`docs/development/migrations.md`](../../docs/development/migrations.md)). `db` owns the one MetaData a kit's tables and the app's share (the stamped `db/base.py` adopts it), `rate_limit` is the one `RateLimiter` an app constructs and installs, `rollback` decides whether an image may start on a newer database, `wiring` is the pytest plugin under which an app runs a part's wiring tests as its own, and `openapi` prints the document of the app's own routes for its generated types; `chores` is scheduled work (one `Chores` object giving the router, the MCP tool and the lifespan; design: [`docs/design/chores.md`](../../docs/design/chores.md)); `settings` is the runtime settings slice (declare, read, and a router factory the stamped `api/main.py` mounts with the app's own session, caller and gates; its page is `@poodle64/ui/settings`; design: [`docs/design/settings.md`](../../docs/design/settings.md)); `dashboards` is the user-arranged dashboards slice (declare components and presets, a router factory, a service the stamped MCP tool wraps; its grid is `@poodle64/ui/dashboard`; design: [`docs/design/dashboards.md`](../../docs/design/dashboards.md)); `rekey` converts a schema's keys to UUID v7 for revision `2bce3d4f6105` ([`docs/development/uuid7-rekey.md`](../../docs/development/uuid7-rekey.md)).

## Depending on a kit

A stamped app already does, in `backend/pyproject.toml`:

```toml
"agent-common>=2026.9.57",
"app-slices>=2026.11.20",
# …
[tool.uv.sources]
agent-common = { index = "<private index name>" }
app-slices = { index = "<private index name>" }
```

Each release tag publishes every package here at that tag's version (`.github/workflows/publish-kit-python.yaml`), so the floor to pin is the release the change you need landed in.

A kit's tables live in the app's database. Each part ships its migrations (`app_slices/<part>/migrations/`), which the app's `alembic upgrade heads` runs for the parts its `alembic.ini` lists.

## Building and testing

The uv workspace is rooted at the repo root (`pyproject.toml`, `uv.lock`), because the shared publish workflow builds the workspace from the checkout's root. `pyproject.toml` and `uv.lock` carry a placeholder for the household index, so set `UV_INDEX_GODSWOOD_URL` to its simple URL and point the workspace at it (`tools/house-index.sh`, and `--restore` before committing a lock change). From a package directory:

```console
$ ../../../tools/house-index.sh
$ uv sync
$ uv run ruff format --check src tests && uv run ruff check src tests
$ uv run mypy src tests
$ uv run pytest
```

`app-slices`' suite starts its own throwaway Postgres (testcontainers), so Docker must be running. CI runs exactly that, and only there, in the `kits` lane of `tests/selftest.sh`; its other lanes render scratch apps that resolve the kit from the same checkout, so kit and stamp are tested together. Ruff takes the root `ruff.toml`, the width a stamped app ships.

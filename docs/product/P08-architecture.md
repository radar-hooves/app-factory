---
template-version: "2026-07-17"
---

# App Factory: Architecture

## System Overview

![What an app holds, and where each shared part comes from](../design/shared-parts.svg)

An app is its own code plus packages it mounts. The factory publishes the packages and a starter. The design, with the reasons and the evidence: [`docs/design/shared-parts.md`](../design/shared-parts.md).

## How a change reaches an app

| Step | A packaged part | A part still copied from `template/` |
| --- | --- | --- |
| 1. Edit | the package, its tests, `CHANGELOG.md` | `template/`, `CHANGELOG.md` |
| 2. Prove | the package's suite, then mounted in a rendered app (`factory-selftest.yaml`) | a rendered app |
| 3. Publish | Python: the factory's `v*` tag, on the private index. TypeScript: a new `version` in `package.json`, on npm | the `v*` tag |
| 4. Take | the app's manifest and lock move, in one pull request its own checks merge | `copier update` rewrites the files and `.template-parity.json` |
| 5. Hold | nothing to hold: the app has no copy | the app's parity check compares each file with its manifest |

`release.yaml` cuts `vYYYY.M.x` at most once a day, when main changed and its self-test is green. Copier resolves the latest tag, never `main`.

## Component Responsibilities

### `app-slices` (`kits/python/app-slices`)

- **Does**: owns the web backend's packaged parts. Each gives a router the app includes with its own session, caller and gates; a part with more to it (chores) is one object the app builds, which gives the router, the MCP tool and the lifespan.
- **Does**: owns each part's tables, on the MetaData it shares with the app (`app_slices.db`), with that part's own models, workspace exemptions, migrations directory and Alembic branch. An app lists the parts it mounts in `db/registry.py` and `alembic.ini` (`docs/development/migrations.md`).
- **Does**: ships each part's wiring tests, which an app imports into its own `tests/`.
- **Does NOT**: edit or import an app, or hold a gate of its own.

### `agent-common` (`kits/python/agent-common`)

- **Does**: drives an agent session: the CLI, its sandbox, personas, transcripts and the library's collections.

### `@poodle64/ui`, `@poodle64/librarian`, `@poodle64/design-tokens` (`kits/typescript`)

- **Does**: the components and frame, the conversation surface, and the tokens. Each part exports the group of pages it ships; the app lists the groups it takes, serves them from one catch-all route and builds its navigation from the same list.
- **Does NOT**: supply a route. SvelteKit reads routes from the app alone, so an app's own page at the same path wins.

### `kits/rust`

- **Does**: a desktop app's shell, telemetry and MCP server, as git dependencies pinned to a factory `v*` tag.

### Starters (`template/`, `skeletons/desktop/`, `skeletons/android/`)

- **Does**: render a new app from the `copier.yaml` answers.
- **Does, until each part has moved**: carry the web parts not yet packaged. `slices.yaml` maps each to its files, `omitted_slices` leaves some out of the render, `.template-parity.json` in each app records the hash of each copied file, and `.canonical-exceptions` and `variants.yaml` record the differences. All of it goes with the last part.

### Change pipeline (`change.yaml`, `change-pipeline.yaml`)

- **Does**: the one CI every household repo calls; the caller is carried byte for byte.

### CI (`.github/workflows/`)

- `factory-selftest` renders throwaway apps from the commit, resolves the packages from the same checkout, and runs the app's suite and each package's. `kit-rust`, `kit-typescript` and `security` gate their trees; the two `publish-kit-*` publish. A package release is never a package tag.

## Further reading

`docs/development/working-on-the-template.md` (read before editing `template/`), `docs/design/`, P09.

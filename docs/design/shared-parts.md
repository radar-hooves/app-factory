# Shared parts are packages

**The decision.** What the web apps share lives in five versioned packages the app mounts. A new app starts from a small starter it then owns. Nothing is copied into an app a second time, so nothing polices copies.

**What it costs.** Each remaining part is one package release and one change in every app. Until the last part has moved, an app carries both shapes and the parity gate stays.

![What an app holds, and where each shared part comes from](shared-parts.svg)

## Why the smaller cures were not enough

| Tried | What it changed | What it left |
| --- | --- | --- |
| 04/11/2026: name each slice, one update path | An app could leave a slice out | Every shared change still rewrote files in every app |
| 13/12/2026: thin the factory in place | About 200 lines and an unused choice | 71 ratified exceptions in five apps by 31/12 |
| 27/12/2026: stop adding, release weekly | Would cut 94 version bumps to 31 | The number of faults almost unchanged; a bump still touches about 50 files |

Each kept the copy. A copy needs a gate to notice edits, an exception list for the edits that are right, a map of what an app left out, and an update step that merges. Those are the parts that kept breaking.

## Where everything lives

**Five packages, none of them new, and none split.** Fewer would make an app without an agent install the agent's, or a desktop app take pages it has no server for.

| Package | Grows to hold |
| --- | --- |
| `app-slices` (Python) | Every backend part: server core, identity and tenancy, the machine surface, chores, alerts, feedback, settings, dashboards; `files` and `agent` as extras, so an app without them installs neither's dependencies |
| `agent-common` (Python) | Unchanged: the agent's own driver, which `app-slices[agent]` depends on |
| `@poodle64/ui` | Every page but chat, the frame, the API client, and the lint, Vite and Playwright configuration as subpaths |
| `@poodle64/librarian` | The chat pages |
| `@poodle64/design-tokens` | Unchanged |

Every file the template copied on 31/12/2026, 399 files and 55,428 lines, falls in one row. Patterns are under `template/`; the first that matches decides.

| Part | Files | Source | Tests | What it covers |
| --- | ---: | ---: | ---: | --- |
| **To a package** | | | | |
| Chores (moved) | 14 | 1,336 | 1,634 | `api/chores/`, `mcp/dispatchers/chores`, the chores page and their tests |
| Server core | 48 | 3,335 | 4,168 | The rest of `backend/src/`, `gunicorn.conf.py`, `entrypoint.sh`, `alembic/env.py`, and every backend test not named below |
| Test harness | 37 | 0 | 3,959 | `backend/tests/conftest.py` and `support/`, `frontend/src/test/`, `frontend/tests/` |
| Identity and tenancy | 43 | 3,769 | 2,493 | `api/{users,workspaces,admin}/`, `db/{base,scoping,registry}`, `deps`, `entitlements`, `security_events`, the auth store, `view-as/`, `workspaces/`, the members page |
| Machine surface | 15 | 1,652 | 1,615 | `mcp/`, `exchange`, and their settings |
| Alerts and feedback | 14 | 985 | 676 | `api/{alerts,feedback}/`, their tools and the bell |
| Files | 4 | 145 | 127 | `files/` and its settings |
| Agent and chat | 53 | 6,325 | 6,816 | `api/agent/`, its settings, `lib/agent/`, the chat pages |
| Frame and client | 45 | 1,326 | 1,841 | The rest of `frontend/src/lib/` and the settings routes |
| Tool configuration | 25 | 3,005 | 377 | `frontend/scripts/`, the eslint, stylelint, Vite, Vitest and Playwright configuration, `.pre-commit-config.yaml`, `.github/image-smoke.sh` |
| **Given once, then the app's** | | | | |
| Starter | 55 | 7,171 | 57 | `main.py`, `config/__init__.py`, `app.css`, `app.html`, the root layouts, `shell.ts`, manifests, `Dockerfile`, `compose.yaml`, `actors.yaml`, dotfiles, workflow callers. 4,241 of these lines are the generated `schema.d.ts` |
| Migration history | 25 | 1,412 | 0 | `alembic/versions/`: an existing app keeps its own; a new app gets one file |
| **Deleted** | | | | |
| Policing copies | 4 | 386 | 67 | `.github/template-parity.py`, the copier answers file, two tests of the copying itself |
| Composition with nothing left to compose | 8 | 322 | 0 | `app_hooks.py`, `api/main.py`, `server.py`, empty package files, `compose.app.yaml`, the changelog stub |
| Example | 9 | 221 | 208 | `api/example/` and its tests |

**The acceptance figure of under 10 files does not hold; about 20 does.** SvelteKit and Python fix the paths of these, and each is a few lines the app may edit: in the backend `__init__.py`, `main.py`, `config.py`, `tests/conftest.py`; in the frontend `app.css`, `app.html`, `app.d.ts`, `hooks.client.ts`, `params.ts`, `shell.ts`, the root layout and its `load`, the signed-in layout and error page, the settings layout, a catch-all page and `load` each for settings and chat, the not-found route, and the generated `schema.d.ts`. No release rewrites any of them.

## How each hard part works

### Routers, tools and scheduled work

The app builds one object for a part and mounts what it wants, as [fastapi-users](https://fastapi-users.github.io/fastapi-users/latest/configuration/routers/auth/) does:

```python
chores = Chores(declared=..., engine=get_engine, sessions=get_session_factory, zone=..., scheduled=..., alerts=...)

api_router.include_router(chores.router(session=, actor=, read=, write=), prefix="/chores")
chores.register_tool(mcp, meta=requires("admin", write=True), actor=resolve_actor)
async with chores.lifespan(app): ...
```

- **Leave out** a router, a tool or a chore by leaving out its line.
- **Replace** a whole router or tool by mounting the app's own in its place. Replacing one route also works, because FastAPI serves the first match, but the OpenAPI document then describes the package's; replace the router where the document matters.
- The tool registers on the app's own server. A mounted FastMCP server would work, but `on_duplicate="error"` does not catch a clash with one.

### Pages

SvelteKit has no supported way for a package to supply routes ([sveltejs/kit#6031](https://github.com/sveltejs/kit/issues/6031) is open). The app owns one catch-all, `settings/[...page]`, that serves whatever the package's registry lists, and the navigation reads the same registry. Payload, Sanity Studio and Clerk give Next apps the same single file.

- SvelteKit sorts a catch-all last, so a route the app writes itself wins. That is how it replaces a page; it leaves one out by dropping its key.
- The registry imports its pages statically. Loading each on demand cost a second round trip (849 ms against 336, with 200 ms added per file); static costs the other settings pages about 16 KB.
- A page brings its own types. `schema.d.ts` describes only the routes the app wrote, or a new field in a package would force an edit in every app.

### Tables

`app_slices/migrations/` is the package's Alembic branch, listed beside the app's directory in `alembic.ini`, as Django apps and Neutron's sub-projects ship theirs.

- **The package cannot take over the old migrations.** Of the nine apps read here, all but one carry them with parents of their own, or lack some. They stay in each app as its history and are never touched again.
- **The branch starts from the last one.** Its first revision has no parent and `depends_on = "3f9a1c7d52e8"`, which Alembic resolves by id whatever that revision's parent is. An app must hold that revision first; one app read here does not yet.
- **`path_separator` must be `newline`.** With `os`, which on Linux is `:`, `app_slices:migrations` splits into two paths that do not exist, and Alembic skips the package's migrations without an error.
- **A new app** starts from one file that carries that same id and creates the tables as they stood then.
- **OPEN, before the first package revision ships: one branch, or one per part.** Built as one, it assumes every app has every part's tables. Two apps read here do not: one never took the agent's, and one has chores' alone. A revision that alters a table an app lacks would stop that app starting. Recommended: a directory, a branch, a model list and a page group for each part, so an app lists what it mounts. No revision has shipped, so changing it costs a move of one empty directory now.
- One table of versions, not one per package as Airflow's providers keep: a foreign key across the two then has an order.

### Sign-in, users and tenancy

Tried on a rendered app: users, workspaces, the scoping hooks and entitlements moved into the package, about 2,700 lines, with only imports changed in the app. The nine backend test files for this area gave 124 passes before and after. `exchange` was stubbed, not moved, and the frontend half was not tried.

- **The app's own tables** hold foreign keys to `users` and take the workspace mixin. Reads are filtered, and an unbound session still raises.
- **Settings.** The package reads the app's through one call at the foot of its `config.py`, `configure(name=..., get_settings=...)`. That is one piece of process-wide state, as Django has, and the only one.
- **Another way to sign in** replaces `get_identity`, which every gate stands on. Replacing `get_current_user` alone leaves two answers to who is asking.
- **More about a person** is the app's own table keyed on `users.id`.

### Whole-number record keys

They still matter. Against integer `users.id` and `workspaces.id`, reads work and every insert fails. A SQLAlchemy model cannot be generic over its key; an alias would carry it at runtime, but the type checker refuses one chosen at runtime, and 31 signatures name an id. So the packages take UUID keys only.

What changes is the timing. An app with whole-number keys can take chores, which names no person or workspace, and must convert its keys (`docs/development/uuid7-rekey.md`) before the backend parts that do. Its other differences are under [Order](#order).

### Tests

- **The package proves the part**, on its own Postgres, and again mounted in a rendered app (`factory-selftest.yaml`).
- **The app proves its wiring**: the app starts, every route is gated, migrations reach the heads, the generated types match, the schedule is alive.
- Those wiring tests are the package's too, run from it with `pytest --pyargs`, and its fixtures are a pytest plugin. In the trial the 892-line `conftest.py` became 7 lines, and the route walk ran from the installed package across four workers. Pytest shows a plugin's fixtures to such tests, but not `tests/conftest.py`'s.

### A bad release

| Step | What stops it | State |
| --- | --- | --- |
| Before publishing | The package's suite, and the self-test that mounts it in a rendered app | In use |
| Reaching an app | One pull request per app that merges only on that app's own checks | In use |
| Reaching every app at once | Nothing: household packages have no waiting period, and the private index gives no upload dates for one to use | **OPEN**, below |
| Going back | Revert the pull request, and refuse the version (`allowedVersions`) or Renovate offers it again. The older release starts on the newer tables without migrating, so a release must leave the last one working on them | Proven below, with a limit |

**OPEN: one app first.** Publish to a staging index, let one app take it, and promote it with `devpi push` once that app is live and healthy; for npm, publish under `next` and move `latest`. Both are the registries' own features; npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) covers moving a tag once each package's publisher is allowed to, so no token is needed. It costs one promotion job and up to a day's wait. The household preset also holds `@poodle64/ui` for a manual merge, which has to go, or every shared page waits on a person.

The page and its API are separate releases. A page must accept a field that is not there yet, and an API must not drop one in the release that stops showing it.

## The proof

Chores went first: it changed most. On 31/12/2026 one household app took it from an unpublished wheel and tarball, on a throwaway Postgres that began with the old app's tables and rows.

| Shown | Result |
| --- | --- |
| Nothing changed for a person, an agent or the schedule | REST, tool and OpenAPI answers identical before and after on the same dump, refusals included. All 43 old runs unchanged. Across three workers each 60 s chore kept 11 intervals of 60.0 to 60.1 s, none run twice |
| The page is no slower | Cold 352 ms before, 326 after; by a click 105 and 106. Medians of 25 each, alternating; the cold spread (280 to 380 ms) is wider than the difference |
| A change arrives by version alone | A new column with its migration, a new API field, the page showing it, and a new page: four files changed, two manifests and two locks, 14 lines. The migration ran at the start; 84 old runs unchanged |
| A broken release is stopped | One that fails when mounted failed all five of the app's own test files tried, in 2 to 3 s each. The type check passed it |
| Going back | One reverted commit. The old release started on the newer tables without migrating, served the page and ran chores. Forward again lost nothing stored |

| Lines | In | Out |
| --- | ---: | ---: |
| Here: template | 250 | 4,627 |
| Here: packages, with their tests | 3,934 | 35 |
| The app: source, configuration and tests | 154 | 1,736 |
| The app: generated types and locks | 35 | 1,187 |

The move itself touched 35 files in the app, once.

**What it did not show.** The servers ran from checkouts through the image's entrypoint script, not from a built image.

**What it found.**

- **Going back is a stopgap.** While the older package runs, Alembic does not know the database's revision, so the start skips every migration, the app's own included. Fix forward, and ship no app migration meanwhile.
- **Leaving a chore or a package page out still edits a file the factory owns** (`chores.py`, `sections.ts`), so the parity gate refuses it today. The first becomes a few lines of the app's `main.py` with the starter (row 7), the second part of its `shell.ts`.
- **An app is not stamped with the test that a run by hand needs `admin:write`.** While the factory owns the composition its self-test covers that. The package's wiring tests must reach the app before the app owns `main.py`.

## Order

Each row is one package release, then every app, one landing at a time. A part's copy is deleted in the change that takes it. The rows follow the imports between the files, read on 31/12/2026, so two of them join parts of the table above that import each other.

| # | Release | Lines to move | Waits for | Beside it |
| --- | --- | ---: | --- | --- |
| 1 | Server core, with `db/base` and `db/scoping`, which its sessions and rate limits stand on; without the health route and `alembic/env.py`, which need identity | 7,440 | nothing | 2, 3 |
| 2 | The frame, the API client and the frontend half of sign-in (each imports the other), with the frontend test harness | 6,772 | nothing | 1, 3 |
| 3 | Tool configuration | 3,382 | nothing | 1, 2 |
| 4 | The backend half of identity and tenancy, and the machine surface: `deps` and `security_events` need `exchange`, and the MCP gate needs both back. With the backend test harness, the health route and `alembic/env.py` | 9,946 | 1 | 2, 3 |
| 5 | Alerts, feedback and files | 1,933 | 2, 4 | – |
| 6 | Agent and chat, which raises alerts | 13,141 | 5 | – |
| 7 | The starter, then delete the policing | 8,432 kept or cut | 6 | 8 |
| 8 | Desktop and Android starters | 3,803 | 3 | 7 |

Server core goes first though identity changes more, because every later part imports its settings, sessions and errors.

**When the policing goes.**

- **The slice map and `omitted_slices`**: after 6. Leaving a part out is then a line in `main.py`.
- **The parity gate, convergence and the update step**: when no app's `.template-parity.json` lists a file, which is the end of 7. Not before: until then they are what carries each deletion to the apps.
- **Exceptions (`variants.yaml`)**: a file's entry goes with the release that owns the file, once that app can take it (below). The entries for an extra directory at an app's root belong to no package; they go with the check that reads them.

**The app with whole-number keys** has entries of a second kind, which converting its keys does not clear. Each must be met before the row it blocks; read from `variants.yaml`, not from the app.

| Row | It must first |
| --- | --- |
| 1 | Take the separate database roles; drop or have accepted the extra arguments it passes `vend.py`; set an audience wherever it sets a userinfo address; convert its keys, since the workspace mixin in `db/base` types them |
| 2 | Settle its own frame: logo files, no operator bell, its account menu and sign-out |
| 3 | Move hundreds of imports off its own path aliases |
| 4 to 6 | Convert its keys, and take invitations and addressed alerts |

**Desktop** needs its lint and build configuration from 3, and its release and signing scripts moved from the skeleton into a shared action or the Rust kit. Its Rust code is already packages. **Android** needs nothing moved: one of its 15 files is still converged, and that becomes the app's.

## Not settled

- Whether shared Dockerfile steps belong in a base image. The file is given once here; it had 8 changes in December, which would each be a hand edit in an app.
- The pytest plugin was loaded with `-p`; its entry point was not tried.
- Alembic's package-relative path works, but its own source notes that nothing upstream tests it. Ours does (`kits/python/app-slices/tests/test_migrations.py`).
- The frontend half of sign-in, workspace switching and the client's headers have not been tried from a package.
- `exchange` and the MCP gate have not been moved together; the import cycle between them says they must be.
- The index's promotion was read about, not tried.

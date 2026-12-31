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
| `app-slices` (Python) | Every backend part: server core, identity and tenancy, the machine surface, chores, rate limiting, alerts, feedback, settings, dashboards; `files` and `agent` as extras, so an app without them installs neither's dependencies |
| `agent-common` (Python) | Unchanged: the agent's own driver, which `app-slices[agent]` depends on |
| `@poodle64/ui` | Every page but chat, the frame, the API client, and the lint, Vite and Playwright configuration as subpaths |
| `@poodle64/librarian` | The chat pages |
| `@poodle64/design-tokens` | Unchanged |

Every file the template copied on 31/12/2026, 399 files and 55,428 lines, falls in one row. Patterns are under `template/`; the first that matches decides.

| Part | Files | Source | Tests | What it covers |
| --- | ---: | ---: | ---: | --- |
| **To a package** | | | | |
| Chores (moved) | 14 | 1,336 | 1,634 | `api/chores/`, `mcp/dispatchers/chores`, the chores page and their tests |
| Rate limiting (moved) | 3 | 283 | 380 | `rate_limit`, `rate_limit_storage` and their test |
| Server core | 45 | 3,052 | 3,788 | The rest of `backend/src/`, `gunicorn.conf.py`, `entrypoint.sh`, `alembic/env.py`, and every backend test not named below |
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

### What a part is given

A part takes what it needs through its constructor, and nothing process-wide configures it. An app builds each object where it composes itself, so two apps in one process, or `create_app(settings=...)` in a test, each get their own.

A part that must exist at import, because routes are decorated with it, is built without settings and given them when the app is. Rate limiting was that case: it read its settings at import, out of reach of `create_app(settings=...)`.

```python
limiter = RateLimiter(engine=get_engine, key=..., unavailable=...)    # at import: routes use limiter.limit("5/minute")
check = limiter.install(app, default=..., enabled=...)                # in create_app, from the settings it was given
```

`Chores` is still built at import, from callables that read the app's `get_settings()`; `create_app` builds it once `main.py` is the app's own, in rollout (d). Secrets are the next one. `vend.py` reads the broker's address and the app's prefix at import; in rollout (b) they become the arguments of one `Broker(...)` that the app's settings base class holds.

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

SvelteKit has no supported way for a package to supply routes ([sveltejs/kit#6031](https://github.com/sveltejs/kit/issues/6031) is open). The app owns one catch-all, `settings/[...page]`, that serves the page groups the app lists, one group for each part it mounts, and the navigation reads the same list. Payload, Sanity Studio and Clerk give Next apps the same single file.

- SvelteKit sorts a catch-all last, so a route the app writes itself wins. That is how it replaces a page; it leaves one out by dropping its key.
- The page is keyed on its path. Two paths served by one component would otherwise share an instance, and the second would never load.
- The app hands every page its API root, so a base URL or another prefix is stated once.
- A group imports its pages statically. Loading each on demand cost a second round trip (849 ms against 336, with 200 ms added per file); static costs the other settings pages about 16 KB.
- A page brings its own types. `schema.d.ts` describes only the routes the app wrote, or a new field in a package would force an edit in every app.

### Tables

**An app lists what it mounts.** Each part has its own models, workspace exemptions, migrations directory and Alembic branch, named after it. An app imports a part's models in `db/registry.py` and adds its directory to `alembic.ini`, as a Django project lists its apps. A part it does not list adds no table, no migration and no page. Of the nine apps read here, two lack a part's tables, and one branch for the whole package would have stopped them starting.

- **The package cannot take over the old migrations.** Of those nine, all but one carry them with parents of their own, or lack some. They stay in each app as its history and are never touched again.
- **Every branch starts from the last one.** Its first revision has no parent and `depends_on = "3f9a1c7d52e8"`, which Alembic resolves by id whatever that revision's parent is. An app must hold that revision first; one app read here does not yet.
- **`path_separator` must be `newline`.** With `os`, which on Linux is `:`, a package's path splits into two that do not exist, and Alembic skips its migrations without an error.
- **A new app** starts from one file that carries that same id and creates the tables as they stood then.
- **One table of versions**, not one per part as Airflow's providers keep: a foreign key from the app to a part, or back, then has an order. Going back pays for it (below).

### Sign-in, users and tenancy

Tried on a rendered app: users, workspaces, the scoping hooks and entitlements moved into the package, about 2,700 lines, with only imports changed in the app. The nine backend test files for this area gave 124 passes before and after. `exchange` was stubbed, not moved, and the frontend half was not tried.

- **The app's own tables** hold foreign keys to `users` and take the workspace mixin. Reads are filtered, and an unbound session still raises.
- **Settings** arrive through constructors. The trial used one process-wide call instead; it was refused, because two modules read settings before it could run.
- **Another way to sign in** replaces `get_identity`, which every gate stands on. Replacing `get_current_user` alone leaves two answers to who is asking.
- **More about a person** is the app's own table keyed on `users.id`.

### Whole-number record keys

They still matter. Against integer `users.id` and `workspaces.id`, reads work and every insert fails. A SQLAlchemy model cannot be generic over its key; an alias would carry it at runtime, but the type checker refuses one chosen at runtime, and 31 signatures name an id. So the packages take UUID keys only.

What changes is the timing. An app with whole-number keys can take chores, which names no person or workspace, and must convert its keys (`docs/development/uuid7-rekey.md`) before the backend parts that do. Its other differences are under [Order](#order).

### Tests

- **The package proves the part**, on its own Postgres, and again mounted in a rendered app (`factory-selftest.yaml`).
- **The app proves its wiring**: the app starts, every route is gated, migrations reach the heads, the generated types match, the schedule is alive.
- **Those wiring tests are written once, in the package, and run as the app's own.** The app's `tests/` holds one line for each part, importing its wiring tests, and its `conftest.py` names the package's fixtures in `pytest_plugins`. Run from the installed package with `--pyargs`, or found through an entry point, they would not see what the app's `conftest.py` overrides.

### A bad release

| Step | What stops it | State |
| --- | --- | --- |
| Before publishing | The package's suite, and the self-test that mounts it in a rendered app | In use |
| Reaching an app | One pull request per app that merges only on that app's own checks | In use |
| Reaching every app at once | One app takes a release the day it is published; the others take it at the next 01:00 look | To set in the household's Renovate preset |
| Going back | Revert the pull request, and refuse the version (`allowedVersions`) or Renovate offers it again. The older release starts on the newer tables without migrating, so a release must leave the last one working on them | Proven below, with a limit |

**One app first.** The private index gives no upload dates, so Renovate cannot hold a release by its age. It can by its schedule: one app updates at any time, and publishing starts Renovate; the rest update only at the 01:00 look. December's releases were mostly cut between 05:50 and 10:20, which leaves that app 14 to 19 hours; one cut by hand late in the evening leaves an hour or two, so a hand release waits for morning. If that app is not healthy, one `allowedVersions` line in the preset stops the rest. The preset's manual hold on `@poodle64/ui` goes, or every shared page waits on a person.

**A package rolled back past its own migration stops the app's new migrations too.** One table of versions holds every branch, and Alembic will not run any of them while it holds a revision the image does not know. The start then compares the database with the models: it refuses, naming what is missing, if a table or column they need is not there, and otherwise starts and logs that no migration ran. It cannot see a missing index or a data migration. So a rollback is a stopgap: fix forward, and ship no app migration meanwhile.

The page and its API are separate releases. A page must accept a field that is not there yet, and an API must not drop one in the release that stops showing it.

## The proof

Chores went first: it changed most. On 31/12/2026 one household app took it, and then rate limiting, from an installed wheel and tarball that were never published, on a throwaway Postgres that began with the old app's tables and rows.

| Shown | Result |
| --- | --- |
| Nothing changed for a person, an agent or the schedule | REST, tool and OpenAPI answers identical before and after, refusals included. All 43 old runs unchanged. Across five workers each 60 s chore ran 60.0 to 60.1 s apart, none twice |
| The page is no slower | Cold 302 ms before, 282 after; by a click 122 and 117. Medians of 25 each, alternating; the ranges overlap, so no gain is claimed |
| A change arrives by version alone | A new column with its migration, a new API field, the page showing it, and new pages: four files changed, two manifests and two locks, 14 lines. Only the chores branch moved |
| A floor below what the app imports | The published release without these parts satisfied the old floor and failed at import. The lock now refuses it, and the self-test installs each package from the release its floor names |
| One component, two pages | Moving between them by a click mounts the page again. With the API on another origin the page's requests go there |
| The limiter is built, not configured | Two servers sharing a database allowed exactly 5 of a limit of 5. In one process an app built with the limit on refused while one built with it off did not |
| An app runs the package's wiring tests | Six, from one import line. Each of three miswirings failed one test, by name; an override in the app's own fixtures reached them |
| A broken release is stopped | One that fails when mounted failed all five of the app's own test files tried, in 2 to 3 s each. The type check passed it |
| Going back | One reverted commit. The older release started on the newer tables, saying at ERROR that no migration ran. With an app migration waiting it refused to start, naming the column. Forward again ran it, and all 48 rows were intact |

| Lines | In | Out |
| --- | ---: | ---: |
| Here: template | 415 | 5,142 |
| Here: packages, with their tests | 5,046 | 41 |
| Here: the factory's own tests and CI | 103 | 31 |
| The app: source, configuration and tests | 285 | 2,009 |
| The app: generated types and locks | 47 | 1,199 |

**What it did not show.** The servers ran from checkouts through the image's entrypoint script, not from a built image.

**What it found.** Leaving a chore or a package page out still edits a file the factory owns (`chores.py`, `sections.ts`), so the parity gate refuses it today. Both become the app's in rollout (d).

## Order

Four rollouts, each one landing for every app. A part's copy is deleted in the change that takes it.

| Rollout | Lines to move | Waits for |
| --- | ---: | --- |
| (a) The frame, the API client, the frontend half of sign-in, the frontend test harness and tool configuration | 10,154 | nothing |
| (b) Server core, identity and tenancy, the machine surface and the backend test harness, with the entrypoint and the gunicorn settings | 16,723 | nothing; beside (a) |
| (c) Alerts, feedback, files, agent and chat | 15,074 | (a), (b) |
| (d) The starter, the desktop and Android starters, then deleting the policing | 12,235 kept or cut | (c) |

The imports between the files, read on 31/12/2026, allow each merge and force two: `deps` and `security_events` need `exchange` while the MCP gate needs both back, and the frame and the auth store need each other. They show one seam between (a) and (b): Playwright starts the backend through `tests/support/e2e_server.py`, which (b) moves. (a) keeps that command in the app's own `app-web-server.ts`, and (b) changes it there.

**What the apps edit once.** Files an app owns that import what leaves, counted in 8 apps at their main branch on 31/12/2026.

| Rollout | Files | Import lines | Of which a rename script cannot do |
| --- | ---: | ---: | ---: |
| (a) | 579 (6 to 310 an app) | 718 | 31 |
| (b) | 1,525 (11 to 798 an app) | 2,712 | 186 |

- So (a) and (b) each ship with their rename script, run once and thrown away. What is left by hand is mostly tests that patch or mock a module by its path, reads of a module's attributes, and private names.
- Files still copied until (c) import what (b) takes, 18 to 33 an app. They change in the same landing, from the template.
- A test that forbids an import by its old name passes once the name is gone, checking nothing. Look for those first.
- The `app_hooks` seams become constructor arguments in (b): four that every app defines, and up to four more in any one.

**When the policing goes.**

- **The slice map and `omitted_slices`**: after (c). Leaving a part out is then a line in `main.py`.
- **The parity gate, convergence and the update step**: when no app's `.template-parity.json` lists a file, in (d). Not before: until then they carry each deletion to the apps.
- **Exceptions (`variants.yaml`)**: a file's entry goes with the rollout that owns the file, once that app can take it. The entries for an extra directory at an app's root belong to no package; they go with the check that reads them.

**The app with whole-number keys** has entries of a second kind, which converting its keys does not clear. Read from `variants.yaml`, not from the app.

| Rollout | It must first |
| --- | --- |
| (a) | Move hundreds of imports off its own path aliases; settle its own frame: logo files, no operator bell, its account menu and sign-out |
| (b) | Convert its keys and take invitations; take the separate database roles; drop, or have accepted, the extra arguments it passes `vend.py`; set an audience wherever it sets a userinfo address |
| (c) | Take addressed alerts |

**Dockerfile.** No base image. The entrypoint and the gunicorn settings, which change with the server, come from `app-slices` in (b); the rest of the file is the app's.

**Desktop** needs its lint and build configuration from (a), and its release and signing scripts moved from the skeleton into a shared action or the Rust kit. Its Rust code is already packages. **Android** needs nothing moved: one of its 15 files is still converged, and that becomes the app's.

## Not settled

- Alembic's package-relative path works, but its own source notes that nothing upstream tests it. Ours does (`kits/python/app-slices/tests/test_migrations.py`).
- An app whose API is not under `/api` moves the package's pages with one line, but the frame's own typed calls still name `/api` until (a).
- The frontend half of sign-in, workspace switching and the client's headers have not been tried from a package.
- `exchange` and the MCP gate have not been moved together.

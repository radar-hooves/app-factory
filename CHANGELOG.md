# Changelog

All notable changes to this template are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow calendar versioning (`YYYY.M.x`) per `rules-library/core/git-workflow.md`.

The git tag is this repo's single source of truth for its version: `copier` resolves a template by its latest tag, so there is no `VERSION` file to drift against it. A change is not shipped until the tag is pushed.

## [Unreleased]

Need: an app takes a change to a shared part by moving its manifest and lock, never by carrying a copy (consumer: a household app). `app-slices` now owns chores (router, MCP tool, runner) and the rate limiter. Each part with tables (chores, dashboards, rate_limit, settings) has its own models, workspace exemptions and Alembic branch, so an app lists what it mounts. The limiter holds each app to the settings `create_app` was given. An app runs the package's chores wiring tests as its own. A start on a newer database (a rollback) is refused when the database lacks a table or column the image needs, and otherwise says at ERROR that no migration ran. Routes, operationIds, schema, table and chore names, and the 429 are unchanged; no table changes. The limiter's log records come from the `app_slices.rate_limit` logger. An app's `schema.d.ts` now describes only the routes the app wrote (`python -m app_slices.openapi`). Consumer must change:

- Take the Copier update and regenerate `.template-parity.json`. It raises the `app-slices` floor, removes `api/chores/`, `mcp/dispatchers/chores.py` and `rate_limit_storage.py`, and adds `tests/test_chores_wiring.py`; an app's own file of that name moves aside first.
- Set `generate:api` in `frontend/package.json` to the template's line, then run it.
- Import `Chore`, `At`, `current_stopping`, `ConflictError` and `NotFoundError` from `app_slices.chores`, in `app_hooks.py` and wherever else the app imported `api.chores`; run and supervise through `<package>.chores.chores`, and take the models from `app_slices.chores.models`.
- Take `RateLimitCounter` from `app_slices.rate_limit.models`. `rate_limit_handler` is `limiter.handler`; `enforce_default_rate_limit` is what `limiter.install(app, default=, enabled=)` returns; `build_limiter` is gone. A FastAPI app of the app's own that serves a `@limiter.limit` route, mounted or in a test, calls `limiter.install` on itself. A test that set `limiter.enabled` sets `app.state.rate_limit.enabled`.
- Where the update conflicts with an app's own lines: `db/registry.py` spreads each mounted part's `WORKSPACE_EXEMPT` (`app_slices.<part>.models`) and drops its own imports and entries for `Dashboard`, `ChoreState`, `ChoreRun`, `SettingOverride`, `SettingChange` and `RateLimitCounter`; `alembic.ini` lists `app_slices:<part>/migrations` for each under `version_locations`, with `path_separator = newline`; `main.py`, `chores.py`, `api/main.py` and `mcp/server.py` as the template has them; `entrypoint.sh` runs `app_slices.rollback`.
- An app with its own `tests/conftest.py` adds `pytest_plugins = ["app_slices.wiring"]` and the template's `chores_wiring` fixture.
- The app's migration history holds revision `3f9a1c7d52e8` (a squash keeps that id).
- Code that types a `/api/chores`, `/api/settings`, `/api/palette` or `/api/dashboards` call from `schema.d.ts` declares its own type.
- `cronsim` and `slowapi` leave `backend/pyproject.toml` unless the app imports them.

Need: the cards on a dashboard stand clearly apart (consumer: a household app). `@poodle64/ui` 2026.12.39 leaves 16 px between them, with 28 px rows. Saved layouts keep their arrangement. Consumer must change: take `@poodle64/ui` 2026.12.39.

Fix: a person refused a module reads a sentence saying they have no access to it, and to sign out and in again if it was given since they signed in, in place of the bare module and grade (consumer: a household app). Every other error reads as before. Consumer must change: nothing.

Need: an app that leaves out a slice, or whose own migrations supersede the factory's, takes an update whose migration chain is whole without deleting files by hand (consumer: a household app). An update re-created every migration the app had deleted. It now re-creates none the factory already shipped at the version the app is updating from; a migration newer than that version still arrives, and an app that removed its parent re-parents it. Consumer must change: nothing. An app that deleted a slice's migrations and takes the slice back restores them itself.

Fix: pull requests run the repo suite for changed shared libraries and their dependents, including when a workspace relock selects the library (consumer: uv workspaces with root contract tests). Consumer must change: nothing.

Fix: telemetry keeps ring on rustls 0.23.49 without pulling in AWS-LC's native build (consumer: desktop apps using the Rust kit). No app changes needed.

Fix: Renovate updates the Tauri framework crates as one group and resolves their shared Cargo lock together (consumer: factory dependency updates).

Fix: the UI browser gate measures the settings footer's right alignment instead of comparing Chromium's spelling for it, and finds the Language select by its accessible label instead of its former role (consumer: factory dependency updates). The CSS gate accepts both nested and flattened Tailwind selectors. The dialogue check waits for both the close callback and removal from the DOM, and the Find test confirms deletion only after the dialogue receives focus. Renovate no longer holds back Tailwind or bits-ui for these test failures. No app changes needed.

Need: a run that ships many members holds its runners for less time (consumer: a household uv monorepo). A group leg no longer waits out each MCP server's release before it starts the next member. It builds the wheels in turn, then runs the release and upload behind the members that follow, two at a time (`CHANGE_RELEASES` in the runner's environment). Each member keeps its test, its waits, its failure by name and its rollback, and each release's log prints as its own `release <member>` group when it ends. On stub releases of measured lengths, a relock shipping 81 members takes half the runner minutes.

A cancelled job can leave up to two releases per leg finishing on the host, where it left one. A host releases as many as twice its group legs at once.

Consumer must change: nothing.

Need: a roll names a member the way its directory does (consumer: a household uv monorepo). `roll` takes a member's directory name as well as its own (`mail` for `mail-mcp`). A name two directories share is refused and lists both. Consumer must change: nothing.

Fix: a Gradle test task that declares its inputs by glob was never selected by a change to them, so it stayed red while main was green (consumer: a household app). The change pipeline now reads a glob a build script names, when the directory before its first wildcard exists outside the module. A match tests that module only: not its users, and nothing ships. `**/*.java` or `META-INF/**` anchor nowhere and select nothing.

Consumer must change: nothing for a Gradle module. A uv or pnpm member whose tests read another member's files declares them in `[tool.change] reads` (`package.json`'s `change.reads`), as before.

Fix: a one-worker app stopped answering for up to a minute each time its worker reached 1,000 requests with a stream open (consumer: every stamped app). At `max_requests` uvicorn closes its listener and waits for open streams with no bound, sending no heartbeat, until gunicorn aborts it (`WORKER TIMEOUT`, a core dump) and forks another. `gunicorn.conf.py` no longer sets `max_requests` or its jitter, so a worker runs until the app stops. Measured on a stamped app, one worker: 60.4 to 60.7 s unanswered with a stream open and 1.3 to 1.5 s with none before, no unanswered request after. Recycling was added for no recorded leak; a stamped app's worker grew 12 KB per 1,000 requests over 60,000. Consumer must change, in this order:

- Take the Copier update, regenerate `.template-parity.json` and deploy.
- Then drop `GUNICORN_MAX_REQUESTS` and `GUNICORN_MAX_REQUESTS_JITTER` from compose files and tests; nothing reads them. Dropped before the deploy, they turn recycling back on.

Need: an app's ruled lasting differences stop expiring (consumer: a household app). `variants.yaml` records 44 for it: its integer and string record keys, the files of the factory's database roles and other parts it has not taken, its own frame, its page titles and its import aliases. Consumer must change: take the Copier update, or write the entries into `.template-parity.json`, and delete the matching `.canonical-exceptions` lines.

Need: one build served under two brands writes its own words into the page before first paint, and heads its settings groups with them (consumer: a household app, app-factory#312). `app_hooks.PAGE_VALUES` is written into the served page's head as one escaped `<meta name content>` per entry. A stamped app's `src/lib/settings/app.ts` may export `settingsGroupLabels`, which `SettingsPage` (`@poodle64/ui` 2026.12.38) takes as `groupLabels`. A shell or manifest written with an app's words or name carries an ETag of what is sent, so it revalidates to a 304. An app with neither is served as before. Consumer must change: take the Copier update, regenerate `.template-parity.json` and take `@poodle64/ui` 2026.12.38; an app that wrote its own words into the page in `main.py` moves them to `PAGE_VALUES` and drops its edit and exception.

Need: a desktop app offers its own running functions to an authorised agent by declaring its tools (consumer: the household's desktop apps). A new kit crate, [`tauri-plugin-mcp-server`](kits/rust/tauri-plugin-mcp-server) 0.1.0, serves any `rmcp` handler from inside the app on `127.0.0.1`, off until its one setting is switched on. It refuses any request with a browser's `Origin`, a `Host` that is not loopback, or the wrong token, on the app's own extra routes too. The token is minted per install and kept in the app's cache directory, in a `client.json` that also gives a client the address; the port follows from the bundle identifier. Consumer must change: nothing unless it wants that; then add the dependency at this tag with every other factory crate moved to the same tag, declare the tools, add `mcp-server:default` to the capability and a switch to the settings pane. An app that already locks an older `rmcp` 3 runs `cargo update -p rmcp`; a Nix-built one runs `scripts/update-kit-hash.sh`.

Need: a rebuilt image's unchanged layers keep their digest, so a server fetches only what changed (consumer: a household's server configuration). The change pipeline builds every image at a fixed `SOURCE_DATE_EPOCH` with file times rewritten to it. It declares that and `UV_COMPILE_BYTECODE=1` in every stage, so `.pyc` files check their source's hash and none recompiles at start.

- A stamped app's layers keep their digest across cold builds except its own package (uv records file times) and its SPA (SvelteKit stamps the build time).
- Every `RUN` has a tmpfs on `/var/log` and `/var/cache/ldconfig`, where apt, dpkg and ldconfig write the clock time, so a Debian package layer keeps its digest.
- An app that serves files through `StaticFiles` and does not use `content_etag` builds as before, and the run says so: Starlette makes an ETag of a file's time and size, so a browser would keep the last build's shell.
- The shell, the element files and every other unhashed static file carry an ETag of their content and no `Last-Modified`.
- The image's `Created` is 2026-01-01. A host that removes images by age must not read that as the build date.
- Each export rewrites its layers, cached or not: about 8 s for a 118 MB image, more for a larger one. Every image is fetched whole once, after its first build this way.

Consumer must change: take the Copier update and regenerate `.template-parity.json`. An app with its own `main.py` or `elements.py` takes the `content_etag` responses into it. A repo with its own Dockerfile changes nothing, unless a `RUN` of it removes `/var/log`, `/var/cache` or `/var/cache/*`, which fails as busy, or needs what an earlier `RUN` wrote under `/var/log` or `/var/cache/ldconfig`.

Fix: an image whose `app_hooks` reads the app's `config/` at import did not start: the environment stamp ran from `/app/backend`, where that folder is not found (consumer: a household app, app-factory#311). Consumer must change: take the Copier update, regenerate `.template-parity.json`, and drop its own `cd /app` in `backend/entrypoint.sh`.

Fix: with `app_hooks.APP_TITLE` set, the served page's title and `application-name` were written into `app.html`'s own comment and reached no browser (consumer: a household app, app-factory#310). Consumer must change: take the Copier update, regenerate `.template-parity.json`, and drop any change made to `app.html` to get round it.

Fix: a question asked from the chat page names the workspace on screen: `apiFetch` sends `X-Workspace-Id` as `api` does (consumer: a household app, app-factory#307). Consumer must change: take the Copier update, regenerate `.template-parity.json`, and drop its own copy of the header in `lib/api/client.ts`.

Need: an app adds a setting beside the members list without editing the factory's page (consumer: a household app, app-factory#309). `MembersPanel`, exported by `src/lib/settings/app.ts`, is drawn under the list and given `members` as it stands. Consumer must change: nothing unless it wants that; then take the Copier update, regenerate `.template-parity.json`, move its own content from `settings/members/+page.svelte` into the panel and restore that page.

Need: one image runs as two differently named apps (consumer: a household app). `app_hooks.APP_TITLE` names the app: the served page's title, the manifest and the API's title carry it before the first paint, and `shell.brand.title` defaults to it through `#lib/app-name.js`. The root layout's titles, the report widget's team and a fresh stamp's landing heading read `shell.brand.title`. An app that sets nothing looks as before. Consumer must change: take the Copier update and regenerate `.template-parity.json`. To name it at start: set `APP_TITLE` in `app_hooks.py`, set `brand: { title: appName }` in `src/lib/shell.ts`, and use `shell.brand.title` wherever the app's own pages print the name.

Need: an answer lists only the sources it cites (consumer: every stamped app with a chat persona). `@poodle64/librarian` 2026.12.4 draws no sources row under an answer that cites nothing. Consumer must change: take the Copier update, or `pnpm update @poodle64/librarian`.

Need: an app whose people pay a plan shows no cost per answer (consumer: a household app). `export const showCost = false` in `src/lib/agent/app.ts`; the default is unchanged. Consumer must change: nothing unless it wants that; then take the Copier update, regenerate `.template-parity.json`, add the export, and pass `costFormat(app)` wherever its own surfaces pass `formatCost`.

Need: a persona works with further household services as the person asking, without a patched stamped file (consumer: every stamped app with a chat persona). A persona's row in `config/chat.yaml` takes `services` (audience to URL, `${VAR}` accepted); each turn carries `<AUDIENCE>_URL` and a fresh `<AUDIENCE>_TOKEN` for the persona's `.mcp.json`. The library is the same mechanism's first entry. A service with no URL, or whose exchange refuses, is left out and logged, and the persona answers. A malformed `services` row, or a reserved audience, refuses start; the only setting is a URL variable the app chooses to reference. Consumer must change: take the Copier update and regenerate `.template-parity.json`, dropping any patch to `api/agent/chat.py`. To declare a service: the row and the `.mcp.json` entry ([`exchange.md`](docs/design/exchange.md) §Adopting it), and the service re-runs `authentik/exchange.py` with the app in `EXCHANGE_CONSUMERS`. An app that declares none changes nothing else.

Need: a reader checks a citation before opening its document (consumer: every stamped app with a chat persona). `@poodle64/librarian` 2026.12.3 previews a citation on hover, Tab or a long press: the title, the page, and the cited passage with the lines around it. Consumer must change: take the Copier update, or `pnpm update @poodle64/librarian`.

Need: an owner makes a member an owner, or an owner a member, and a workspace never loses its last owner (consumer: a household app, app-factory#304). `PATCH /api/workspaces/{workspace_id}/members/{user_id}` takes `{"role": "owner"|"member"}` (`setWorkspaceMemberRole`), on an invitation too, and the Members page offers it to owners, confirmed. Demotion, removal and leaving now share one check under the workspace's lock, and a deactivated owner no longer counts as another; a removal racing a promotion could leave no owner. Consumer must change: take the Copier update, regenerate `.template-parity.json` and the API types (`cd frontend && pnpm generate:api`); an app with its own route at that path deletes it in the same commit.

Fix: a contract test over every member goes red on the branch, before the change lands (consumer: a household uv monorepo, whose library change passed its branch and turned main red). Consumer must change: nothing.

- A landing dispatch runs the `repo suites` its plan names. It left them to main.
- A changed library makes the `repo suites` due on the branch and on main, over the library and every member that uses it, where the repo has a root `tests/` and its root is no uv member. The library's `sweep` there only type-checks: a member's own leg type-checks it before it ships, and no member's leg runs the contract suite.
- Main skips the `repo suites` its branch passed on the same tree. A pull request's run still leaves them to main.

Need: a release that partly failed finishes with the least work (consumer: every app that calls the change pipeline). Consumer must change: nothing.

- A member that a red or cancelled run on main already published is planned from that run's commit, so it ships again only if it changed since. The evidence is a green `publish <member>` job, or the new `shipped:` step of a group's leg. A member that is also an image, or shares a root image's name, is planned as before.
- An upload the index answers with a 5xx or drops, and a login the credential broker does not give, are tried three times. A 409 is done and any other 4xx fails at once. The release onto the host is never repeated.
- An image's build or deploy step has 90 minutes, was 55, and its job 145 or 165, so a loaded runner gets the time and the rollback keeps 20 minutes of its own.

Fix: a warning Docker prints while the deploy reads the registry no longer fails the release. Consumer must change: nothing.

Need: a user search finds what was typed (consumer: every stamped app). The admin page's search takes `%` and `_` as those characters, not as wildcards. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: the Python kits' gate and tests pass on a Mac (consumer: agent lanes working this repo there). `agent-common` no longer raises `PermissionError` when it kills a CLI or an MCP server that has just exited, which macOS answers for a process group with nothing left to signal, and `sandbox.restrict` refuses off Linux before touching the kernel. Consumer must change: nothing.

Need: an app calls the broker's own MCP server as itself (consumer: a household app, app-factory#244). `config.vend.broker_bearer()` returns the bearer the app attested. Consumer must change: take the Copier update, drop any parity exception held for its own copy of the function, and regenerate `.template-parity.json`.

Need: a landing waits only for what decides it (consumer: every app that calls the change pipeline). Runs now do each piece of work once:

- A library's `sweep` runs on main's shipping run only. It gates nothing, yet on a branch it kept the run open for up to 36 minutes after `change` had concluded.
- A sweep type-checks no dependent that `repo typecheck` or its own leg type-checks, and runs the contract suite for no member that `repo suites` runs it for. With nothing left, no sweep job starts.
- `repo` is two jobs side by side, `repo suites` and `repo typecheck`, and main skips the type-check when its branch passed it on the same tree.

Consumer must change: nothing. A branch protection that names the `repo` job names the two instead; `change` is the one it needs.

Need: a stamped app's commit runs the canonical-shape check (consumer: every stamped app). The `canonical-shape` hook runs `household-precommit-canonical-shape .` on a household host; elsewhere it says it did not run and passes. A repo's first commit is the bare stamp, so there it prints what the app still owes and refuses nothing. Consumer must change: take the Copier update and regenerate `.template-parity.json`. Run the command first: an app that fails it cannot commit until it fixes the row or records a dated line in `.canonical-exceptions`.

Need: the weekly lock maintenance of this repo is not held by a lock it cannot resolve (consumer: this repo). Renovate leaves the root `uv.lock` alone, since it names a placeholder index; `tools/house-index.sh uv lock --upgrade` moves it. Consumer must change: nothing.

Need: the household's handoff file is plain Markdown, `HANDOFF.md`, with no commit gate of its own (consumer: every stamped app). The two handoff hooks, `check-handoff-tracks-work` and `check-handoff-closed-trailer`, are gone from the stamped, desktop and factory `.pre-commit-config.yaml`. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: one Find for a list's heavy pages as well as its simple ones (consumer: a household app). `@poodle64/ui` 2026.12.36 adds views, many-valued fields, applied filters, page-drawn conditions, and saved searches that rename, mark the one showing and ask before deletion. A search box alone or with chips needs no new prop. Consumer must change: `pnpm update @poodle64/ui`; with `onsave`, overwrite the search named by its second argument; drop an app's own delete question.

Need: an image that installs its packages from the repo's root `uv.lock` is rebuilt when they move there (consumer: a consumer repo, whose workspace-excluded image kept an old library after a lock-only change on a green run). An excluded image member whose Dockerfile takes `uv.lock` from its `[tool.change] context`, and which names no `[tool.change] group`, ships on every change to that lock, and the plan's reason says no group is named. With a group it ships only when that group's packages move, as before. Consumer must change: nothing. To stop rebuilding on unrelated lock changes, set `group` in the member's `[tool.change]` to a root dependency group holding exactly what the Dockerfile installs.

Need: a release host can keep test units for the grouped legs that ship from it (consumer: the household's runner fleet). Those legs ask for `test` and `release` in place of `linux` and `release`, so a unit without `linux` takes them and no leg that asks for `linux`. Consumer must change: **before this reaches `main`**, every test unit carrying `release` also carries `test`, or its shipping legs wait for a runner that never comes.

Need: a stamped app's Renovate leaves no pull request open that the app may not merge (consumer: a household app). The stamped `renovate.json` turns `pinDigests` off for `docker/dockerfile` in its own `packageRules`, so Renovate stops proposing a pin on the Dockerfile's `# syntax=` line that template parity refuses. `FROM` images are pinned as before. Consumer must change: take the Copier update and regenerate `.template-parity.json`; Renovate then closes an open syntax-pin pull request on its next run.

Need: a change to a runner's `buildkitd.default.toml` reaches the `household` builder on the next image build (consumer: a runner host's configuration). With `CONTAINER_CGROUP_PARENT` set, the builder's label holds the file's checksum, and a difference replaces it as a moved slice does: cache kept, never under a running build. A host with that file replaces its builder once. Without the variable nothing changes. Consumer must change: nothing.

Need: the factory's own pages say things in the same words and forms as the rest of an app (consumer: a household app). The chores page names a chore by its key in words ("Sweep orphans"), the members page writes roles as words ("Owner", "You are an owner"), "View as colleague" lists entitlements in the text face, and the chat page's "Checked against the open record" date is `formatDate`'s ("30 Sep 2026"). A chore cannot declare its own title. Consumer must change: take the Copier update and regenerate `.template-parity.json`. An app's own test that finds a chore, a role or that date by the old text expects the new one.

Need: a figure looks the same wherever the kit draws it (consumer: a household app). `@poodle64/ui` 2026.12.35 draws the figures of `ArcGauge`, `BarRow`, `FactGrid`, `SearchResults` and the facet rail in the text face with tabular numerals. Identifiers and code keep monospace. Consumer must change: `pnpm update @poodle64/ui`.

Need: a caller that catches `VendError` is not killed by the network under it (consumer: a household app, whose chores met an unhandled transport error when the broker stalled). A request to the broker that gets no usable answer (refused, reset, timed out, unreadable, not JSON, or JSON of the wrong shape) raises `VendError` with the cause chained. What is retried is unchanged: a transport error, a 5xx and a 429, three attempts. It raised httpx's or Python's own error. Consumer must change: take the Copier update and regenerate `.template-parity.json`. Code that caught `httpx` errors around `vend`, `vend_envelope` or `relay_fetch` catches `VendError` instead.

Need: a slow checkout delays the plan and does not cancel it (consumer: every app that calls the pipeline). The `plan` job's limit is 30 minutes. Consumer must change: nothing.

Need: a list row's menu sits beside the row on a phone, and a list ends where the section above it does (consumer: a household app). `@poodle64/ui` 2026.12.34 does both for `RecordList` and `Ledger`, and a phone's `Ledger` row menu can now be tapped. Consumer must change: `pnpm update @poodle64/ui`, and remove the app's own size rule for a row's menu.

Need: a member whose suite passed is not tested again on the same inputs, whatever else that run did (consumer: every app that calls the change pipeline). The evidence is the step that ran the suite, `suite` in a member or library leg and `suite passed:`/`suite failed:` in a group's, never a job's or a run's status. A red run, a cancelled one and a library's own leg now count. A later run skips the suite only when the plan from that run's commit to its own reaches neither the member nor a workspace member it depends on, and the newest such verdict decides, so a suite that failed there runs again. Legs that ran before this change carry no such step, so each member is tested once more. Consumer must change: nothing.

Need: a red library sweep holds nothing (consumer: every app that calls the change pipeline). The `sweep` job still runs and shows red, and fails neither the run nor the `change` status. Consumer must change: nothing.

Need: a clean merge of a checked branch lands from a checkout without the frontend installed (consumer: a household app, app-factory#290). At a merge without conflicts, each hook that needs `node_modules` says it did not run and passes where the frontend is not installed; where it is installed, it runs. A commit and a merge resolved by hand still need the install. The desktop skeleton's `pnpm` hooks follow the same rule. No stamped app's CI runs these hooks unless it sets `CHANGE_PRECOMMIT`, and that job installs no frontend. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: a desktop app's Settings says what the app knows about updates (consumer: a household desktop app, whose Settings read "Not checked" with an update on offer). Settings is a second window with its own copy of the updater's state. From `@poodle64/ui` 2026.12.33 every window shares the state, a failed check does not withdraw an offer already made, and `downloadAndInstall` works from any window. Consumer must change: `pnpm update @poodle64/ui`. A window that shows or installs an update needs `core:default`, `telemetry:default`, `updater:default` and `process:allow-restart` in its capability.

Need: a desktop app that starts while every display is asleep keeps its window's place (consumer: the desktop apps). The window-state plugin restores no position when no display is listed, then saves the default one over it at exit. `desktop-shell` 0.5.1's `window::setup` applies the saved frame itself and fits it to the displays each time their list changes, so a window whose display is gone still comes back on screen. Until the user moves or resizes the window, exit keeps the remembered entry, so a laptop panel that wakes before the external display does not replace it. Consumer must change: `cargo update -p desktop-shell` at this release, and `scripts/update-kit-hash.sh` where Nix builds the app.

Need: an agent that changes a page looks at it itself, with one cheap command and no model (consumer: every stamped app, and whoever changes a page in one). `pnpm layout-gate` renders the changed routes at the owner's widths, prints each measured fault (a sideways scroll, clipped or capped text, a short section, a missing shell, a blank or failed page) and lists the pictures it leaves in `frontend/test-results/layout-gate`. A measured fault fails the command. Open the pictures and fix what you see. It asks no model, needs no account and writes nothing to commit, and the change pipeline does not run it. `check-layout-gate.mjs`, the layout rule's copy, the record, the rulings and the `LAYOUT_GATE_JUDGE`, `LAYOUT_GATE_REJUDGE` and `LAYOUT_GATE_BASELINE_*` variables are gone, as is `--prune`. Consumer must change: take the Copier update, which deletes `frontend/.layout-gate-record.json` and `frontend/.layout-gate-rulings.json` itself, and commit the deletions with the regenerated `.template-parity.json`. Then remove any line of the app's own that names those files or asks for a verdict (a privacy pattern, a runbook, a comment in `backend/tests/app_fixtures.py`).

Need: an app's change goes live without a verdict from any model or account (consumer: every stamped app). The change pipeline has no `layout` job, and the `wait` step no longer reads one. A deploy waits for every other leg as before. A backend-only change no longer adds the frontend's leg, which ran only for that check. A declared `change.reads` still does. Consumer must change: nothing. An app on an older template that still carries the check passes unchanged.

Need: a failed read is said, with a retry, and a long value or a wide list stays usable (consumer: a household app). `@poodle64/ui` 2026.12.32, the stamp's new floor: `ErrorState` takes `onretry`, a select's long value truncates, a `RecordList` or `Ledger` takes a tool page's whole frame, and a long record name no longer pushes the bar. A persona page, a shared answer and a chore's run history that could not be read say so with "Try again", where they said "Nothing to ask here", "This answer is not shared" and "No runs recorded"; past questions offer the same. `describeApiError` turns a server's bare "Internal Server Error" into a sentence. Consumer must change: take the Copier update, `pnpm update @poodle64/ui` and regenerate `.template-parity.json`. To move hand-written retry buttons to the prop, see the kit's CHANGELOG.

Need: a write is sent once when a reused connection drops (consumer: every app that calls a vendor). The template asks for `api-common` 2026.12.24053749, the first version that does. Consumer must change: take the Copier update and `uv lock --upgrade-package api-common`.

Need: a page has one level-1 heading, and its actions sit with the bar's right-hand controls (consumers: two household apps, app-factory#293). A titled `PageHeader` is the page's heading and `AppShell` leaves out its hidden one; `ShellActions` buttons no longer float mid-bar. The template asks for `@poodle64/ui` 2026.12.31, which carries both, and the stamped `shell.spec.ts` finds the heading by its role. Consumer must change: take the Copier update. An app's own test that finds the heading of a titled page by `data-testid="ds-page-heading"` asks for the level-1 heading role instead.

Need: the browser suite and the layout gate of a stamped app never fail because another checkout of the same app is running its own on that machine (consumer: the factory's self-test, and a household app whose checkouts share a host). Each run takes a free port for its Vite server, unless `<APP>_E2E_PORT` names one, as it already did for its backend; the chat spec's `tests/e2e/chat/serve.sh` does the same for its two fakes. The `frontend_e2e_port` answer is gone, and copier drops it from `.copier-answers.yml`. Consumer must change:

- Take the Copier update and regenerate `.template-parity.json`.
- Remove any `<APP>_E2E_PORT` set only to keep two checkouts apart, and anything that reads `frontend_e2e_port` or expects the suite on that port.
- `tests/e2e/app-web-server.ts` and `additional-web-servers.ts` are the app's own: a fixed port there still collides, so use the port `appWebServer` is given.

Need: an app's chores say when they go silent, and tell a job that failed once from one failing for days (consumer: a household app, moving its own loops onto the runner). A chore owed a finished run for longer than its new `margin` (an hour unless declared) raises `chore:<name>:silent`, whether it was never claimed, is stuck, or lost its process; every process watches every chore, and the next finish clears it. A failure or silence that stands alerts again at 1, 2, 4, 8 and 16 days, and a standing failure's title and body say for how long and how many runs; it alerted once, ever. Running at a household time of day is `At`, released in v2026.12.43. One new nullable column, `chores.silence_raised_at`; no new table. Consumer must change:

- Take the Copier update, repoint the new migration's `down_revision` at the app's own head, and regenerate `.template-parity.json`. Existing declarations are unchanged.
- A chore whose run can take longer than an hour declares `margin=timedelta(hours=...)`, or it is called silent while it works.

Need: the factory's self-test answers in minutes, not the better part of an hour (consumer: the factory's own landing gate). `tests/selftest.sh` runs it as lanes side by side in the one job; the household floors are type-checked and imported rather than run through the suite a second time. The v2026.12.33 `_migrations` entry goes, every stamped app being past it. Consumer must change: nothing.

Need: no test database a suite here starts writes to the host's disk (consumer: the operator of a shared build host). `app-slices`' suite and the stamp's boot smoke (`.github/image-smoke.sh`) keep Postgres's data directory on tmpfs, so neither leaves an anonymous volume, and the native fallback cluster (`backend/tests/support/local_postgres.py`, used without Docker) is made under `/dev/shm` where the host has it. Consumer must change:

- Take the Copier update and regenerate `.template-parity.json`.
- Add `--tmpfs /var/lib/postgresql/data` to the Postgres `docker run` in `.github/image-smoke.sh`: the file is the app's own, so no update delivers it.

Need: the stamped `workspaces.spec.ts` stops failing by chance in an app's browser run (consumer: two household apps, app-factory#291). After the blank rename it waits for the cursor to return to the name field: "Name is required" shows when the field loses focus, before the submit has answered, and that answer wrote the blank back over the next name typed. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: two desktop apps behave like proper Mac apps in the same way (consumers: both desktop apps). `desktop-shell` 0.5.0 gives an app the Mac menu bar (`menus::bar`), the menu of its menu-bar icon in one order (`menus::tray`), one Settings window that Command-comma and both menus open (`settings::open`, at a named tab if asked) and a Dock icon that follows its open windows (`dock::show`). `@poodle64/ui` 2026.12.30 gives that window its look: `SettingsWindow`, a row of icon tabs, and `SettingsGroup`, a boxed panel of `SettingsRow`s. The app passes its own items as ordinary Tauri menu items and handles them in its own `on_menu_event`. `menus::bar` and `dock::show` do nothing on Windows and Linux. `kits/rust/mac-example` is a small app that uses all of it, and `drive.swift` beside it proves it on a Mac.

A desktop app must change, to adopt it:

- Call `menus::bar` in `setup`, build the tray's menu with `menus::tray`, and drop its own Settings and Quit items and their handlers: the kit handles both once `window::plugins` or `plugins_with` is registered.
- Serve `/settings` with a `SettingsWindow`, and add `"settings"` to the `windows` of the capability that grants `core:window:allow-close` and `core:window:allow-start-dragging`.
- An app that can leave the Dock calls `dock::show` with its own setting, never `set_activation_policy`. macOS gives an app outside the Dock no menu bar, so the kit keeps it in the Dock while one of its titled windows is open.
- An app that forces light or dark sets it on the app, not the page alone: `setTheme` from `@tauri-apps/api/app`, or `AppHandle::set_theme`. A dark page in a light window has black window buttons.
- `CFBundleAllowMixedLocalizations` in `src-tauri/Info.plist` puts the items macOS adds itself in the Mac's own English ("Minimise All", "Centre").

Need: main's run does not repeat a library `sweep` that a branch's green landing-gate run passed on the identical tree (consumer: two household monorepos). A sweep that runs whole and green names a step `swept <library> with <pipeline digest>`; a later plan skips that sweep only on a successful step of that name in a successful job of a green non-pull-request run, on the very same tree and under the same pipeline scripts, workflow and `uv`, and never for a pull request or a roll. A check leg marks nothing, and every reused test, pre-commit job and sweep is now listed in the plan's reasons. A sweep no longer type-checks a dependent that has its own leg in the run, though its contract suite is still told of all of them. Tested in `plan_test.py`. Consumer must change: nothing; the pipeline reaches every caller at `@main`.

Need: the factory's self-test and kit checks run on whichever Linux runner is free (consumer: the factory's own CI, queued on one loaded host). The self-test and the TypeScript kit's build ask for `linux`, publishing the Python kit asks for `release`, and no file names the package index by address: the workspace carries a placeholder that `tools/house-index.sh` swaps for `UV_INDEX_GODSWOOD_URL`. Consumer must change: nothing in an app; a developer of the Python kits sets `UV_INDEX_GODSWOOD_URL`.

Need: the stamped alerts test passes in an app whose default test caller holds the app's entitlement (consumer: a household app). It refuses a caller admitted to nothing, by name. Consumer must change: take the Copier update; nothing else.

Need: web search steps show their MCP results and expose malformed replies (consumer: repository governance). The librarian reads the MCP `data` array for both the count and page cards; empty results and tool failures remain distinct. `@poodle64/librarian` 2026.12.2; the template pins it. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: the ⌘K palette answers with an app's own content (consumer: a household app; its API searched the person's records, and typing a name in the palette gave an empty box with no message). `shell.ts` may declare `paletteSearch`, an async function of the typed text and an abort signal that returns groups of rows with a label, a second line (`detail`) and a link. The palette draws them beneath the pages in the order given, never filters them, never shows an answer to an older text, and says when nothing matches or the search failed. `@poodle64/ui` 2026.12.29, the stamp's new floor.

```ts
paletteSearch: async (text, signal) => {
	const { data } = await api.GET('/api/books/', { params: { query: { q: text } }, signal });
	if (!data) throw new Error('book search failed');
	return [
		{
			heading: 'Books',
			items: data.map((t) => ({ label: t.title, detail: t.author, href: `/books/${t.id}` }))
		}
	];
}
```

The template's API client now honours a caller's `signal` beside its own timeout, so an abandoned call stops. It resolves as the client's timeout envelope (`error.error === 'timeout'`).

In every app, a text that matches nothing now says "No results." where no Ask row answers it; the box was empty. Consumer must change: take the Copier update and regenerate `.template-parity.json`. An app whose own code passes a `signal` to `api` checks `signal.aborted` before it shows the error; nothing else for an app that declares no search.

Need: the layout gate is judged by one model, Google's through the `agy` CLI on the seat's own login, and no page, prompt or picture reaches any other lab (consumer: every stamped app). The gateway judge is gone, so no gateway key and no `LITELLM_URL` or `LITELLM_VIRTUAL_KEY` is needed. Neon (Medium) judges, two samples a route: a route ships when both ship and stops at the first fix. On known pages (24/12/2026: 3 clean, 8 with one planted fault, one of them a cropped "Run now" button) all 20 samples it answered were right; 3 more ran past 600 s and gave no verdict, so a timeout is asked again once. Calls run one at a time, 75 to 535 s each on a busy host. A route the judge could not be asked about prints `NOT JUDGED` with agy's own error, fails the run and is not recorded, while the routes that were judged are. So is a reply given without opening every picture, or one that says ship beside a major fault. A recorded verdict stands until the page's pictures change, whatever judge or prompt gave it; `LAYOUT_GATE_REJUDGE=1` asks again. The gate runs where the seat is: CI judges nothing, verdicts already kept on a runner still stand, and an app's own page already at fix in the base does not hold a change that did not redraw it. A factory update owes the shell, the factory pages it changed and the recorded routes of a `[param]` page it changed, not every stale route: two calls a page. Consumer must change: a factory-update lane runs `pnpm layout-gate / /settings <changed pages>` on a machine that holds the seat and commits `.layout-gate-record.json`; regenerate `.template-parity.json`.

Need: a change's plan and summary run on any host's `light` units, and a deploy only on the host that ships (consumer: every repo on the change pipeline; on 24/12/2026 builds queued behind one loaded host's four units while another sat idle). A build or deploy that names no labels now asks for `release` beside `light`, and so does a plan on `main`, which reads the live revisions from that host's containers. Consumer must change: a repo that ships from a host without `release` sets the repository variable `CHANGE_PLAN_ON` to its plan's labels, as a JSON list.

Need: an app's own browser specs run somewhere in the change pipeline, so they cannot drift silently (consumer: a household app; 11 of 18 specs in two files failed on its main for weeks while every change run was green). The pipeline runs no Playwright spec and stays that way: the whole set takes 7-8 minutes warm and 19 cold, and the household's one heavy runner takes every repo's legs in turn, so a leg on every change would cost every app. A stamped `.github/workflows/e2e.yaml` calls the factory's reusable `e2e.yaml` nightly (03:30 AEST) and on dispatch, which runs `pnpm test:e2e` through the pipeline's own pnpm leg; the config's trigger filter then runs every spec, not `@smoke`. A red run on main is the alarm. Consumer must change: take the Copier update and regenerate `.template-parity.json` (the new workflow is a gated file).

Need: the layout gate never judges a cold dev server's blank first load of `/` as the app's home (consumer: a household app). `/` was exempt from the reload-until-shell and from the "no shell" finding by its path; it is now decided as every route is, by `LAYOUT_GATE_BARE`. Consumer must change: an app whose home is a landing outside the shell names it a `(bare)` route (the gate reads the file tree); regenerate `.template-parity.json`.

Need: `/settings/chores` shows every column and the whole "Run now" at 1728 and 2550 px (consumer: a household app, app-factory#289). The page was a `panel`, whose column beside an aside stops at its measure when the table sits in a container-query wrapper, which asks for no width: 832 px at any window. The route now declares `pageType: 'tool'`. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: a stamped app's image builds, and uid 1000 can enter `/app/backend` and read `system-packages.txt`, whatever file modes the build context carries (consumer: a household app, app-factory#288; a runner's checkout leaves files 0600). `COPY --chmod=0644` also set 0644 on the `/app/backend` directory it created, so the build failed at `chmod +x ./backend/entrypoint.sh`. The line is now `--chown=1000:1000` like every other runtime `COPY`, and the template test refuses `--chmod` there. Consumer must change: take the Copier update, regenerate `.template-parity.json`, and drop any `parity:Dockerfile` exception carried for this line.

Need: an app badges a nav row, places its own item in the header and hides nav rows a person's entitlements do not reach, without editing a shell file (consumer: a household app, app-factory#280). Two were there already: a row's `badge`, and `nav: (viewer) => [...]` with `viewer.can('name')`; `shell.ts` now says how a badge follows a live count. New is `barItem` in `shell.ts`: one component, drawn between the report button and the alerts once someone is signed in (`@poodle64/ui` 2026.12.28). An app that declares none renders as before. Consumer must change:

- Take `app-frame.svelte`, `shell.test.ts`, `src/test/stubs/bar-item.svelte` and `src/test/stubs/unread.svelte.ts`, and regenerate `.template-parity.json`.
- An app with its own frame for these three moves them to `shell.ts` and drops the parity exceptions for it.

Need: a pressed filter chip can be told from an unpressed one by sight (consumer: a household app, app-factory#285). `DataTableToolbar`'s pressed chip is filled, outlined and heavier (`@poodle64/ui` 2026.12.27). Consumer must change: take the update; an app that styles the pressed chip itself deletes that override.

Need: a script driving a stamped app's plain dev server cannot write made-up data into the live database (consumer: every stamped app, app-factory#278). `vite.config.ts` refuses a write (anything but GET, HEAD or OPTIONS) with a 403 unless the backend answers, for that request, that its database is `local`; `production`, any other answer, an error status, a timeout and nothing answering are all refused. The message, in the backend's own error envelope so the app's toast shows it, says what was found and how to go on. Reads are unchanged, so development still reads the real database. `<APP>_DEV_WRITE_PRODUCTION=true pnpm dev` lets writes through for that run and says so at startup. The guard is `devWriteGuard` in `frontend/database-guard.ts`; it tries the probe under `/api` and at the root. `/api/system/database-environment` is exempt from the rate limit, since the dev server asks it before every write. A WebSocket opened through the proxy is not covered. Consumer must change:

- Take the update and regenerate `.template-parity.json`.
- Whoever writes to the real database from `pnpm dev` on purpose sets `<APP>_DEV_WRITE_PRODUCTION=true` on that command, never in a file.
- A script that seeds through the dev server points `<APP>_DEV_BACKEND_TARGET` at a backend on a database stamped `local`.

Need: an app's Postgres log carries no warning for a chore another worker holds (consumer: every stamped app). A connection whose lock was refused is returned without an unlock. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: an alert can be addressed to one person, or to the holders of an entitlement, each reading and clearing their own (consumer: a household app, app-factory#282). `alerts_service.raise_alert` and `clear_alert` take `user_id=` or `entitlement=`; neither means the operator, as before. `GET /api/alerts/` now answers any account admitted to the app with what is theirs, and the bell shows for them. Migration `b4d8f1a6c3e7` adds `user_alerts`, `entitlement_alerts` and `alert_receipts` and leaves `alerts` untouched, so the previous release runs on the new schema. The `alerts` MCP tool is unchanged. Consumer must change:

- Take the update, repoint the migration's `down_revision` at the app's own head, regenerate `.template-parity.json`.
- Code of its own that calls `alerts_service.list_alerts`, `mark_read` or `dismiss` passes the caller's `Identity`.

Need: a chore runs at a wall-clock time in the app's display zone (consumer: a household app, app-factory#279). `Chore.period` takes `At("0 7 * * *")`, a five-field cron expression read in `display_timezone`, beside the interval form. A chore missed while the app was down runs once on start; a new one waits for its first slot; an edited schedule moves without a run. New dependency `cronsim`. `ChoreRead.period_seconds` is null for an `At` chore, whose expression is in the new `schedule`; no migration. Consumer must change: take the Copier update, lock `cronsim` and regenerate `.template-parity.json` and `schema.d.ts`; code of its own that reads `period_seconds` or `Chore.period` as an interval allows for the other form.

Need: a form in the kit's `AppDialog` takes typing as soon as it opens (consumer: a household app). `@poodle64/ui` 2026.12.26 opens the dialogue on the body's first field (one marked `autofocus` wins), or on Close when it has none, never the `info` tip or a footer action; the template pins it. Consumer must change: nothing beyond `^2026.12.26` (regenerate `.template-parity.json`: the template's `package.json` changed).

Need: a wheel or an MCP server that has passed its tests is published without queuing behind other tests (consumer: every repo on the change pipeline). `publish` and `publish-library` asked for a `linux` `release` unit, the pool the test legs hold for up to their whole timeout, so a publish of a few minutes waited behind them. They now ask for a `light` `release` unit, whose job environment is the same. A `publish` leg still starts only once every test and library leg of its own run has ended. Consumer must change: nothing.

Need: a stamped app that takes the agent slice passes its own type check (consumer: every such app). `uv run mypy src` refused `api/agent/chat.py` (`no-any-return`): `app_hooks.agent_turn_settings`'s answer was returned unchecked. The answer is now checked, and a hook returning anything but a `(str, bool)` is logged and the turn runs at the deployment's settings, as for one that raises. The factory self-test type-checks the full render, where it checked only the render without the slice. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: the layout gate judges an app's real pages against a throwaway backend, on a runner and on a developer's machine, and a pass means that backend answered (consumer: every stamped app, app-factory#278; on 23/12/2026 a household app's gate, run on a runner with nothing on the backend's port, judged an error page and reported no broken route, and a backend started just after the one startup check received signed-in requests).

- `playwright.config.ts` starts the backend itself, before the frontend, for the E2E suite and the layout gate alike: `backend/tests/support/e2e_server.py`, on the pytest suite's own throwaway Postgres, migrated and stamped `local`, on a port the kernel picks. It drops `POSTGRES_*` and `<APP>_TEST_POSTGRES_*` in any case from the environment, vends nothing, and stops when Playwright does, however that ended. The app's own elements are built first, since a page they draw is blank without them. `<APP>_DEV_BACKEND_TARGET`, set by the run or the app, names another backend instead, and none is started. Nor are the elements built then: run `pnpm build` first where a page draws one.
- `assertLocal` in `frontend/database-guard.ts` accepts only an answer declaring `local`: nothing answering, an error status and a timeout are refusals. The gate asks before every page it opens or reloads and once after each route, on `LAYOUT_GATE_BASELINE_URL`'s server too, so `tests/layout/global-setup.ts` is gone. There is no switch to run without a backend.
- A page that is blank, or shows only the kit's error state, is a measured failure, never judged as a layout.
- A runner's stored verdicts from before this release are not read, since one may be of an error page; the route is judged again when a change next owes it. Verdicts committed in `.layout-gate-record.json` stand.
- A link from one persona's chat to another's no longer ends in the error page, and the chat and example specs match the pages they drive.
- `tests/e2e/chat/serve.sh` starts the chat spec's two fakes and runs the command it is given; it starts no backend.

`pnpm dev` is unchanged. Consumer must change:

- Take the update and regenerate `.template-parity.json`. The gate then needs nothing else.
- An app that starts its own backend for the suite sets `<APP>_DEV_BACKEND_TARGET` to it in `tests/e2e/app-web-server.ts`, or deletes its starter for this one. One that sets it already changes nothing. A starter of the app's own at `backend/tests/support/e2e_server.py` is replaced by the factory's, which takes the same `--port`.
- An app whose record judges a route naming a row (`/things/<id>`) makes that row, with that id, in `seed_pages(session)` in `backend/tests/app_fixtures.py` (the app's own file, so the update does not add the function; the session is bound to the workspace of the user the gate signs in as), or takes the route out of the record. The database starts empty, and a page that finds no row fails when a change owes that route a verdict.
- To judge a committed verdict again whatever its pictures: `LAYOUT_GATE_REJUDGE=1 pnpm layout-gate <routes>`.

Need: a release can be cut and trusted (consumer: every stamped app). The factory self-test was red on main from 23/12/2026: copier 9.19.2 makes its temporary copies git repositories before it renders them, so the tasks of a release up to v2026.12.34 now run in the old copy and call `household-precommit-template-parity`, a command no machine carries any more. The colour-script migration test, which starts from v2026.12.32, now brings its own stand-in for it. The Python kit's publish check reads the index with the publisher's login and installs the published version, as a consumer does; read without a login the index answers 401, which reported every release from v2026.12.10 to v2026.12.41 as unpublished though its wheels were there. v2026.12.9 is the one that never published. Consumer must change: nothing for an app stamped at v2026.12.35 or later (an update from v2026.12.39 was run under copier 9.19.1 and 9.19.2). An older app takes this update with `uvx copier@9.19.1`.

Need: every file the image places under `/app` is readable by the runtime user (uid 1000) whatever modes the build context carries (consumer: a household app converging its image on the factory's; its image smoke refused `/app/backend/system-packages.txt` as `-rw------- root` after a runner checkout gave the file mode 600). The root `COPY` of `system-packages.txt` now carries `--chmod=0644`; its content and the apt layer's cache key are unchanged. Every other `/app` COPY already sets `--chown=1000:1000` and keeps the source's modes. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: the feedback widget hands its report to an app's own intake route (consumer: a household app, app-factory#281). `@poodle64/ui` 2026.12.25 adds `ReportWidget` props `toBody` (reshape the body) and `toId` (read the reference from the reply) beside `endpoint`; unset, nothing changes; the template pins it. Consumer must change: nothing beyond `^2026.12.25` (regenerate `.template-parity.json`: the template's `package.json` changed).

Need: an app whose owner has ruled on a layout trade-off the judge scores differently records the ruling once, and the layout gate honours it on later changes (consumer: a household app, app-factory#284; its 15/12/2026 ruling that registers run full width left 28 of 33 owed routes at `fix` on a width finding alone, measured 23/12/2026). `frontend/.layout-gate-rulings.json` is a committed, reviewed file: `{ "rulings": [{ "ruledBy", "ruledOn": "YYYY-MM-DD", "criterion", "routes": ["/path", ...], "reason" }] }`, `criterion` one of the judge's finding classes (`width`, `legibility`, `hierarchy`, `typography`, `alignment`, `edges`, `ai-tells`, `colour-and-icons`, `craft`), routes named exactly. A route judged `fix` no longer refuses the change (an app's own redraw, or a factory update's fall from `ship`) when every major finding the record holds for it is of a class a ruling names for that route; the judge still runs, and the log prints the verdict and findings with `(ruled: <class>, <who> on <date>)`. A major finding of another class, a route no ruling names, a `fix` whose findings the record does not hold, a route with a measured failure recorded (an HTTP 500, sideways scroll), and a malformed ruling file all refuse as before. Tested in `tests/layout-gate/record.test.mjs`. Consumer must change: take the Copier update and regenerate `.template-parity.json`; add the ruling file to record a ruling.

Need: a short table (a shop directory of about 16 to 40 rows, two columns and a row menu) sits centred at its readable width on a `reading` page and the layout gate judges it `ship` (consumer: a household app's /groceries/shops, measured 23/12/2026 at 2550, 1728 and 411 px). The judge's reading-page preamble said a table in the reading column "still is" a width fault, which contradicted the layout rule's §4 (content with too little for panes of distinct jobs keeps its readable width, centred, margin around it, never a fault; a table runs as wide as its columns need), so the judge asked for a pane with no job of its own. The preamble now says: prose keeps its measure, tables run as wide as their columns need, content too small for distinct panes is centred with margin, and every other criterion (necessary list-detail panes, clipped columns, dashboard composition) stays in force. No page type or kit change: `pageType: 'reading'` already centres a 44rem column, and no route writes a width. Proved by judging one fixture under both preambles with the gate's own prompt: a 24-row two-column table and a 9-column table in the same column, at three widths. Consumer must change: take the Copier update, regenerate `.template-parity.json`, and set the route's `pageType` to `'reading'`; the changed prompt makes the record judge every route again. The kit needs no release.

Need: a page built on the kit's `Dashboard` is judged by the layout gate instead of marked `broken` (consumer: a household app's spending-page redraw; measured 23/12/2026 at 2550, 1728 and 411 px). The gate's DOM measurement was wrong, the kit is not: the screen-reader-only help paragraph and status region (1x1 px, clipped by design) counted as visible, so the paragraph read as clipped text and the status region as a section 379 px short of the cards at 411 px; and the absolutely placed cards read as stacked sections of different widths. `measure-layout.mjs` now exempts only the screen-reader-only idiom (a box of at most 1 px each way, overflow hidden, fully clipped by `clip` or `clip-path: inset(50%)`) from visibility, and only the kit's own cards (`data-slot="dashboard-card"`) from the stacked-section comparison; a paragraph squeezed to 1 px wide is still `clipped text`, and an absolutely placed section that is not a card is still `short section`. Proved on the harness's real `Dashboard` at the three widths (no finding after, three before) and in `tests/layout/fixtures/measurement.html` (an sr-only paragraph and status region, marked cards, a 1 px wide paragraph and an unmarked absolute short section). Consumer must change: take the Copier update and regenerate `.template-parity.json`; an app that carries a gate exception for these findings drops it. The kit needs no release.

Need: every route the layout gate judges `fix` or `broken` has its findings readable from the run (consumer: a stamped app's factory-update lane that saw `/integrations judges fix` with no finding and could not fix it). The findings lived only in `report.md` on the runner, and the record keeps them only when a base is known. `pnpm layout-gate`'s record step now prints each non-ship route's findings and failures to the log before `recorded`. A `fix` or `broken` verdict passing the job is the gate's stated rule (a factory update is refused only for a regression), so no refusal changes. Consumer must change: nothing.

Need: the factory self-test must not go red on a unit test that times out under runner load (consumer: the factory's own release lane; on 21/12/2026 `src/playwright-config.test.ts` hit vitest's 20 s `testTimeout` loading the real Playwright twice). The test now mocks `@playwright/test`, since it reads only the `webServer` list. No consumer change.

Need: a lane that changes an app's page lands it without holding the layout gate's judge key (consumer: a household app whose console forms sat unlanded for want of a verdict, and another whose redesign redraws every table page). On a runner that holds the key, `check-layout-gate.mjs` now judges an app's own change as it already judged a factory update: only the routes the change owes (a page it redrew, a judged route whose files it touched) that the record does not judge on this tree, and keeps the verdicts in the host store by repo and tree. A route that judges `fix` is refused exactly as before, and a changed file no route renders is still a refusal. The base's record is read with the store's verdicts, so a route that shipped on the runner and later falls to `fix` is not mistaken for a standing fix. The log prints each judged route's verdict and findings in both modes. The `layout` job runs on judge runners for every gated member (its own `test_on` kept when it declares one), and the member's `test` leg no longer asks for them. Consumer must change: take the Copier update and regenerate `.template-parity.json`; a lane no longer runs `pnpm layout-gate` itself unless it wants the verdict before pushing. An app whose layout-gate web server starts its own backend makes it start in a job that installed only the frontend and holds no host credential, or its runner judgement cannot render a page.

Need: a desktop app's version bump is not refused for a key that merely ends in `version` (consumer: thoth, radar-hooves/thoth#189; on 21/12/2026 `scripts/bump-version.sh` refused a release because a model manifest's `"min_app_version"` held the outgoing version, a value that must not move). The stray-declaration guard now matches `version` only as a whole key, so `min_app_version` and `last_run_version` pass while `version = "X"` and `"version": "X"` are still caught (`tests/desktop/test_bump_version.py`). Consumer must change: nothing; `copier update` carries the script (regenerate `.template-parity.json`). An app that patched the script locally drops its exception.

Need: a stamped app's layout gate must be unable to seed a fixture into a production database (consumer: a household app, app-factory#278; on 21/12/2026 a gate fixture landed in that app's production database through the dev proxy's default target). `frontend/database-guard.ts` holds the one probe of `/api/system/database-environment` that the E2E setup used alone, and the layout gate has its own `globalSetup` (`tests/layout/global-setup.ts`) that refuses, with a message, a backend declaring any environment but `local`. A backend that does not answer is no refusal (a CI runner with none up still runs the gate). `pnpm dev` is unchanged: it still points at the app's real database by design. Tested in `src/database-guard.test.ts`. Consumer must change: regenerate `.template-parity.json`; nothing else, `copier update` carries the files.

Need: an app that omits `settings` carries no palette link to a route it does not serve (consumer: a household app, app-factory#271). `app.html` renders `<link id="ds-palette">` only when `settings` is taken (`test_icon_links.py`). Consumer must change: nothing; an app that stubbed the palette route deletes the stub.

Need: the Role helper text under "Add a member" reads at a measure (consumer: a household app's layout gate, app-factory#274). It is capped at `max-w-prose` with `text-pretty`; it ran 94 characters on a 2550 px screen. Consumer must change: nothing; an app that carries a parity exception for `workspace-members.svelte` removes it after taking the update.

The issue labeller is gone, template and reusable workflow (consumer: the household's closing sort; 312 of 335 open issues across the org carried `enhancement`, 11 `bug`, read 21/12/2026). It fell back to `(enhancement, medium)` whenever its runner key file was missing or the gateway failed, so a type label could be a default rather than a reading. Whoever opens an issue sets its type; an issue with no label is honest. Consumer must change: delete `.github/workflows/auto-label-issues.yaml` (a stamped app gets this from `copier update`); a caller left behind fails on every opened issue now that the workflow it calls is gone.

Need: every app converges on the two edits a household app carried as parity exceptions (consumer: a household app, app-factory#275). A lesson report drops a correction whose statement, whitespace collapsed, restates an active lesson under its key or an earlier correction in the same report (`api/agent/lessons.py` reads the lesson store's audit before delivery; the identical lessons the Fat Controller filed took a slot in every later brief), and `test_agent_lessons.py`'s fake lesson store answers the audit. The MCP server is built with `on_duplicate="error"`, and `feedback_get`, `feedback_list` and `health_check` declare `readOnlyHint` at registration (`test_mcp_read_hints.py`). Consumer must change: nothing for an app that never edited these files; an app that carries a parity exception for them removes it after taking the update.

Need: a stamped app's change run tells a layout-gate red from a test red at the job level (consumer: a household app's go-live, whose put-back of a red main must not fire on the gate alone: 8 red streaks in its two-week trial were the gate with no fault in the app). The layout gate leaves the frontend's `test`/`check` leg and runs as its own job, `layout <member>`, which still fails the run, and a member does not publish or deploy until it passed (`wait.sh`). `change / test frontend` is now red only for `check` or `test`. Consumer must change: nothing; callers read the workflow and action at `@main`. A host keyed on `test <member>` alone no longer sees a gate red, which is the point.

Need: say whether Android apps are covered by the parity mechanism (consumer: the Android suite, whose 19 `apps/*/.template-parity.json` came from the retired household `--generate` command). They are not: the stamp writes no manifest and ships no check, and `docs/design/android-skeleton.md` §Drift records it. Consumer must change: stamp with `copier` alone; the existing manifests are read by nothing and can be deleted.

Need: an app taking the factory update ends with a working `lint:colour` and no hand edit (consumers: two household apps, each of which fixed it by hand after v2026.12.38 and v2026.12.39). v2026.12.33 deleted `scripts/check-colour-surface.mjs`, but an app's `frontend/package.json` is its own, so the update removed the script and left `"lint:colour": "node scripts/check-colour-surface.mjs"` pointing at it. A copier `_migrations` step keyed to v2026.12.33 now rewrites that call to `ds-check-colour-surface`; an app already past v2026.12.33 is untouched. Tested in `tests/migrations/test_colour_script_migration.py`. Consumer must change: nothing beyond the update (regenerate `.template-parity.json` as always); an app that hand-fixed the line keeps its fix.

Need: every MCP server release hands its consumers the third-party closure pinned by hash, so a host can `uv pip install --no-deps --require-hashes` it (consumer: a host that installs MCP server releases into virtualenvs). `mcp.sh` (server and pinned lib) and `wheel.sh` (a pinned member) now also `uv export` the closure with hashes and `pin_wheel.py` writes it into the wheel as `<dist>-<version>.dist-info/requirements.lock` (with a RECORD row), so a follower that fetches only the wheel has it: `unzip -p <wheel> '*.dist-info/requirements.lock'`. Workspace members stay the `==` pins in Requires-Dist, installed as their own wheels. Consumer must change: nothing; a host adopts the file when it wants hashes.

Need: the first route of a layout-gate run is judged as reliably as the ones after it (consumer: a household app, 20/12/2026, five runs where the first route listed rendered signed out at 2550 px, was recorded `broken` with `no shell`, and the routes after it judged normally). `layout-gate.spec.ts` now reloads a page that should draw the app shell and has not, up to three times, before measuring it, so a cold dev server's first page is never recorded as a verdict for a page the gate saw signed out. Consumer must change: regenerate `.template-parity.json`.

Need: `sr-only` text inside a nested scroller stretched the shell's scroll height by the scroller's length (a household app's inbox page; consumer: that app). `@poodle64/ui` 2026.12.24 makes every `overflow` scroller `position: relative` in the base layer; the template pins it. Consumer must change: nothing beyond `^2026.12.24` (regenerate `.template-parity.json`: the template's `package.json` changed).

Need: a factory update that redrew none of an app's pages was never judged, so a judge that failed on an earlier update left the app's layout record stale for good (consumer: a household app, whose `/settings` and `/settings/members` stayed unjudged across v2026.12.36 and v2026.12.38; app-factory#231). `check-layout-gate.mjs` now asks the judge, on a runner that holds its key, for the shell, the pages the update changed and every recorded route whose judgement is stale, redrawn or not, and prints each route's verdict in the run's log (the verdicts otherwise stay on the runner host). Nothing new is refused: an update that redraws nothing still lands as before. Consumer must change: regenerate `.template-parity.json`.

Need: Renovate's `docker:pinDigests` bumps of the `@sha256:<64 hex>` pins on a stamped app's Dockerfile failed the parity gate on every commit until the app carried an exception (a household app's report). `template-parity.py` (and the manifest tool, which shares its `digest`) now hash each file with every `@sha256:<64 hex>` pin blanked, so a digest bump is parity-neutral and a change to the image tag still is not. An app with a manifest written before this passes unchanged: a file matching its stamped raw hash is accepted. Tested in `tests/migrations/test_parity_derivation.py`. Consumer must change: regenerate `.template-parity.json`, then drop any parity exception held for the Dockerfile's digests.

Need: the household PII gate read the parity manifest's 64-character hex digests as mobile numbers (consumer: app-factory#266). `tools/template-parity-manifest.py` now writes each `files` digest as 43-character unpadded base64url of the same sha256, which holds no run of ten digits in practice; the stamped app's `template-parity.py` reads both encodings, so an app with a hex manifest still passes until it regenerates. Tested in `tests/migrations/test_parity_derivation.py`. Consumer must change: every app regenerates `.template-parity.json`; once it has, the app drops any `.pii-patterns.json` skip for the manifest.

The container healthcheck proves the app's process and engine, never its database: every stamped app's compose probes the new open route `GET /api/system/live` and requires a 200, never following a redirect. It answers 503 when this worker's chores supervisor (`app.state.chores_supervisor`, set by `main.py`'s `_chores_lifespan`) was cancelled or raised outside its tick loop (which catches and logs a failed tick, so a wedged supervisor stays 200) while the app was not shutting down, and when any check in the optional `app_hooks.LIVE_CHECKS` returns False or raises (a check runs on the event loop, so it must not block, touch the database or the network); a supervisor that returned (a dev backend or an app declaring no chores schedules nothing) is a 200, so an app with no chores and no `LIVE_CHECKS` gets a process-only probe. The state is per worker, and Docker reaches a random one. It opens no database session, so a database outage restarts nothing; `/api/system/health` stays the readiness check. The `healthcheck_path` answer is removed, and with it the compose template's `/openapi.json` special case. Need: a static `/openapi.json` answered 200 for 42 hours while a stamped app's engine was dead (radar-hooves/app-factory#258, from the 13/12 review of #248; consumer: every stamped web app).

Consumer must change: regenerate `.template-parity.json` (compose, the system router, schemas, `main.py`, `app_hooks.py` docstring and the generated `schema.d.ts` changed; regenerate the types with `cd frontend && pnpm generate:api`), and drop `healthcheck_path` from `.copier-answers.yml` (copier ignores a stale answer, so nothing breaks if it stays). An app that wrote its own `/api/system/live` route renames it first.

Need: two behaviours a household app's own suite pinned before it was stamped (consumer: that app, app-factory#227). A miss whose last path segment carries a dot (`/robots.txt`, `/favicon-16.png`, a stale `/elements.js`) is a 404, no longer the SPA shell with a 200, so a client asking for a missing asset fails loudly; a deep link without a dot in its last segment still gets the shell. `cors_origins_list` strips a trailing `/` from each origin, since a browser's Origin header never carries one. Consumer must change: take the factory release with `copier update` and regenerate `.template-parity.json`.

Need: an app whose backend package is also a published wheel carries its public API in its package root (consumer: a household app whose wheel is imported from the package root). `backend/src/{package}/__init__.py` is on `_skip_if_exists`: stamped empty, then the app's own, never overwritten by an update. Publishing the wheel is already the root `pyproject.toml`'s `[tool.change] publish = "wheels"`. Consumer must change: regenerate `.template-parity.json` (the file is now app-owned).

The desktop skeleton declares `engines.node >=24` in `package.json`, as the web template does: a desktop app's frontend tests fail on Node 22, and the floor never reached it. Need: a collaborator's clean-machine clone-to-commit, desktop side (radar-hooves/app-factory#263; consumer: a desktop app whose frontend tests fail on Node 22). Consumer must change: regenerate `.template-parity.json` (`package.json` changed).

A deploy that recreates an app's container no longer blocks its chores until Postgres notices the dead connection. A killed container's network namespace vanishes without a FIN, so the server kept its two chore lock sessions (and their advisory locks) until TCP keepalive gave up, about two hours on the defaults, and `chores run` answered "already running" meanwhile. The runner now sets `tcp_keepalives_idle=10`, `_interval=10`, `_count=3` on both lock sessions before locking, so Postgres drops a dead holder in about 40 s and the next tick settles the orphaned run; a live holder is unaffected, so no two processes run one chore. Tested in `test_chores.py` (skipped on a Unix-socket server, where keepalive does not apply). Need: an app on the chores slice, in production, 19/12/2026. Consumer must change: nothing; take the next factory tag and refresh `.template-parity.json` (`runner.py` changed).

The template no longer depends on `redactyl-core`: `feedback/service.py` imports `make_redactor` from `api_common.redaction`, `backend/pyproject.toml` drops the requirement and its index source, and the `api-common` floor is `>=2026.12.19060842`, the first release carrying that module. The factory's own root pin and lock entry go with it. Need: the redactyl-core retirement (consumer: the household's closing-week orchestrator); api-common now holds the matcher. Consumer must change: nothing beyond taking the next tag; the update re-stamps both files and refreshes `.template-parity.json`.

The layout gate asks its primary judge again when the route is busy, before it goes to the fallback. A 429, a 5xx or a timeout from `gpt/sol` is retried up to three times with jittered backoff (the reply's `Retry-After` when sent); only then is the sample `Unavailable` and sent to agy. A reply that parses to a verdict is never asked again, and the prompt, verdict rule and record format are unchanged. Need: a consumer's closing-week orchestrator: two factory-update branch runs in one evening failed with "the judge did not answer every sample" after one 429 from a route three apps' keys share, with the fallback's seat spent for the week. Tested in `tests/layout-gate/rule.test.mjs`.

Consumer must change: nothing; an app takes it with its next factory update.

A main run no longer repeats a job a green run already did on the same tree (consumer: the household's orchestrator, on the operator's complaint of 19/12/2026 that agents wait on CI; measured 16-19/12: `precommit` re-ran 309 min across two repos, 117 and 94 of them on a tree a gate or branch run had passed; `factory-selftest` re-ran 27 min at a commit its dispatch had passed). `tested()` moved to `lib.sh` and takes a workflow and labels: `test <member>` as before, and any other job (`precommit`), answered only by a green non-pull-request run on a tree identical to this one. `plan.sh` asks for `precommit` on a push or a branch dispatch (never a main dispatch, which checks every file) and outputs `precommit_reused`; `change.yaml`'s `precommit` job skips on it. `factory-selftest.yaml` gains a `reuse` job (`reuse.sh`, the same lookup) and its render-and-test job skips on a tree a green push or dispatch passed; a pull request never skips. A lookup that fails runs the job. Not changed: a commit touching only docs or `HANDOFF.html` already plans no test leg for a single-root member (two `docs(handoff)` pushes to a command-member repo ran 40 s; its 29-minute runs carried a Nix change a cancelled run never tested), and `[tool.change] skip`/`IGNORED` already express paths a member does not read. Tested in `plan_test.py`. Consumer must change: nothing; the pipeline reaches every caller at `@main`.

The change pipeline runs a pnpm member's leg on runners labelled `self-hosted, household, linux, judge` when the member carries the layout gate (`scripts/check-layout-gate.mjs`) and its change is a factory update (`.copier-answers.yml`'s `_commit` moved since the leg's base, the gate's own test and the only change it judges in CI); any other leg names no runner. The gate's judge (`gpt/sol`) is served by only some runner hosts' gateways; a gated update leg that landed on one without it recorded no verdicts and went red. The main run after an update's merge measures from the same base and reads the stored verdict on the same runner class. A member's `package.json` `change` key is now read whole, as pyproject's `[tool.change]` is, so a member that names `test_on` keeps its runners. Need: a stamped app's factory update went red this way twice.

Consumer must change: an app whose own runners cannot judge declares them in `frontend/package.json`, `"change": {"test_on": [labels]}`, or its factory-update legs queue for a `judge` runner it does not have; no other app changes.

The household commit gates key on `/etc/household/dev-homes.json`, as master's pre-commit template gives them: on a household host the gate runs and a missing command fails the commit; on any other machine it prints "this machine is not a household host, so this gate did not run" and passes. This replaces the `command -v` wrapper in the web template and the desktop skeleton, and the factory's own config carries the same entries plus the public-names pair. `rules-fence` (and `rules-fence-msg`) has its own off-estate line that refuses a staged path under `.claude/`, `rules-library/`, `docs/master/governance/` or an operator's `home/claude/CLAUDE.md`, and any path in the new `fence_paths` answer (comma-separated repo paths, default empty; an app lists its constitutional files there, e.g. `backend/src/pkg/adjudication.py,backend/src/pkg/simulation.py`). `template-parity` stays unwrapped: it runs the stamped stdlib-only script on every machine. The README's Contributing line says what a collaborator's machine sees. Need: the collaborator-friction work, cut 2 (constitutional item 3, ratified 18/12/2026).

Consumer must change: take the update and refresh `.template-parity.json` (the pre-commit config and README text changed), then run `pre-commit install` once more; an app with constitutional files answers `fence_paths`.

A collaborator on a machine the household has not provisioned can clone a stamped app, commit and run its tests from the README. The `template-parity` gate is the factory's own check, stamped into the app as `.github/template-parity.py` (stdlib only; it reads `.template-parity.json`, the app's `.canonical-exceptions` and nothing else, and deletes the exception lines that have settled), so it runs on every machine with no `household-precommit-template-parity` on PATH and no factory checkout; copier's `_tasks` write the manifest with `tools/template-parity-manifest.py`, run from the clone copier made, where they called the same PATH command; the `python3.15` pre-commit pin is gone (the web stamp now matches the desktop skeleton), so hooks build under the Python that runs pre-commit; `frontend/package.json` declares `engines.node >=24` (Node 22 fails vitest); the README names uv, Node 24, the separate `backend/` uv project, the private index login and a Contributing section. The PII gate and the index login are unchanged. Need: master-project, for its collaborator-friction run (radar-hooves/app-factory#263).

Consumer must change: take the update and refresh `.template-parity.json` (the pre-commit config, README, `.github/template-parity.py` and frontend `package.json` changed; the new hook runs `language: python`, so `pre-commit install` once more); `README.md` is app-owned, so each app copies the new Installation and Contributing text by hand (the sweep does it for casefile and bragi).

The change planner ships an image member when a path its Dockerfile copies or bind-mounts from a declared `[tool.change] context` moves, not only when the member's own files do: a moved path outside the member that a COPY, ADD or context bind mount takes ships the image (reason `image takes <path>`), and the image's deploy waits on the test leg of every member those sources hold (`carried_by`). The rule excludes a path that is under its owner's `tests/`, an ignored path unless a source names it, and a lock, pin or project file that a lock directory or the toolchain pins own, since the image's own lock export already answers those. A member image with no `context` plans as before. Need: supacrawl, via mcp-servers, whose `supacrawl-mcp` and `redactyl-mcp` images install `mcp-common` from source and never redeployed on an `mcp-common` fix.

Consumer must change: nothing; the planner runs from `main` through the `change.yaml` caller.

A web app can send a model one task and get a validated pydantic instance back. The new `calls_models` answer (default false, so no app changes) stamps `<model_module>.py` with `structured(task, Schema, model=alias, images=…)`, an `llm` settings section (`<APP>_LLM_GATEWAY_URL`, the gateway's OpenAI-compatible base ending `/v1`, and a vended `<project>-gateway` key, vended only while a URL is set), `tests/test_llm.py` and the `openai` dependency; false stamps none of them. The call is the `openai` SDK's own `chat.completions.parse` with a strict json_schema and images as base64 `image_url` parts: no wrapper, no repair loop. Need: supacrawl, via master-project. Design: `docs/design/llm-calls.md`.

Consumer must change: nothing. An app with a model module of its own keeps answering false until it converges; one that answers true takes the update and refreshes `.template-parity.json`, and answers a `model_module` with no dot.

A page in a `(bare)` route group (`src/routes/records/(bare)/workshop/`) is a page that draws no app shell by design, and both gates now honour it. The layout gate names such routes from the file tree (`LAYOUT_GATE_BARE`) and no longer reports "no shell" for them, still judging the pictures; `check-ui-drift.mjs` skips rules 1 (vendored-copy by name) and 2 (own title) for files under a `(bare)` group, since the page names itself and its components are its own. The group is invisible in the URL, so no route changes (consumer: caspo, poodle64/caspo#326, whose ID26 workshop page the 17/12 major-upgrade run found refused by both gates).

Consumer must change: take the update and refresh `.template-parity.json` (two factory files changed); an app with a shell-less page `git mv`s its directory into a `(bare)` group (caspo: `frontend/src/routes/records/id26/workshop` to `.../id26/(bare)/workshop`), then drops any baseline entry or renamed file it carried to get past the drift gate.

A desktop stamp runs the template-parity gate a web stamp runs: `skeletons/desktop/.pre-commit-config.yaml` gains the `template-parity` hook, and the `_tasks` entry that regenerates `.template-parity.json` on every stamp and update now covers `desktop` as well as `web`. The gate already read a desktop stamp (its `skeleton` answer picks `skeletons/desktop/`), so a commit editing a skeleton-owned file is refused, where before nothing checked a desktop app (consumer: radar-hooves/app-factory#260, the 13/12 review's F9).

Consumer must change: thoth and bragi take the Copier update (it adds the hook to `.pre-commit-config.yaml`, then regenerates `.template-parity.json`), run `pre-commit install`, and record any file they have edited in a skeleton-owned path in `.canonical-exceptions` or revert it.

A stamped app runs the colour-surface gate from `@poodle64/ui`'s `ds-check-colour-surface` bin, and the template's own 179-line `frontend/scripts/check-colour-surface.mjs` is gone; `lint:colour` and the `colour-surface` pre-commit hook call the bin. The two copies held the same checks and refusals; the bin differs only in taking the app root from the working directory or `--entry`, and in resolving Tailwind from the app (consumer: app-factory#259, the 13/12 review's F22).

Consumer must change: delete `frontend/scripts/check-colour-surface.mjs` on the update and refresh `.template-parity.json`.

`config/vend.py` gains `vended_user_agent(envelope, credential)`, which reads `material.extras.user_agent` from the session envelope `vend_envelope` returns and raises `VendError` when the broker vended none, never defaulting it (consumer: godswood, app-factory#99, app-factory#239). With `relay_fetch` (v2026.12.29) this was the last difference in godswood's `vend.py`.

Consumer must change: godswood drops its `config/vend.py` parity exception on the update.

Need: `/settings` and `/settings/members` stop judging fix on `colour-and-icons` (radar-hooves/app-factory#231; consumer: core-memory, whose record at v2026.12.28 held both at fix: grey owner badge, plain-text Leave and Rename, no row marks, no section icons). The members surface (`workspace-members.svelte`) uses the kit's existing tones and icons, no kit change: an owner's badge is `StatusBadge` primary and a pending row's chip warning, a row leads with a crown (owner) or a person, Leave and Remove are `destructive` buttons, and the aside's panels carry icons. Test ids are unchanged. The judge could not be run on this change (gpt/sol is not on the dispatching key and the agy fallback's quota resets in 85 hours), so the verdict is unproven: re-judge `pnpm layout-gate /settings /settings/members`. Consumer must change: `copier update` and regenerate `.template-parity.json` (a stamped file changed), then re-judge both routes and commit `.layout-gate-record.json`.

On an ultrawide window a tool page's aside keeps about a 70/30 split with the content (`--ds-page-aside-tool` max 36rem, was 28rem), so a layout judge no longer refuses a narrow strip and no app sets the token per page (consumer: godswood#970/#1008, app-factory#251).

Consumer must change: take `@poodle64/ui` 2026.12.22 or newer, update the stamp and lockfile and refresh `.template-parity.json`; the layout record re-judges affected tool pages on update.

An app that omits `users` no longer owes the dashboards slice's MCP dispatcher and tests: `slices.yaml` maps `mcp/dispatchers/dashboards.py` (which imports `api.users`), `tests/test_dashboard_components.py` and `tests/test_dashboards_api.py` to `users`, so the parity gate counts them conforming when absent (consumer: portcullis, radar-hooves/portcullis#421, app-factory#255). The render is unchanged.

Consumer must change: nothing; `mcp/server.py` still imports the dispatcher, so an app that omits `users` and keeps the factory's `server.py` still needs its own composition there.

The layout gate keys a route on the files it renders when an app declares extra SvelteKit aliases: `layout-gate.mjs` reads the `$name: 'src/...'` entries of `kit.alias` from `vite.config.ts` or `svelte.config.js` and follows them as it follows `$lib`, where before any alias but `$lib` made every route's key the whole drawn tree and one page edit demanded every recorded route be re-judged (consumer: pebblestone, radar-hooves/app-factory#257; `/safety/equipment` was 416 of 416 files, 54 with the aliases read). An app declaring no extra alias keys exactly as before.

Consumer must change: take the Copier update and refresh `.template-parity.json`; an app carrying its own alias reader in `layout-gate.mjs` drops it.

A branch dispatch of the change pipeline, foreman's landing gate, now tests its members whole, its legs named `test <member>`, so main's run at the same commit skips them instead of testing again (consumer: master-project, radar-hooves/app-factory#256; measured on portcullis, where main's `test` re-ran 8 to 11 minutes on a commit its branch had passed). The dispatch still ships nothing and runs no repo suite, which main's run alone runs; a pull request's run still checks. `plan.sh` plans the dispatch without `--fast` and clears `repo_suites`; `tested()` no longer takes a pull request's run as evidence, since its legs test the merge ref, not the head it reports. A Gradle member, and a library's leg and sweep, now test whole on the dispatch; main still re-runs a library's.

Consumer must change: nothing; the pipeline reaches every caller at `@main`.

The layout gate no longer refuses an app's change for a route already at `fix` in the base's record, whether judged or recorded from browser failures alone (no judge), when it judges `fix` again: it stands as the backlog's. A route that shipped in the base, or is new, and now judges `fix` still refuses (consumer: pebblestone, `/projects/LG01/budgets/1#install-hours`).

Consumer must change: take the Copier update and refresh `.template-parity.json`.

The layout measure no longer reads a wrapped flex row or grid as stacked short sections: cells that wrap beside each other by design (a DataTable toolbar's search box and chips, a page header's actions) are not a column, so `pnpm layout-gate` stops refusing pages for them while block-flow and flex-column stacks are still judged (consumer: pebblestone, `/projects/LG01/budgets/1`).

Consumer must change: take the Copier update and refresh `.template-parity.json`.

The shared rate-limit proof no longer answers 200 for every route once `frontend/build` exists: its worker builds the app without the SPA mount, whose catch-all shadowed the test routes (consumer: pebblestone, the factory self-test on main).

Consumer must change: take the Copier update and refresh `.template-parity.json`.

A route that redirects to another page no longer holds the change pipeline red. `pnpm layout-gate` records it as `verdict: redirect` with where it lands (`to`), judged for nothing, and the checker lets it stand; a route whose redirect is its only failure is the case, any other failure stays a `fix`. A redirecting route reports only the redirect, not the target page's layout findings. `pnpm layout-gate --prune` drops record entries for routes no page matches (consumer: pebblestone, app-factory#250 follow-up).

Consumer must change: take the Copier update and refresh `.template-parity.json`; re-run `pnpm layout-gate <each route that redirects>` (no judge is asked) and `pnpm layout-gate --prune`, and commit `.layout-gate-record.json`.

A page with a pane beside an aside no longer overflows its frame at any width, and the pane stays flush against the rail (consumer: godswood, radar-hooves/master-project#567).

Consumer must change: take `@poodle64/ui` 2026.12.20 or newer, update the stamp and lockfile and refresh `.template-parity.json`.

On an ultrawide window a tool page's content stops at 84rem and its aside stands against it, the pair centred, so a short page reads as one region and no app needs a width wrapper (consumer: portcullis, radar-hooves/master-project#567).

Consumer must change: take `@poodle64/ui` 2026.12.19 or newer, update the stamp and lockfile and refresh `.template-parity.json`.

The stamped Python type check runs in the change pipeline. The duplicate local mypy hook is removed. Lint, formatting, PII and parity still run on commit (consumer: master-project, #181 and radar-hooves/master-project#543).

Consumer must change: take the Copier update and refresh `.template-parity.json`.

RecordList keeps row actions on phones, condenses flags and scrolls to columns wider than the card. Table filters wrap within the viewport (consumers: godswood and wordhoard, #241).

Consumer must change: take `@poodle64/ui` 2026.12.18 or newer and refresh the lockfile and template parity. Use the column’s `actions` snippet for buttons needed on phones.

The phone shell keeps its primary action and last two breadcrumbs visible, wraps controls and keeps toasts clear of the header (consumers: godswood and eight, #240).

Consumer must change: take `@poodle64/ui` 2026.12.17 or newer, update the stamp and lockfile, remove the local breadcrumb override and refresh `.template-parity.json`.

The stamped navigation mock handles Superforms’ `invalidateAll` on a successful save (consumer: godswood, #85).

Consumer must change: update with Copier, refresh `.template-parity.json` and remove any `invalidateAll: false` used only to work around the mock.

The layout gate measures clipped or capped text and short sections at each viewport. Page ownership ignores snippet contents and still checks conditional page roots (consumers: eight and godswood, #243 and #85).

Consumer must change: take the Copier update, refresh `.template-parity.json` and run the layout gate on the affected routes.

MCP callers receive the public error code, message and permitted details. Person-gate tests check the app’s listed tools while allowing apps to grade machines independently (consumer: library, #245).

Consumer must change: take the Copier update and refresh `.template-parity.json`. Library can drop its person-gate test exception after checking its Registry policy.

A cancelled request no longer strands a chore. A second lock session protects each active run against one lost connection, and a changed failure raises a fresh alert. Fresh stamps omit the API types for omitted routes (consumer: master-project, #238).

Consumer must change: allow two database connections per concurrent chore in addition to its own work. Update with Copier, regenerate frontend types against the app and refresh `.template-parity.json`.

The app's SlowAPI limits use one PostgreSQL counter per bucket across every worker (consumer: godswood, radar-hooves/master-project#540). A counter write failure returns 503 with `Retry-After`; the health endpoint checks database availability independently.

Consumer must change: take the Copier update, regenerate `.template-parity.json`, and apply the factory migration with `alembic upgrade heads` before serving the updated code. Standard container startup runs the migration. No new service or setting is needed. Remove `<APP>_RATE_LIMIT_STORAGE_URI` if present.

Workspace creation, renaming and invitations use Superforms and the kit's accessible form fields. The feedback report, answer note and conversation rename use the same pattern, with field-level server errors shown beside their inputs (consumer: master-project, radar-hooves/master-project#567). The standalone browser harness resolves Superforms through the kit's SvelteKit test stubs.

Consumer must change: `copier update` and take `@poodle64/ui` 2026.12.16 and `@poodle64/librarian` 2026.12.1 where installed. Add any missing frontend dependencies from `formsnap ^2.1.0`, `sveltekit-superforms ^3.1.0` and `zod ^4.6.7`. Commit the refreshed frontend lockfile and regenerated `.template-parity.json` with the stamp.

`@poodle64/ui` 2026.12.15 fits phone dashboard cards to their content (consumer: godswood Spending, radar-hooves/app-factory#253). Consumer must change: declare `phoneHeights` in pixels for charts and other cards that fill their container.

Need: a page people arrange themselves from an app's own components, which an agent can also lay out with them (consumer: godswood, Spending, godswood#1027; the operator's ruling of 14/12/2026 on radar-hooves/app-factory#253: "do the best quality job we can once so that we never have to think about it again"). `app-slices` gains `dashboards` (design: `docs/design/dashboards.md`): one row per person's dashboard, its layout one JSONB document with a `version`; a stale save is a 409 carrying the current copy, and `GET /api/dashboards/{id}` answers 304 on an unchanged ETag. An app declares components and presets in `api/<domain>/dashboards.py` (`declare_component`, `declare_preset`); a person's first visit clones the surface's default preset; an undeclared surface is a 404. The template mounts the router at `/api/dashboards`, seeds the `dashboards` table (`9d4b7e1a2c58`, on the factory branch), exempts it as personal-subject, stamps `frontend/src/lib/dashboard-components.ts` (the app's key-to-card map, kept on update) and `test_dashboard_components.py` (fails a declared key with no card), and registers one `dashboards` MCP tool, acting for the person behind the exchanged token, only when the app declares a component, so an app without dashboards keeps its tool count. The grid is `@poodle64/ui/dashboard` 2026.12.14. Consumer must change: `copier update`, `alembic upgrade head`, regenerate `.template-parity.json`; nothing else until an app declares a component.

The scratch app's generated TypeScript schema includes the dashboard routes. Apps using the typed client for dashboards regenerate their own schema with `pnpm generate:api` against their updated backend.

Need: a stamped app's shared database engine never writes SQL or its bound parameters to the log, whatever its debug setting (consumer: yggdrasil, radar-hooves/yggdrasil#526; godswood's dev server logged 3,000 to 13,000 `sqlalchemy.engine.Engine` lines per 2 hours into Loki, eight 11k to 29k a day). `db/session.py` passed `echo=settings.debug`, and a source checkout defaults debug on. It is now `echo=False`; `test_database_settings.py` fails on the old line. Consumer must change: `copier update`, regenerate `.template-parity.json`; an app drops its per-script `get_engine().echo = False` patches (godswood: `scripts/budget/import_plan.py`, `api/fat_controller/migration/rescan.py`, the comment in `mcp/__main__.py`). Eight already carries the line.

Need: the pipeline's final verdict job reports the run's result however wide the plan is (consumer: api-clients' Python 3.15 move, 117 members, whose runs passed 17 legs and failed only `change / change` with "Argument list too long"; radar-hooves/master-project#538). The step passed every needed job's whole outputs as one environment string, past the kernel's per-string exec limit. It now judges `toJSON(needs.*.result)`, an array of short strings filled from `needs:` itself, so every leg is covered by construction, and prints each leg's result by name for the log; a leg absent from the named variables goes unlabelled, never unjudged. Consumer must change: nothing.

Need: the precommit leg finishes on a change that touches every member of a large repo (consumer: api-clients' Python 3.15 move, 117 pyprojects, whose run 49175808317 passed every test leg and was cancelled at 30 minutes mid-hooks; radar-hooves/master-project#538). The leg's limit is 60 minutes, as the lighter test legs'; the whole `pre-commit run --all-files` passed locally. A hang is still caught, an hour on. The slow hook is the consumer's own (client floors resolved one `uv pip compile` each), not the factory's. Consumer must change: nothing.

Need: an image build mounts a secret whose value sits in an environment variable of the deploy job (consumer: mcp-servers' supacrawl image, whose `camoufox fetch` hit the shared anonymous GitHub limit; radar-hooves/master-project#538). A `[tool.change] secrets` entry written `"env:GH_TOKEN"` names a variable holding the value itself, not a file path: `image.sh` masks it in Actions logs and gives BuildKit `--secret id=<id>,env=GH_TOKEN`, so a Dockerfile reads it with `RUN --mount=type=secret,id=github_token,env=GITHUB_TOKEN`. The deploy step now sets `GH_TOKEN: ${{ github.token }}`. A plain `"NAME"` entry stays a file path, netrc and npmrc unchanged. Tested in `plan_test.py`. Consumer must change: nothing; a member declares `secrets = { github_token = "env:GH_TOKEN" }`.

Need: an app's own settings page, judged ship on v2026.12.24, does not regress on v2026.12.28 (consumers: two stamped apps; app-factory#231). Cause: the frame's two-column flow of settings rows took a two-row profile across the ultrawide, and an app block's `max-w-none` or an app's `:root` retune of `--ds-page-panel` overrode the panel measure. `@poodle64/ui` 2026.12.23: the measure binds whatever the app sets, and rows flow into columns only from six. Proven on a fresh stamp carrying an app-owned `/settings/integrations` shaped like a stamped app's (`max-w-none` list beside a detail pane) and judged by the real layout gate (gpt/sol, three samples) at 2550, 1728 and 411 px: before the change fix 3 of 3 (the detail card 1,734 px wide); after it, three full runs gave ship/fix/ship, ship/ship/ship and ship/fix/ship, no sample faulting a pane's width, the one fix an 80-character intro line. A Panel's description wraps `text-pretty`. The three smaller findings (members list at 411 px, Invite and Save labels on a muted fill) are not in this change. Consumer must change: `copier update`, take `@poodle64/ui ^2026.12.23`, regenerate `.template-parity.json`; delete a dead `max-w-none` or `--ds-page-panel` override and re-judge the routes they widened.

Need: the factory stays vanilla, so apps fall in line (radar-hooves/app-factory#248; consumer: master-project, on the operator's word of 13/12/2026: "I would rather that the app factory stays reasonably vanilla and everyone just falls in line"). Cut: `_migrations` (every app is past v2026.11.2) and `tests/migrations/test_retired_files.py` and `test_stale_vocabulary.py`; the `team_name` answer (the feedback dialog reads `project_title`; every app answered the same); the `layout_gate_viewports` answer (now the constant `2550x1410,1728x1117,411x820` in `frontend/tests/layout/viewports.ts`, which is what every app answered); the `elements` and `system` choices of `omitted_slices` (no app declared either, and `slices.yaml` loses their keys); and the `headless` answer with its conditional blocks, its `_exclude` entries and its self-test renders. No app answers `headless`; git keeps it, so a service that needs it brings it back (app-factory#134's no-database mode, stacked on it, loses its base). `healthcheck_path` stays: every app answers `/openapi.json`, so folding it into the DB-pinging health route would change every app's probe, which is the operator's call. A render with each remaining answer set is identical to the one an app stamped today gets. P01, P08 and P09 are edited to the same ruling: an answer only when a second app needs it or the operator rules it. Consumer must change: nothing. A leftover `team_name`, `layout_gate_viewports` or `headless` line in an app's `.copier-answers.yml` is ignored; master's `copier-settings.py` may drop `layout_gate_viewports` from its household values.

Need: an app layout-gates a route that carries a query string, e.g. `/spending/budget?view=review` (consumer: godswood, 14/12/2026). The gate's redirect check compared the landed pathname to the whole route, so such a route always read "redirected to" its own page. It now judges the pathname and requires each of the route's query parameters on the landed URL; a different pathname or a dropped or changed parameter is still reported. The record's route key reads the pathname alone. Consumer must change: `copier update`, regenerate `.template-parity.json`.

Need: an app layout-gates a route whose path carries a fragment, e.g. `/projects/LG01/budgets/1#install-hours` (consumer: pebblestone#932, 13/12/2026). The gate's redirect check compared the landed pathname, which never has a fragment, to the whole route, so such a route always read "redirected to" its own page. It now compares against the route without its fragment; a route without one is judged as before. Consumer must change: `copier update`, regenerate `.template-parity.json`.

Need: four small gaps in one package (radar-hooves/app-factory#239; consumers: godswood#847, portcullis, godswood#959, casefile#29). `config/vend.py` gains `relay_fetch(credential, request)`, the door to a browser-bound credential (`POST /v1/credentials/{name}/fetch`), and `_get_credential` and it share one re-attesting `_as_consumer`. `gunicorn.conf.py` reads `<APP>_LISTEN_NETWORKS` (CIDRs, default none): the interfaces in them are bound as well as the front door's, and no forwarded header is trusted from them. The three Dockerfile base images carry `@sha256` digests and `renovate.json` extends `docker:pinDigests`, so Renovate moves tag and digest together. One root `display_timezone` setting (default `Australia/Brisbane`) replaces `agent.quota_timezone`: the allowance's day and a conversation export's timestamps read it. Consumer must change: godswood drops its `parity:backend/src/godswood/config/vend.py` exception and its `FRONT_DOOR_HOST=` stop-gap where it names its networks in `<APP>_LISTEN_NETWORKS`; an app that set `<APP>_AGENT_QUOTA_TIMEZONE` sets `<APP>_DISPLAY_TIMEZONE`; every app regenerates `.template-parity.json`.

Need: a dispatched run of the factory's own `change.yaml` goes green on a clean branch (consumer: foreman's landing gate, via master-project, found 13/12/2026 on runs 49080034440 and 49068101525). Cause: the factory has no push trigger, so its newest green base was main's run of 12/10/2026, and a dispatch planned every kit as changed, then tested them on a bare runner (Python 3.14 against the kits' `>=3.15`, no `cargo`, no built `@poodle64/ui`); the kits are gated by `factory-selftest`, `kit-typescript` and `kit-rust`, with their toolchains. The planner takes `[tool.change] skip = [globs]` in the root `pyproject.toml`: members under those paths, and files there, are not planned. The factory sets `skip = ["kits/**"]`. Consumer must change: nothing.

Follow-up (main's own dispatched run, 49082927765, failed at its `repo` leg, which syncs the root uv workspace and its kits on a bare runner): the factory's skip is `["kits/**", "tests/**", "template/**"]`, and `repo.sh suites` drops any suite directory under `skip`, so `factory-selftest` alone runs the root and template tests. Consumer must change: nothing.

Need: every stamped app's commit-msg stage runs the constitutional leg of the rules fence, so a commit staging a file `strategy-constitution.md` lists (core-memory's `adjudication.py` and `simulation.py`, item 8) is refused without `[CONSTITUTIONAL]` in its subject or the two `Independent-read:` trailers (consumer: core-memory, whose 6091696 re-stamp dropped the hook added in 559bd77; found preparing Sunset Review Sitting 20, via master-project). The template and the desktop skeleton carry a `rules-fence-msg` hook, `stages: [commit-msg]`, no `files` filter, with `rules-fence`'s PATH-command entry and "not on this machine" guard. Driven on a scratch stamp with a core-memory origin: a listed file without the marker is refused, with `[CONSTITUTIONAL]` passes, an ordinary commit passes. Consumer must change: `copier update`; harmless in an app holding no listed file.

Need: a stamped app compares two versions of a screen side by side for weeks and keeps the winner, with no per-app copy of the switch (consumer: godswood, on the operator's word 13/12/2026). `@poodle64/ui` 2026.12.13 adds `@poodle64/ui/feature-flag`: `featureFlag({ key, label, options, default, owner, until })` and `FeatureFlagSwitch` for the page's `ShellControls`, kept per browser, opened by `?flag.<key>=<value>`, marked overdue past `until`. Consumer must change: nothing; an app that wants a flag takes `@poodle64/ui ^2026.12.13`.

Need: the factory's settings pages pass the layout judge at 2550, 1728 and 411 px in a stamped app, and the gate judges them as their owner sees them (radar-hooves/app-factory#231; consumers: pebblestone and core-memory, via radar-hooves/master-project#533). On v2026.12.27, judged on a fresh stamp as an admin with real-length chore runs (gpt/sol, three samples): `/settings/application` fix 3 of 3, `/settings/chores` fix 2 of 3, `/settings/colours` ship 2 of 3, `/settings` and `/settings/members` ship 3 of 3.

- `@poodle64/ui` 2026.12.12:
  - Application (`SettingsPage`) renders no heading repeating its nav label. The Settings panel leads with its icon and "N declared · M changed". A form's domain groups sit a step under the panel rather than as nested panels. Help text holds about 65 characters a line, and a number field stops at 20rem.
  - A panel page with no pane and no aside centres its content in the frame, as the column-aside pair already did (layout rule §4).
  - Colours: each readability check carries a pass or fail mark.
- Chores: the last run's note lives in the Recent runs pane, not the table, and a chore's purpose keeps at least 20rem. Each run in the pane leads with its outcome; its time and trigger are one quiet line.
- The layout gate (`playwright.layout.config.ts`, now rendered from a `.jinja`) signs in as the E2E identity plus `admin:write`, so an admin-gated page renders rather than its refusal; the E2E suite still runs without admin. A route held broken on the same pictures as its recorded fix now prints that fix's findings, where it printed a bare BROKEN line.
- Judged after the change, same stamp and judge: `/settings/application`, `/settings/chores`, `/settings/colours` and `/settings/members` ship 3 of 3, `/settings` ship 2 of 3 (the dissent: the disabled Invite button's label on its muted fill).

Consumer must change: `copier update`, take `@poodle64/ui ^2026.12.12`, regenerate `.template-parity.json`, then re-judge `pnpm layout-gate /settings /settings/members /settings/application /settings/chores /settings/colours` and commit `.layout-gate-record.json`. An app passing `title` to `SettingsPage` drops it. An app page of type `panel` with no pane and no aside now centres, so re-judge any such route recorded ship.

Need: a dev backend pointed at the app's real database must not run the scheduled chores, and the factory's own `change.yaml` must be dispatchable (consumers: core-memory, whose dev backend left three failed Memory Review runs in production's history at 02:22-02:52Z on 13/12/2026, and every factory app with chores; foreman's landing gate, which got HTTP 422 "Workflow does not have 'workflow_dispatch' trigger" on the factory's root `change.yaml`).

- `chores.supervise` returns at once when `settings.debug` is true, that is a process running from a source checkout (the production image has no `pyproject.toml` above it, so a container never falls in). Production's own process is the one scheduler; a hand run (`run_by_hand`, `/api/chores`, the `chores` tool) is unaffected. `tests/test_chores.py` covers it.
- `.github/workflows/change.yaml` takes `workflow_dispatch` with the `roll` input its stamped callers carry, so the landing gate can dispatch it on a factory branch.

Consumer must change: `copier update`, then regenerate `.template-parity.json`. An app that runs chores from a dev backend and relied on them scheduling there runs them by hand, or sets `DEBUG=false`.

Need: a branch run that gates a landing runs the tests the change reaches, in a flat-layout uv member as in a `src/` one, so a broken branch goes red before it lands (consumer: foreman, via master-project; the operator's ruling of 13/12/2026, mcp-servers#1134 D3, that foreman lands a branch only after its `change.yaml` run is green). `reaches()` took only `src/` and `tests/` as the member's code and the root member (`path ""`) never reached it, so every change in foreman and mcp-servers fell to "checks only": five deliberately broken foreman branches went green. It now takes the packages at the member's root as code too, and a uv member of a branch run that has no selection to make (a change outside its code, a lock, a migration, a composing module, a dependency's move, or no test reaching it) tests whole instead of nothing. This undoes `ae645a60`'s "checks only" for those cases, which saved the whole suite on every branch. Replaying the last commits through the planner, `--fast`, old against new: foreman (60) 52 checks-only -> 47 scoped, 5 whole; mcp-servers (40) 33 checks-only, 2 scoped -> 27 scoped, 8 whole; godswood (60) 6 checks-only -> 6 whole, 7 scoped unchanged. Consumer must change: nothing; callers read this action at `@main`, so each picks it up on its next run. A godswood-shaped app whose host puts back a red main now pays a whole-suite leg on a branch that reaches no selection.

Need: the factory's settings pages are judged ship at every width the gate renders, with no per-app change (radar-hooves/app-factory#231; consumers: every stamped app, radar-hooves/master-project#533). Ruling, the operator, 13/12/2026: an app page with too little content to fill the ultrawide with panes keeps its readable width with margin, as a document does; a page with enough content still fills the width with panes.

- The layout rule §4 says so, once: `frontend/tests/layout/layout-rule.txt`, byte for byte design-core's `references/layout.md` (master-project f9623062). Every app's judge reads it, so every verdict under it is first-time.
- `@poodle64/ui` 2026.12.11: inside an AppShell, `SettingsShell` puts its sections in the app rail under one row back to the app, not in a second column; a settings page is the rail, its content and one supporting pane (`PageAside`). A panel page whose content and column aside cannot fill the width keeps the content at its measure and centres the pair; an aside's Panel titles sit one type step under the content's. `PaletteEditor` rows are `SettingsRow`s, the live Readability is its aside, and no "Editing" heading competes with the colour groups.
- Chores: one table of the chores beside the selected chore's recent runs; on a phone it folds into a list. Members: the list beside the workspace pane (rename, an inline add-member form, invitations waiting on you); the add-member dialog is gone.
- Judged on a fresh stamp at 2550, 1728 and 411 px (gpt/sol): `/settings` ship 3 of 3, `/settings/chores` ship 3 of 3, `/settings/colours` ship 3 of 3, `/settings/members` ship on the one sample the judge answered (it draws the same page as `/settings`).

Consumer must change: `copier update`, take `@poodle64/ui ^2026.12.11`, regenerate `.template-parity.json`, then re-judge your settings routes on update (`pnpm layout-gate /settings /settings/members /settings/chores /settings/colours` and any settings page of your own) and commit `.layout-gate-record.json`. The frame moved under every settings route, so re-judge those recorded ship before it too: caspo `/settings` and `/settings/account`, eight `/settings/colours`, godswood `/settings` and `/settings/integrations`, wordhoard `/settings`, library `/settings/apps`. An app spec that opened the add-member dialog fills the inline form instead.

Need: the files slice's `Storage` exposes the Nextcloud client's CalDAV handle (consumer: godswood, radar-hooves/app-factory#232, radar-hooves/master-project#533).

- `files/storage.py`: `Storage.dav` is the bound client's CalDAV handle, beside `webdav`, under the same vended identity. `tests/test_storage.py` covers it.

Consumer must change: `copier update`, then regenerate `.template-parity.json`. godswood drops its `self.dav = client.dav` line and the `parity:` exception for `files/storage.py`.

Need: the template's own code type-checks on the floors it declares, and an app with no `github_repo` answer gets a valid `renovate.json` (consumer: pebblestone, radar-hooves/master-project#533, DiegoSeagull/pebblestone#929 on v2026.12.23).

- `api/chores/service.py` reads `ChoreState` through `.tuples().all()`, so it type-checks on SQLAlchemy 2.0.50 (the declared floor) and 2.1 alike. The floor stays: raising it to 2.1 would have broken an app's own checks (pebblestone: 75), where this change costs no app anything. `tests/template/test_chores_sqlalchemy_floor.py` renders the chores files and runs mypy at the declared floor.
- `renovate.json` extends the app's `.github/renovate-app` preset only when `github_repo` is answered; an empty answer no longer renders the invalid `local>//.github/renovate-app`. `tests/template/test_renovate_preset.py` covers both answers.

Consumer must change: `copier update`, then regenerate `.template-parity.json`. An app carrying a mypy override for the chores service drops it.

Need: the stamped chores and colours pages pass an app's UI-drift gate, and lose the layout faults a judge can fix in them (consumers: earworm, caspo, core-memory; radar-hooves/master-project#533, the v2026.12.22 sweep). earworm's drift gate failed on the five `sm:` viewport variants in `settings/chores/+page.svelte`; caspo's layout gate judged `/settings/chores` and `/settings/colours` "fix" in three samples of three.

- `settings/chores/+page.svelte`: no viewport variant (the fresh render banks 5, all in `workspaces/`, and the page adds none). Its columns and the note column gate on the page's own width (`@container`, `@xl:`); the last-run note keeps a reading measure and no longer strands "seconds."; "Run now" keeps its label on a phone.
- `@poodle64/ui` 2026.12.10 (Colours page): no repeated heading, a 46ch byline, "Shipped" hidden rather than disabled, rows that wrap under the label on a phone.
Consumer must change: `copier update`, take `@poodle64/ui ^2026.12.10`, regenerate `.template-parity.json`. Re-judge `/settings/chores` and `/settings/colours` by name and commit `.layout-gate-record.json`: `/settings/colours` is drawn by the kit, so its route key does not move on an update. An app that passes `title` to `PaletteEditor` drops it.

Need: an app that omits users, or whose MCP tool count is at its cap, takes the chores feature as a carbon copy (consumer: portcullis, radar-hooves/master-project#533). Its router imports the users slice's entitlements, the tool was its 21st, and `mcp/dispatchers/chores.py` collided with its own `dispatchers` module; it carried two `parity:` exceptions.

- `chores` joins `omitted_slices`. Omitted, the HTTP routes (`api/chores/router.py`) and the `chores` MCP tool (`mcp/dispatchers/chores.py`) leave the render, and `api/main.py`, `mcp/server.py`, `tests/test_chores.py` and the settings nav render without them; the runner, tables, alerts and the chores an app declares are unchanged. `users` omitted requires `chores` omitted (the routes gate on its entitlements). The self-test renders `[users, chores]` and runs ruff on it.

Consumer must change: portcullis adds `chores` to `omitted_slices` (`copier update --data`), deletes `api/chores/router.py` and `mcp/dispatchers/chores.py` if present, deletes its two `parity:` chores lines from `.canonical-exceptions`, and regenerates `.template-parity.json`. Any other app that omits `users` must also answer `chores`. The settings Chores page, its nav row and its shell-spec route leave with it (`sections.ts` and `sections.test.ts` become templates).

Need: no override nothing needs (consumer: master-project, radar-hooves/master-project#533). acorn 8.19.2 is past pnpm's one-day age hold, so an unlocked install no longer reaches 8.19.1, and no app locks it; the `acorn` override leaves `frontend/pnpm-workspace.yaml`.

Consumer must change: nothing but `copier update`, then regenerate `.template-parity.json`.

Need: every rendered Python file passes the app's pinned `ruff format --check` and `ruff check` (consumers: core-memory, eight, earworm, casefile; radar-hooves/master-project#533).

- `config/sections/files.py`, `tests/conftest.py` and `alembic/env.py` no longer depend on the project name's length or sort position. The self-test renders every shape at a 2- and a 20-character name and runs the format and lint checks under the ruff the rendered pre-commit config pins.

Consumer must change: nothing but `copier update`. Names past about 20 characters still render long import lines that ruff wraps.

Need: the layout gate passes in an app's CI checkout (consumer: caspo, radar-hooves/master-project#510). It read the household rule through `.claude/skills/design-core`, a symlink into master that dangles on a runner, so every change run since v2026.12.20 threw `layout gate: ... is missing`.

- The template ships the rule as `frontend/tests/layout/layout-rule.txt`, design-core's `references/layout.md` byte for byte (a `.txt`, so the docs gate and prettier leave its relative links and bytes alone; `tests/layout-gate/rule.test.mjs` holds the copy equal to the skill). The gate reads that file, so the prompt hashes in `.layout-gate-record.json` are unchanged.

Consumer must change: nothing but `copier update`; an app that vendored its own copy of the skill for this deletes it.

Need: fewer packages in every app, so one factory change bumps the fleet and CVE upkeep shrinks (consumer: master-project, radar-hooves/master-project#533, the fleet diet). Measured on fresh renders' locks (uv 0.9.30 with the kits editable; pnpm 12.16.1, `packages:` entries), default / lean (`omitted_slices=[agent, alerts, feedback, files]`): backend 127 / 121 → 126 / 120, frontend 538 / 538 → 512 / 419.

- `@poodle64/librarian` installs only with the agent slice, as agent-common does (lean −93).
- impeccable's optional `puppeteer` is ignored (`ignoredOptionalDependencies`), a second browser driver beside Playwright (−26). The craft gate's live mode, which needed it and which no app or CI ran, is gone; the static gate is unchanged.
- `mypy-baseline` goes: every app's baseline is empty, so the mypy hook is plain mypy and its exit code is the gate (−1).
- `clsx`, `tailwind-merge` and the dev group's second `httpx` go: declared, never imported (0 packages; `@poodle64/ui` carries the first two). The desktop skeleton drops the first two as well.
- A fresh stamp's `uv lock` failed on uv 0.13.7: cryptography, mypy and uvicorn mark a PyPy split, and psycopg-binary, which has no PyPy wheel, stays required there. `tool.uv.environments` names CPython.
- The craft gate exited 2 on every app carrying `app.html`'s `/api/palette/stylesheet.css` link, a stylesheet only the backend serves; it now accepts that one warning. The factory self-test runs design-craft and design-drift over its scratch app.
- `overrides` excludes acorn 8.19.1, which crashes svelte's TypeScript parser (`Cannot read properties of undefined (reading 'override')`) on svelte-sonner's Toaster and failed every component test of an unlocked install on 12/12/2026; 8.19.0 and 8.19.2 are fine.
- Kept: slowapi (3 packages; the broker's routes and Redis-capable counters, `core/security-standards.md`), testcontainers (2, dev; `stacks/python-testing.md`), gunicorn (the chores' worker path).

Consumer must change (both manifests are the app's own, so `copier update` leaves them):

- `backend/pyproject.toml`: take the template's `[tool.uv] environments`, then `uv lock`; drop `mypy-baseline`, `[tool.mypy-baseline]`, `pretty`, `color_output` and a second `httpx` in the dev group; delete `backend/mypy-baseline.txt` if the update leaves it.
- `frontend/package.json`: drop `clsx`, `tailwind-merge` and `lint:design:live`; an app omitting the agent slice (casefile, the library, portcullis) drops `@poodle64/librarian`; the library deletes `app.css`'s `@source '../node_modules/@poodle64/librarian/dist'`, and portcullis its "deliberately NOT scanned" comment. Then `pnpm install`.
- Regenerate `.template-parity.json`. A `live:` key in `.design-craft-baseline.json` (caspo) is ignored and leaves at the next `--baseline`.
- bragi (desktop): drop `lint:design:live`; the shared craft script refuses any argument but `--json` and `--baseline`.
- `frontend/pnpm-workspace.yaml`: `copier update` takes the new `acorn` override; regenerate `.template-parity.json`.

Need: a form field meets WCAG contrast on the kit's own page (consumer: godswood). The stamped frontend takes `@poodle64/ui` `^2026.12.9` and `@poodle64/design-tokens` `^2026.12.2`: field border 1.56:1 → 3.12:1 light, 2.46:1 → 4.63:1 dark; dark placeholder worst case 4.09:1 → 4.87:1. An app writing `bg-input/N` itself writes `bg-field/N`.

Need: the change pipeline's test step tests exactly what the lock installs (consumer: godswood, whose persistent runner venv kept a pocketsmith file the locked wheel lacks and failed on `api_common.sync_httpx_client` after api-common dropped it). The change action's uv syncs go through `locked_sync`: the venv is rebuilt, from uv's warm cache, whenever `uv.lock` differs from the one it was last synced to, and kept while the lock is unchanged. No consumer change.

Need: the operator edits his app's colours himself, light and dark, from the page ground to the table grid lines, seeing each change live with no deploy (consumer: godswood, via master-project). Every app gains a Colours page under "This deployment" (admin), `app_slices.palette` mounted at `/api/palette`, and `app.html`'s `ds-palette` stylesheet link, which a saved palette is applied through before first paint. The palette lives in the settings slice's tables, so there is no migration. Consumer must change: take the factory release with `copier update`, `uv lock --upgrade-package app-slices` and `pnpm up @poodle64/ui`, regenerate `schema.d.ts` (`/api/palette/` is new) and `.template-parity.json`. An app's own colours (page-local CSS variables) are declared on `:root` and `.dark` and listed in `frontend/src/lib/settings/palette.ts`; the Colours page then edits them beside the kit's.

Need N1, recurring work in an app (consumer: radar-hooves/master-project#510, the n8n retirement). **Chores**: an app declares `app_hooks.CHORES`, each a `Chore(name, run_once, period, purpose, kind, acts, autonomy)`, the no-argument `run_once` and period of trove-maintenance's runner, plus the self-management index's facts. Every web worker, and an app's own worker process through `await chores.supervise(stopping)`, joins one claim: an atomic `UPDATE chores SET next_due = now() + period … RETURNING` on the database clock picks the one process that runs each period, and a two-int session advisory lock held for the run keeps runs from overlapping and marks a run left `running` by a dead process `failed`. Every run is a `chore_runs` row (trigger, actor, start, end, outcome, and `run_once`'s returned note: what it did or why it did nothing), kept 30 days. A failed run raises `chore:<name>` through the alerts slice on the transition into failure only, and a good run clears it; a run interrupted by a shutdown does neither, and a scheduled one gives its period back so another process runs it at once. By hand: the `chores` tool on `/mcp` (`list` is the index's read, `runs`, `run`), `/api/chores` (`admin` to read, `admin:write` to run), and `/settings/chores` in "This deployment". The agent slice's per-worker `jobs.supervise()` loop is gone: its three sweeps are the factory's own chores `agent-orphans`, `agent-lessons` and `agent-retention`, run once a minute across the app instead of once a minute on every worker, and their failures now reach the bell. Migration `7c1e5a9b3d20` (factory branch) adds the two tables. `docs/design/chores.md` carries the shape and what was rejected. Consumer must change:

- Every app takes the new and changed files with `copier update`, runs `alembic upgrade heads` (the entrypoint does), and regenerates `.template-parity.json`. Every web app regenerates `schema.d.ts` (`pnpm generate:api`): copier never overwrites it, and the new page imports `ChoreRead` and calls `/api/chores/`.
- An app without the factory branch (the library, portcullis) repoints migration `7c1e5a9b3d20`'s `down_revision` at its own head.
- An app calling `jobs.supervise()` calls nothing: the chores run it.
- An app running recurring work any other way moves it into `app_hooks.CHORES` and deletes the old mechanism: godswood's leadership module and its loops, the library's cadences, eight's `market_refresh` script. A chore that runs for minutes needs `GUNICORN_MAX_REQUESTS=0`, as an agent job does.

Need: the `files` slice vends a credential name the broker accepts (consumer: radar-hooves/godswood#1005, whose enrolment portcullis refused as `godswood-nextcloud`). The broker credential is now `nextcloud-dav-{{ project_name }}`, matching the estate's per-consumer DAV entries. Consumer must change: an app that switched the slice on enrols `nextcloud-dav-<project_name>` instead of `<project_name>-nextcloud`; the slice is off by default, so no other app is touched.

Need: a pull request's targeted backend check judges only the tests it ran (consumer: poodle64/portcullis, whose `--cov-fail-under=84` in pytest addopts failed PRs #390 and #391 at 39% and 47%). The change action's scoped pytest run now passes `--cov-fail-under=0` when pytest-cov is installed; main's whole-suite run keeps the app's floor. No consumer change.

Need: a stamped app's backend test suite never files a real GitHub issue, on any host (consumer: poodle64/caspo). `tests/support/live_server.py` spawns its `uvicorn` with the app's `GITHUB_REPO` blanked (a caller's `env` still wins), where it inherited the stamp's repo and, on a host that can vend `github-feedback`, filed 20 issues per run of `test_db_session_commit_ordering.py`. A test boots the server with a token present and reads `/system/health` say filing is disabled. Production filing is unchanged. Consumer must change: take the factory release with `copier update` and regenerate `.template-parity.json`.

Need: the layout gate judges a page as the operator sees it, against the household's layout rule (consumer: poodle64/eight, master-project c342384d). The judge now gets each width cut into tiles of at most 1,072 px a side, never shrunk, plus the whole first screen for pane placement, where it got one ~2,550 px picture the model halved. The gate's own "two thirds of the width" rule is gone; the prompt carries the app's `.claude/skills/design-core/references/layout.md` verbatim and refuses to run without it. Consumer must change: take the factory release with `copier update` (the gate is a stamped file, so every app's judge-record prompt hash changes and the next run re-judges each route once) and regenerate `.template-parity.json`; the app needs the `design-core` skill linked.

Need: a stamped app whose repository is not under radar-hooves gets its own Renovate preset line and README links (consumer: poodle64/caspo). `renovate.json` extended `local>radar-hooves/<project_name>//.github/renovate-app` whatever the app's owner, so the template-parity gate failed every commit once an app moved account. It and the README's clone and issues links now read the `github_repo` answer. Consumer must change: take the factory release and regenerate `.template-parity.json`; an app outside radar-hooves keeps its corrected `renovate.json` and README links.

Need: the diagram build outputs follow the household shape (consumer: master-project, radar-hooves/master-project#522). The stamped `.gitignore` and the desktop skeleton's ignore `docs/design/*.aux|*.log|*.pdf` where they ignored `docs/diagrams/`, the folder the household shape retired. Consumer must change: take the factory release and regenerate `.template-parity.json`; an app that builds diagrams moves them to `docs/design/`.

Need: every household repo calls one auto-label workflow, whichever account owns it (consumers: poodle64/caspo, poodle64/eight, poodle64/mission-autonomy, via master-project). The reusable `auto-label-issues.yaml` moves here from the private master-project, which only same-owner repos could call; the factory is public, as the change pipeline already is. The template's caller names it. Consumer must change: take the factory release with `copier update` and regenerate `.template-parity.json`; a repo that is not stamped repoints its caller to `radar-hooves/app-factory/.github/workflows/auto-label-issues.yaml@main`.

Need: a stamped app's `docs/` keeps the household's one shape and the commit checks it (consumer: master-project, radar-hooves/master-project#522). The template's, the desktop skeleton's and the factory's own `.pre-commit-config.yaml` gain `check-docs` (`household-precommit-docs`; the stamped forms print "not on this machine" and pass where the command is absent). The factory's own `docs/` already passed. Consumer must change: take the factory release, then fix what the gate names in the app's `docs/` and regenerate `.template-parity.json`.

Need: the layout gate's judge and the shell's rule agree on where a page's title lives (consumer: godswood, radar-hooves/app-factory#171). The rule stands: the bar's trail is the page's title and a page renders no heading that repeats it. The judge's prompt said a page "opens on a short title" and judged the small bar title against the content's headings, so gpt/sol sent every godswood page to fix for it. The prompt now names the bar as the title and judges the content's headings against each other. A standing fix no longer needs the same prompt to be the backlog's (the same judge suffices), so a new rubric does not turn an app's backlog into blockers for unrelated changes. Consumer must change: take the factory release, regenerate `.template-parity.json` (the gate spec and check script), re-judge the routes the change touches on the new prompt, and remove any in-page h1 that repeats the bar's title.

Need: database queries in stamped apps appear under their request traces in Tempo (consumer: master-project, radar-hooves/master-project#522). The shared engine uses the SQLAlchemy factory wrapped by api-common 2026.12.9215542 at startup. The SQLAlchemy asyncio extra supplies greenlet for OpenTelemetry's instrumentation on SQLAlchemy 2.1. Nextcloud 2026.7.26.111 is the first release that imports against this api-common floor. Consumer must change: take the factory release with `copier update`, refresh the backend lockfile and regenerate `.template-parity.json`.

Need: on a phone a sighted reader saw no page name on a bar with a context control, and the layout gate passed it because it read the bar's whole location block, whose context control and page controls supplied text (consumer: portcullis, via master-project). The gate's `barTitle` is now the rendered text of the trail itself (`ds-shell-title`), so a hidden trail reads empty. `@poodle64/ui` 2026.12.5 puts the phone's trail on a row of its own, never hidden. Consumer must change: take the new tag and `^2026.12.5`; regenerate `.template-parity.json` (the gate spec).

Need: factory-owned code does not name a consumer’s assistant (consumer: master-project for library). Persona fixtures use a neutral name, and chat citations point to the current rule. Consumer must change: take the next factory update and regenerate `.template-parity.json`.

Need: Bragi and Thoth can add a per-user Windows installer to the existing desktop release and signed updater feed (consumer: master-project, radar-hooves/app-factory#208). The desktop skeleton adds a household Windows x64 NSIS leg, a WebView2 download bootstrapper, the Windows platform config and a default ICO. `desktop-shell` 0.4.1 selects the existing native credential backend once and declares each platform's keyring feature separately.

**Consumer must change**

- Bragi and Thoth take the Copier update, regenerate `.template-parity.json`, and pin the desktop Rust kits to the new factory release. Refresh `Cargo.lock` and the Nix `kitHash`.
- Copy the Windows row and runner selection into each app-owned release workflow. Keep the existing updater key, release assets and signing identity. Use the Windows installation steps in the app README and add the release's CHANGELOG entry.
- Bragi must resolve its Windows mpv transport and media controls. Thoth must prove Windows GPU and CPU speech backends and port its Windows input paths. See `docs/design/desktop-layer.md` for the boundaries.

Need: a workspace member published as a wheel can be published pinned, so a host installing it from the index resolves only what CI tested (consumer: yggdrasil's redactyl door, radar-hooves/yggdrasil#590; first user redactyl-proxy). The root pyproject's `[tool.change] pin = ["<member>"]` names the members: `wheel.sh` then rewrites the wheel's Requires-Dist to the member's lock closure with `==` (`--all-extras`, as `mcp.sh` and its `pin_wheel.py`), each workspace sibling pinned at the version `wheel.sh` publishes for it, and the member's own version moves with `uv.lock` and those siblings, so a changed pin never 409s. A pinned sibling in the closure dies (pin the leaf); siblings keep their ranges. A sibling publishes first through the existing `pwaits`. `plan.py` fails a `pin` naming anything but a wheel member. `plan.py` ships a pinned member whenever its stamp's inputs move: the member's own paths, a workspace sibling it depends on, or the `pin` list itself gaining it (`uv.lock` was already followed). The pinned wheel's version also moves with the root `pyproject.toml`: without it, adding a member to `pin` left its version at its directory's last commit, the pinned build 409ed against the index's unpinned one of that version, and nothing published (redactyl roll run 47963708854). Measured on a scratch workspace (core depending on six, app on core with an extra): app's wheel carried `idna==`, `six==`, `core==<core's version>`; core's kept `six>=1`. Tested in `plan_test.py`. Consumer must change: add the `pin` key.

Need: on any stamped app, a collaborator without a household machine clones, builds, commits through the hooks and opens a pull request that CI checks, and the next dependency bump breaks none of it (consumer: nephalemsec via master-project, the operator's word of 07/12/2026; walkthrough `docs/research/2026-12-07-outside-collaborator.md`). Three walls the factory owned, each met on a clean bragi clone on atlas:
- `git commit` failed ``Executable `household-precommit-pii` not found`` (and `-history`, `-rules-fence`). The five household hooks in the template's and the desktop skeleton's `.pre-commit-config.yaml` run their command where it is on PATH and otherwise print "<command> is not on this machine, so this gate did not run" and pass (pre-commit shows it with `-v`). No CI runs them: the `precommit` job stays behind `CHANGE_PRECOMMIT`, as no runner carries the household commands. `precommit.sh` finds the command anywhere in the entry, so both the wrapped and the bare form read.
- A fork's pull request planned nothing and `change` read green with every leg skipped (bragi#13). The plan now fails it and names the fix: push the branch to the repo.
- `nix build` failed ``hash mismatch in fixed-output derivation bragi-pnpm-deps.drv`` after a Renovate lockfile bump; the check that would have caught it went with `desktop-ci.yaml`. A root pnpm leg whose repo has `scripts/update-pnpm-deps-hash.sh` runs its `--check` when `flake.nix`, `flake.lock`, `package.json` or `pnpm-lock.yaml` moved since the plan's base (fetched when the shallow leg lacks it), about 71 s; a cargo leg whose repo has `scripts/update-kit-hash.sh` does the same for `kitHash` when `flake.nix`, `flake.lock` or `src-tauri/Cargo.lock` moved. `update-pnpm-deps-hash.sh` no longer reads a grep that could not run as "nothing to refresh". The hash itself stays: nixpkgs has no pnpm fetcher without one (its open `fetchPnpmCache`, NixOS/nixpkgs#531657, keeps a hash to avoid import-from-derivation), and the one lockfile-derived fetcher found, `importPnpmLock.nix`, built bragi whole but is one maintainer's, two stars and IFD. A Renovate branch refreshes the hash itself once master's Renovate runs the app's script against the host's Nix daemon (`docs/research/2026-12-07-outside-collaborator.md` names the change); proved in Renovate's own image on a bragi clone whose lock moved, 52 s.
Proved on bragi branches: run 47753661246 green (correct hash checked), run 47754304544 red at `check bragi` on the stale hash, `change` red, run 47766125529 on a moved lock with the refreshed hash; the fork path replayed by hand (`plan.sh` exits 1 with the message); the hooks committed on a PATH without the household commands, and refused a mobile number with them. Consumer must change: `copier update` and a regenerated `.template-parity.json` (the pre-commit config and the hash script); thoth deletes `.github/workflows/nix-check.yaml`, whose hash push this check and Renovate's refresh replace. The pipeline reaches every caller at `@main`: a fork pull request anywhere reads red.

Need: the stamped frontend's `@testing-library/jest-dom` range matches what the stamped apps run (consumers: casefile, library, earworm and wordhoard, master's weekly major-upgrade run, 06/12/2026; their Renovate PRs casefile#43, library#396, earworm#107 and wordhoard#9 took jest-dom 8 while the template said `^7.0.1`, an unexplained difference in every app). jest-dom 8.0.0's only change is vitest 5 support and it drops vitest below 5, which the template already requires (`^5.0.5`). `template/frontend` and the desktop skeleton take `^8.0.0`, as the kits already do. Consumer must change: nothing for an app already on ^8; otherwise `copier update` and a regenerated `.template-parity.json`.

Need: the change plan no longer ships an excluded image member as an MCP wheel (consumer: mcp-servers via yggdrasil, 05/12/2026; run 47505317640 failed at `publish redactyl-mcp` with "Unable to find lockfile at `uv.lock`", because redactyl is excluded from the root uv workspace, resolves from a root dependency group, and has a `server_config.json`, so `m.mcp` was set and `mcp.sh` could not read it as a workspace member). A member with a `[tool.change] group` is image-only: `mcp` is false, its image build and deploy are unchanged. Consumer must change: nothing.

Need: the instruction a stale-types failure prints produces a file that passes (consumer: eight, radar-hooves/eight#1136, 05/12/2026; following it rewrote 16,302 lines and failed with 154 drift items, because `--ignore-path /dev/null` overrode `.prettierignore` and made prettier reformat `schema.d.ts` into tabs and single quotes, which the test's parser does not read; the generator's output alone gave +82 lines and 3 passed). The message and docstring now say `pnpm generate:api` and no prettier step, the file being prettier-ignored by design; the parser is unchanged, as the committed form is the generator's. Consumer must change: `copier update` and a regenerated `.template-parity.json`; an app that committed a prettier-formatted `schema.d.ts` regenerates it with `pnpm generate:api` alone.

Need: a stamped app's backend import, which every pytest run, reload and schema dump pays first, costs less (consumer: master-project for godswood, radar-hooves/master-project#512, 04/12/2026; godswood's `from godswood.server import app` took 24 CPU-seconds). FastAPI 0.136 rebuilt every route at each level a router is included at (godswood: 2,610 route builds for 667 routes, 30,977 `get_dependant` calls); 0.137 keeps an included router whole, so the floor is `fastapi>=0.137.0`. `api/agent/lessons.py` imports fastmcp's client inside the one call that uses it, not at import. Measured in CPU-seconds on atlas, a pinned godswood worktree, same load, interleaved: import 15.4/18.6 before (FastAPI 0.136.3), 10.8/10.4 after (0.137.0); `app.openapi()` 4.9/5.6 before, 8.1/7.3 after, as FastAPI now resolves included routes there; the OpenAPI document byte-identical. earworm (agent slice, FastAPI 0.165): import median of five 2.66 before, 2.34 after, OpenAPI byte-identical. Consumer must change: `copier update` and a regenerated `.template-parity.json`; an app that caps FastAPI below 0.137 (godswood, for two of its own tests that read `app.routes` flat) lifts the cap and walks routes as `tests/test_route_walk.py` does.

Need: the layout gate's Gemini fallback judges again (consumer: godswood and the master orchestrator, 04/12/2026; the agy seat retired `gemini-4-argon-high` and answered "invalid model selection", so godswood's four runs 11:30-11:45 ended "judge failed: agy ERROR" with agy's reason dropped). The fallback is now `gemini-4-neon-medium`, judge label `google/neon`, the id `agy models` lists. Measured on atlas at load 60-80, one agy call at a time, the full prompt over three pictures: Neon (Medium) 80.7, 82.9, 94.4 s and ship; Neon (High) 139.3, 263.4 s, ship; Carbon (High) 511.3, 807.6 s, fix; Carbon (Low) 37.8, 33.1, 31.2 s, fix every time; Hydrogen (Medium) 42.0 s, fix. Neon (Medium) matches Argon's old 85-110 s and agrees with the primary on a clean page, so it is the pick. A failed fallback call now names agy's own error in the sample summary. Consumer must change: a `copier update`; the recorded prompt hash is unchanged, so no verdict is invalidated.

Need: a container a CI job or a lane starts sits in the cgroup slice its starter names, so attended sessions get the CPU ahead of it (consumer: yggdrasil via master-project#512; yggdrasil sets `CONTAINER_CGROUP_PARENT=github.slice` on every runner unit, foreman `batch.slice` for lanes). The one variable is `CONTAINER_CGROUP_PARENT`; unset, nothing changes. The stamped `conftest.py` passes it to the testcontainers Postgres as `cgroup_parent`. `image.sh`: buildx stores a `cgroup-parent` driver option but does not apply it under Docker's systemd cgroup driver, so with the variable set the `household` builder is a `moby/buildkit` container the script starts itself (`--cgroup-parent`, `--network host`, the same name `buildx_buildkit_household0` and state volume, the runner's `buildkitd.default.toml` mounted as its config) behind a `remote` builder. A builder whose container sits in another slice is replaced once, its cache kept, so a host converges on its next image build. Builds hold `builder-household.lock` shared; the replacing job takes it exclusive without waiting and, if a build holds it, builds on the old builder and replaces it on a later build, so no build fails to a replacement. Proved on atlas: the test Postgres in `/github.slice/docker-<id>.scope` with the variable, `/system.slice/...` without; a scratch builder created in `github.slice`, rebuilt unchanged on a second run (same container), recreated into `batch.slice` with its state volume kept. Consumer must change: nothing; the builder reaches every caller at `@main`, the conftest on `copier update` and a regenerated `.template-parity.json`.

Need: a stamped app's commit gate, run from a fresh worktree, finishes in seconds for an ordinary change and refuses everything it refused before (consumer: master-project for godswood, radar-hooves/master-project#512, the operator's "we should speed up every commit check", 04/12/2026; godswood's 13-file commit 79197c2bb took 276 s in its gate, 189 s of it mypy with a cold cache in every fresh worktree). The mypy hook keeps its cache in the clone's shared git directory (`$(git rev-parse --git-common-dir)/mypy_cache`), so every worktree of a clone shares it: mypy re-hashes a file whose path or mtime moved and reuses the entry when the content matches, and re-reports a cached module's errors, so the baseline ratchet holds. `gateway-only-models` runs `tests/test_gateway_models.py` as a script over the changed files, not pytest over the whole tree; the suite still reads every file. The eslint config ignores the generated `src/lib/api/schema.d.ts` (50k lines in godswood, 6 s of lint), which prettier already skips. Measured on that commit, fresh godswood worktrees, atlas at load 47–63 on 20 cores: whole gate 260 s before, 40.5 s after (the clone's cache already written once); in a warm worktree 65 s before, 34.4 s after. mypy 189 s to 7.4 s fresh, 5.3 s to 3.9 s warm; gateway 20 s to 0.2 s; eslint 9–16 s to 4.4 s warm. Each hook refuses the same violation before and after: a `str` returned as `int` (mypy, also when served from another worktree's cache and when two worktrees run at once), `import openai` and a `claude-…` model id (gateway), `alert()` (eslint). Consumer must change: `copier update`, regenerate `.template-parity.json`. The first commit in each clone pays one cold mypy run; eslint passed `schema.d.ts` by name prints a "File ignored" warning and passes.

Need: a change is fully tested once, and nothing waits in a queue to land (consumer: master-project, radar-hooves/master-project#511, Sitting 18 of 04/12/2026; yggdrasil's read: a lane's scoped tests, then the branch run's suite, then main's; rootstock pull-request run 47103032418 green after 5 h 43 m, its two Gradle groups queued 337 and 319 min for 4 and 6 min of work). A run that ships nothing (a pull request, a branch dispatch) now plans check legs, named `check <member>`: mypy and the uv tests its change reaches short of the whole suite (`plan.py`'s `reaches`, formerly only for a source-run image whose host puts back a red main), a pnpm member's `check` and layout gate without `test`, `cargo check` without `cargo test`, `go vet` without `go test`, a library's sweep type-checks its dependents without the contract suite; a declared `command` member runs its own check as before; no Gradle leg (any Gradle check holds a unit of its two-unit pool) and no repo suite. A source-run root image whose host does not put back a red main (caspo) goes live at landing, so its members test whole on the branch (`plan.py --whole`); `--scope` is gone. main's run is the one full test and gates every deploy and release: a check leg passes no tree on, so `tested()` never takes it for main's test. Superseding is the caller's: on main a newer run replaces the pending one and the running one finishes, and the newest diffs from the last green run, so a burst is tested by at most the run in flight and the newest. The summary job's first step is named `tested <base>..<head>` (base: the last green main run, or a pull request's merge-base), so a red main names the range holding the landing that broke it; the plan action outputs `base`. Measured on proof branches calling `proof/wt-554d0789`: rootstock, a `core/accounts` Kotlin change, 1 m 36 s green (run 47225507182, plan and summary only); eight, a council service and its client, `check eight` 332 s on mimir-test-2 (23 test files, 1,655 tests, against 3,800 whole: 516–645 s on mimir, 1,780–2,152 s on atlas, run 47218017299 the same change before), its frontend leg red on the layout gate in both. main's planning is unchanged, replayed by hand on eight; its first CI run comes after release. Tested in `plan_test.py`. Consumer must change: nothing; the pipeline reaches every caller at `@main`. foreman lands on a green branch run, which no longer runs the whole suite or any Gradle leg, and reads a red main's range from that step.

Need: a Mac runner in the org pool takes no job that needs Linux (consumer: yggdrasil via master-project, 04/12/2026: huginn's `huginn-gradle-1` and `-2` carry `household` and `gradle`, so a bare `[self-hosted, household]` job or a gradle leg can land on them; a Trivy filesystem scan did and failed on 02/12). The change pipeline's gradle legs (the `member`, `carrier`, `group` and `carrier-group` jobs) ask `[self-hosted, household, gradle, nixos]`: Roborazzi's goldens need Linux, and a macOS run compares none and passes. `security.yaml`'s Trivy filesystem scan and `kit-rust.yaml`'s Linux job (GTK and WebKitGTK in a Nix devShell) ask `nixos`, the label every NixOS unit carries bar atlas's four light ones, so those no longer take them. Left bare, because each runs on either OS: gitleaks and the household-host check in `security.yaml`, `release.yaml`, the desktop skeleton's `gate` and `publish`. `build_on` and `deploy_on` default to `light`, which no Mac carries. Consumer must change: nothing; `change.yaml` is read at `@main`, so it takes effect on merge.

Need: a branch's stale change run stops holding the queue once a newer run on that ref exists (consumer: master orchestrator, from the yggdrasil lane on the operator's full CI queue, 04/12/2026: rootstock had ten runs queued for hours, four of them superseded by a newer pending run on the same ref and cancelled by hand, because the caller cancelled in progress only on `pull_request`, so a foreman dispatch re-pushed to a lane branch waited behind its own older run). The caller's `cancel-in-progress` is now `github.ref != 'refs/heads/main'`: a pull request, a branch dispatch and a tag replace the older run in their group; main's runs, which release, queue and finish as before. A roll keeps its own group, so it is neither replaced nor replacing. The desktop skeleton's caller was a line behind (no roll group); it is now a symlink to the template's, so the two cannot drift. Proved on throwaway probe branches in this repo carrying the caller's concurrency line, dispatched through the API (main's constant swapped for a probe branch, since a probe cannot run on main): on the branch, a push run was cancelled by a dispatch, which the next dispatch cancelled; on the stand-in for main, the first run stayed queued through two dispatches, the second replacing the first as the one pending run. Consumer must change: every repo's caller `.github/workflows/change.yaml` takes the new line (`copier update` and a regenerated `.template-parity.json` in a stamped app; master's `docs/master/templates/github-workflows/change.yaml` and a byte-for-byte copy elsewhere). Read from origin main on 04/12/2026, casefile, caspo, earworm, eight, godswood, library, pebblestone, portcullis and wordhoard are a line behind and take the roll group too.

Need: a keyring-mode wheel publish uploads the password alone (consumer: yggdrasil via master-project#510; redactyl roll run 47136959187 failed 500 at devpi's LDAP bind). Under `GITHUB_ACTIONS`, `keyring_password` and `resolve_npmrc` printed `::add-mask::<secret>` into the command substitution that captured the secret, so twine sent `::add-mask::<pw>\n<pw>` and the npmrc BuildKit mounts carried the mask line, and the runner never saw the mask. Both now set a variable and echo the mask in the calling shell. The netrc keyring path and `publish-kit-python.yaml` already masked outside any capture. Tested in `plan_test.py` with `GITHUB_ACTIONS=true`. Consumer must change: nothing.

Need: the layout gate's header gives a run line that works (consumer: eight, radar-hooves/eight#1037; the old line lacked `--broker`, `--key` and `LITELLM_URL`, so it could not run on atlas). `layout-gate.spec.ts` now names the gateway URL, broker, the app's key file and gateway-key credential as placeholders. Comment only. Consumer must change: nothing; a regenerated `.template-parity.json` when it next converges.

Need: the change pipeline's publish steps and the kit publish reach their logins with no credential file on the runner (consumer: yggdrasil, radar-hooves/master-project#510; operator's ruling 03/12/2026, no login in a flat file; follows the `netrc` entry below). `image.sh`: with `CHANGE_REGISTRY_CREDENTIAL_FILE` unset it runs no `docker login`, the runner's `~/.docker/config.json` credential helper answering every push and pull; set, it logs in as before. A declared BuildKit secret whose file holds `//host/:tokenHelper=<script>` (the `npmrc` secret) is mounted as `//host/:_authToken=<what the script prints, "Bearer " dropped>`, handed over by environment, masked in Actions logs, never on disk or in argv; a helper that fails or prints nothing fails the build. `wheel.sh` and `mcp.sh`: with `CHANGE_INDEX_PASSWORD_FILE` unset, twine's password is `keyring get $CHANGE_INDEX_URL $CHANGE_INDEX_USER` (masked; a failure or empty answer fails the step; `mcp.sh` reads it before the release). `publish-kit-python.yaml` reads the index and user from the runner's `CHANGE_INDEX_URL` and `CHANGE_INDEX_USER` and the password from `keyring get`, no longer `/var/lib/devpi-ci/upload_password` (gone from atlas; its last run failed on that). Dockerfile unchanged. Tested in `plan_test.py`. Consumer must change: nothing; yggdrasil then drops the files and sets the helpers. Runners need `keyring` on PATH.

Need: CI stops paying twice for one change, and a dispatched roll is never lost (consumer: the operator via master-project, radar-hooves/master-project#510; master's read `docs/research/2026-12-04-ci-time.md`: main re-tested what a lane's branch run had passed, at least 52–72 runner-hours a week, and 17 rolls in eight weeks were displaced by a later push). `plan.sh` `tested()`: a member skips its leg on a push or dispatch when a green run of the repo's own code passed `test <member>` and the plan from that run's head to this one reaches neither it nor a workspace member it depends on, so a rebased branch re-tests only what the commits under it reach, and a library main moved under the branch re-tests its users. It replaces the exact-tree check, which it covers. The jobs are read before the plan, so an unrelated run costs one API call. The caller's concurrency group gains `-roll-<run id>` when `inputs.roll` is set, so a roll runs beside the push run and is never pending behind it; `mcp.sh` holds a host lock per server over its no-rollback check and release, as `image.sh` does, since a roll and a newer push can now release one server at once. `precommit` runs on the light pool when the plan reaches no member and no repo suite (docs, the handoff), which ran it on a test unit in mcp-servers and api-clients; a dispatch on main, which checks every file, stays on `linux`. Tested in `plan_test.py`. Proved on proof branches calling the pipeline at the lane's code: a branch-green raspap-mcp change rebased under another commit tested only that commit's member (mcp-servers run 47101132513), and so did a frontend change in godswood (run 47099830843); the same raspap change moved onto main past an `mcp-common` change re-tested raspap (run 47100513123); a docs-only push ran plan, precommit and summary on light units (api-clients run 47098939546); a roll dispatched behind a running push ran to the end through the next push (godswood run 47098087841, mcp-servers 47098392016). Replayed on mcp-servers main at eae7c07c with the real run history: 3 members tested, not 23. Consumer must change: every repo's caller `.github/workflows/change.yaml` takes the new `concurrency` line (`copier update` and a regenerated `.template-parity.json` in a stamped app; master's `docs/master/templates/github-workflows/change.yaml` and a byte-for-byte copy elsewhere). The skip and the precommit pool reach every caller at `@main` with nothing to do.

Need: an Android app that deletes a seed the skeleton stamped once keeps it deleted across `copier update` (consumer: rootstock, radar-hooves/rootstock#320; `_skip_if_exists` protects edits, not deletions, so an update re-created `*Application.kt`, `MainActivityTest.kt`, `*AppScreenshotTest.kt`). `_exclude` hides every path the Android skeleton's `_skip_if_exists` entries name (build file, manifest, `src/main/kotlin`, `src/test/kotlin`, drawables, strings, themes) unless `_copier_operation` is `copy`; a new stamp carries all of them. The parity manifest's `app_owned` still derives from `_skip_if_exists`, unchanged. Consumer must change: nothing; delete the seeds an update already re-created.

Need: the change pipeline's image build gives BuildKit its `netrc` secret with no netrc file on the runner (consumer: yggdrasil, radar-hooves/master-project#510; operator's ruling 03/12/2026, no login in a flat file). With `NETRC` unset and no `[tool.change] secrets` netrc, `image.sh` builds the netrc line at job time from `keyring get $UV_INDEX_GODSWOOD_URL $UV_INDEX_GODSWOOD_USERNAME`, masks it in Actions logs and passes it as `--secret id=netrc,env=CHANGE_NETRC_SECRET`: never on disk or in argv; a keyring failure or an empty answer fails the build. `NETRC` set, or a declared netrc secret, behaves as before. Dockerfile unchanged. Tested in `plan_test.py`. Consumer must change: nothing; runners need `keyring` on PATH, `UV_INDEX_GODSWOOD_USERNAME` and `UV_INDEX_GODSWOOD_URL`.

Need: a page opens on a title and a byline in the platform's own font, not a kicker over a headline sentence in a bundled serif ("feels very AI", "I hate the font", the Principal, 03/12/2026; consumer: eight, its `P09-decisions.md` row "How a page opens, and in what type"). `@poodle64/design-tokens` 2026.12.1 sets every face to the system stack (SF on a Mac, Menlo for code); `@poodle64/ui` 2026.12.2 makes `PageLead` a `title` and `byline` and drops the eyebrows; the template's floors move to both. Deleted: `factory_fonts` (copier), `frontend/src/lib/fonts.ts`, `frontend/src/fonts.d.ts`, the layout's `#lib/fonts.js` import and the three `@fontsource-variable` dependencies, here and in the console. The layout gate's judge reads a lead as title, byline and figures, and names a headline sentence narrating the figures, or a tracked-capitals kicker, as an AI tell; its prompt hash changes, so every route is judged afresh once. Renders of the ui harness's lead on macOS Chromium: `docs/development/screenshots/page-lead-1440-{before,after}.png`. Consumer must change: `copier update`, regenerate `.template-parity.json`; delete any `import '$lib/fonts'` in a root layout the app owns (cadmus, earworm, pebblestone) and any `@fontsource-variable/*` dependency; move `<PageLead lead eyebrow subtitle>` to `<PageLead title byline>` and `<PageHeader subtitle>` to `byline`, dropping `eyebrow`; re-run `pnpm layout-gate` on every route.

Need: a repo whose root member is an MCP server (root `server_config.json`) with a root `Dockerfile` ships its pinned wheel and rebuilds its root image on every change that ships it (consumer: mcp-servers, radar-hooves/mcp-servers#1121, browser-driver as its own repo). The root MCP member now holds the root image, so a code-only change builds it, and a first run with no base builds it too; subdirectory MCP servers hold nothing, as before. Measured on a clone of browser-driver, code-only commit: image `build` false then true; mcp-servers and foreman plans byte-identical before and after. Tested in `plan_test.py`. Consumer must change: nothing.

Need: the layout gate's judge gives a stable verdict on a multi-line headline at phone width, so a page can converge (consumer: eight, radar-hooves/eight#904, PR #1049 head 67e33a30: at 411 px /runs, /market-data and /road were each judged `fix` on a different phrase a headline's balanced wrap broke, three samples each, so no size or wording cleared them). Criterion 3 and the major-fault bullet now say a headline breaks between words wherever balanced wrapping puts it, and the break is a fault only when it strands a single word, cuts a number from its unit or counted noun, or splits a name; same prompt, three samples each at 2550, 1728 and 411 px on eight's routes, codex/sol, before then after: /market-data fix, fix, ship then ship, ship, ship; /runs fix, fix, fix then ship, ship, fix (the one fix is the real "4" then "setups" cut, which the fix owes eight's own markup, a non-breaking space); /road fix, fix, fix on "first method" then fix, fix, fix on "5" then "stages", a number cut from its noun the judge had not named before. Consumer must change: nothing; the prompt hash changes, so every record re-judges its routes once.

Need: a monorepo member with a `Dockerfile` and a `server_config.json` (mcp-servers: browser-driver, and likely redactyl and supacrawl) publishes its pinned wheel to the household index on every change that ships it, as its sibling MCP servers do, so a host following the index can install it without a checkout (consumer: yggdrasil via master-project#508, radar-hooves/mcp-servers#1115; `plan.py --roll browser-driver-mcp` gave `deploy: image`, so only the unpinned library wheel was ever on the index). `plan.py` adds a member `mcp` flag; its image deploy is unchanged, and `plan.sh` ships any `mcp` member's wheel through `mcp.sh`. `mcp.sh`: a server that is also an image and another server's library ships as its pinned wheel at the version its own release publishes, never an unpinned wheel under the same name (the index would 409 one build of the version away); a server without a `Dockerfile` used as a library still dies. Measured on a scratch workspace: the dependant's release carries the library's pinned wheel (`six==` pin, version equal to the library's own). Tested in `plan_test.py`. Consumer must change: nothing; the caller reads this action at `@main`.

Need: the layout gate names its judge by the gateway's family-first route `gpt/sol`, `codex/*` being retired (consumer: master orchestrator, radar-hooves/master-project#508; operator's naming ruling, yggdrasil#533). `layout-gate.spec.ts` `MODEL` is `gpt/sol`, same model. The record's `judge` field now reads `gpt/sol`, so a standing fix recorded by `codex/sol` counts as another judge's once: those routes are judged afresh on the next run. Consumer must change: `copier update`, regenerate `.template-parity.json`.

Need: every stamped app refuses legacy Svelte reactivity and `$app/stores` at build and in lint (consumer: master-project, radar-hooves/master-project#508, retiring its audit-governance command; `stacks/svelte-basics.md` makes runes a Must). `vite.config.ts` compiles app source with `runes: true` (`dynamicCompileOptions`, so packages in `node_modules` compile as they ship): `export let` or `$:` fails `vite build`. The eslint config restricts the `$app/stores` import, naming `$app/state`. Measured on a scratch stamp: eslint and build pass; a deliberate `$app/stores` import fails eslint, an `export let` component fails the build with `legacy_export_invalid`. `pnpm check` (svelte-check) reads no `svelte.config`, so it does not itself refuse a legacy component. Consumer must change: `copier update`, regenerate `.template-parity.json`, and move any legacy component or `$app/stores` import to runes and `$app/state`; none of the nine stamped apps has one.

Need: Docker-free seats can run backend tests against PostgreSQL 17 (consumer: eight, radar-hooves/eight#904, Principal's 02/12/2026 equal-builder ruling). Run `uv run pytest` from `backend/`. When Docker is unavailable, pytest starts a private cluster using PostgreSQL 17 from PATH or Nix. Consumer must change: take the Copier update and regenerate `.template-parity.json`.

Need: the layout gate's judge gives one stable verdict on a full-width card whose text block sits at the start edge and a figure or tile at the end edge, so a page can converge at 2550 px (consumer: eight, /rounds/21 and /rounds/22 lead cards; codex/sol on prompt f4fca20a5936 asked to cap the column, then to move the tile beside the headline, then to move it back into a right column). Criteria 5 (edges) and 6 (width) each read the same empty span as a fault in opposite directions. Criterion 5 now names that composition, each end on the card's own inset on one row, as settled and never a fault or a reason to move either. No design-board reference: one sentence in the prompt, no new input. The prompt hash changes, so every route is judged afresh once. Not yet measured against the judge: the first real run on eight's /rounds routes is the test. Consumer must change: `copier update`, regenerate `.template-parity.json`, and re-run `pnpm layout-gate` on the routes.

Need: a pull request that changes only the backend reaches the frontend leg, so the layout gate judges the redraw on the PR, not first on main (consumer: eight via foreman, radar-hooves/eight#904; PR #1047 changed `backend/src/eight/api/council/service.py` and tests, its PR run skipped the frontend leg, and main's run then failed it on `/rounds/21` and `/rounds/22`). `plan.py`: a pnpm member carrying `scripts/check-layout-gate.mjs` is tested when a path owned by another member changes, outside that member's `tests/` and the ignored paths; it ships nothing. Data a backend serves from the tree is already reached by the member's `change.reads` in `package.json`; eight declares `docs/development/rounds/*.json` and `docs/development/road.json` there. Docs prose stays ignored. Cost: eight's frontend leg ran 45 s (PR 46771695136) to 87 s (main 46754699658) of runner time, paid by each backend-touching PR. Tested in `plan_test.py`. Consumer must change: eight adds the `reads` globs; the caller `change.yaml` reads this action at `@main`.

Need: a layout-gate verdict carried from a baseline commit passes the change pipeline on main, whose depth-1 clone lacks that commit (consumer: eight, run 46754699658). `check-layout-gate.mjs` fetches each 40-hex `baseline` the record names when the clone lacks it, as it fetches `CHANGE_BASE`. Consumer must change: `copier update` and regenerate `.template-parity.json`.

Need: pixel-identical routes can carry their approval forward even when the committed pictures predate the current base, and a re-review checks only the original blocking findings (consumer: eight via foreman, radar-hooves/eight#904). Run `pnpm layout-gate <routes>` with `LAYOUT_GATE_BASELINE_URL` pointing to a separately served `CHANGE_BASE` (defaults to the merge-base with `origin/main`, or `HEAD` if unavailable). Serve both trees with the same data, identity and rendering environment. Exact picture matches at every viewport reuse the base's approval after the mechanical checks pass. A rejected review records its blocking findings for retries against the same base. `LAYOUT_GATE_REJUDGE=1` starts a full review. Consumer must change: `copier update` and regenerate `.template-parity.json`.

Need: an app can land a change to a file every route renders (its sidebar config) without first redrawing every unrelated screen the judge already marks `fix` on main (consumer: godswood via foreman, branch nav/purchases-row-spend: a two-line `navigation.ts` edit was held by nine routes at `fix` on main, judged by codex/sol). `check-layout-gate.mjs` `refusal()` required every route an app's own change touches to judge `ship`. A touched route now also lands when the base's record judged it `fix` on the same prompt by the same judge (a standing fix, as the factory-update path already reads it); a fall from `ship`, a route the base never judged, or one judged by another judge still holds the change. Tested in `tests/layout-gate/record.test.mjs`. Consumer must change: `copier update` and a regenerated `.template-parity.json`.

Need: a factory update is not held by a route whose verdict fell only because the judge changed (consumer: master-project's unattended weekly major-upgrade run; radar-hooves/casefile#46, v2026.11.67 to v2026.11.88: `/` judged `ship` by openai/sol, then `fix` by codex/sol on the same prompt `f4fca20a5936`, the page pixel-identical at 411, 1728 and 2550 px). `check-layout-gate.mjs` `refusal()` compared only `prompt`, so v2026.11.81's move of the primary judge read as a regression the update caused. A route now holds the update only when the same judge on the same prompt judged `ship` before and `fix` now; a before entry with no `judge` recorded counts as another judge. The message says "on the same prompt and judge". Tested in `tests/layout-gate/record.test.mjs`. Consumer must change: `copier update` and a regenerated `.template-parity.json`.

Need: the kits' test tooling and the fork-PR Rust job stay on supported majors (consumer: master-project's weekly major-upgrade run, radar-hooves/app-factory#108). `@testing-library/jest-dom` 8 in `@poodle64/ui` and `@poodle64/librarian` (dev only; 8 drops vitest below 5, and both kits are on vitest 5). `cachix/install-nix-action` v32 in `kit-rust.yaml`: it now installs Nix 2.36 and drops `x86_64-darwin`, but the step runs only on a fork PR's `ubuntu-latest` runner. Consumer must change: nothing.

Need: the `precommit` job checks a new branch's own changes on its first push, not every file (consumer: api-clients via foreman, radar-hooves/api-clients#409; a fresh `foreman/wt-*` push sends `before` as forty zeros, `git cat-file` failed on it and the job fell to `--all-files`, past its 30-minute limit on a mypy sweep). With no usable base (a branch's first push, a manual dispatch) `precommit.sh` now takes the merge-base with `origin/<default branch>` (`PRECOMMIT_DEFAULT`, from `github.event.repository.default_branch`); all files only when that is unknown or is HEAD itself (a run on the default branch). Measured in a scratch repo: zeros and empty base give `--from-ref <merge-base>`, an unknown default or main itself gives `--all-files`. Consumer must change: nothing.

Need: the dev proxy reaches the backend with the browser's own Host on every route (consumer: godswood, radar-hooves/godswood#987; `/elements/placed.js` answered `400 Invalid host header` through `vite dev`). A string proxy entry is Vite shorthand for `changeOrigin: true`, which rewrote Host to the backend's address. `vite.config.ts` now declares the `/elements` entry object-form and turns every string entry `app-proxy.ts` returns (`'/mcp': backendTarget`) into object-form, so an app's file stays as it is. Measured on a scratch stamp against a Host-echoing stub: `/elements/placed.js`, `/mcp` and `/api/` all saw `localhost:5197`. Consumer must change: `copier update` and regenerate `.template-parity.json`.

Need: the `precommit` job installs hook environments that download a toolchain (consumer: api-clients via foreman, radar-hooves/api-clients#409; change runs 46236429336, 46236889328 and 46237228500 died installing actionlint, a `language: golang` hook, with `CERTIFICATE_VERIFY_FAILED`). uv's managed Python finds no CA bundle on the runners (no `/etc/ssl/cert.pem`, an unhashed `/etc/ssl/certs`), so `precommit.sh` now sets `SSL_CERT_FILE` to the runner's system bundle `/etc/ssl/certs/ca-certificates.crt` unless already set: the one trust store the host maintains, no extra package. Reproduced and fixed on mimir with the actionlint hook. Consumer must change: nothing; a repo that switched `CHANGE_PRECOMMIT` off for this turns it on again.

Need: a consumer repo's own structural gates bind in CI, not only on a committer's machine (consumer: api-clients; a `--no-verify` commit, a hookless worktree or a web edit passed CI past its `tools/check_*.py` hooks). The change pipeline gains a `precommit` job, required by the aggregate `change`, running the repo's `.pre-commit-config.yaml` over the files since the push's or PR's base (all files when none) with hook environments cached in the runner's persistent `$HOME`. Off by default: a repo turns it on by setting its repository variable `CHANGE_PRECOMMIT` to `true`, so no repo goes red unannounced. Consumer must change: nothing; a repo that opts in first runs `pre-commit run --all-files` clean, and every `language: system` hook's command must exist on the runner, except a `household-*` wrapper (they exec a master-project checkout a runner lacks): `precommit.sh` skips such a hook when the command is absent and names it in the job log and summary.

Need: a stamped desktop app's Linux build runs the pinned Tauri CLI (consumer: bragi's v2026.11.2 release via master-project; `build (atlas, --bundles deb rpm)` died with `liblzma.so.5: cannot open shared object file` after `@tauri-apps/cli` 2.12.6, whose linux-x64-gnu binding adds NEEDED liblzma.so.5). The skeleton's devShell `LD_LIBRARY_PATH` replaces the runner's, so it now carries `pkgs.xz`. New test in `tests/desktop`. Consumer must change: `copier update` and regenerate `.template-parity.json`.

Need: the local image build publishes its app port only on loopback (consumer: godswood via master-project, app-factory#169). Consumer must change: take `compose.yaml` by `copier update` and regenerate `.template-parity.json`.

Need: importing feedback must not vend credentials (consumer: master-project, radar-hooves/app-factory#188). The service loads app hooks only when resolving the API prefix for a report. Consumer must change: take the update and regenerate `.template-parity.json`.

Need: an app starts additional Playwright servers (consumer: master-project, app-factory#186). Add them to the app-owned `frontend/tests/e2e/additional-web-servers.ts`; the default is empty. Consumer must change: take the updated config and new fragment with `copier update` and regenerate `.template-parity.json`.

Need: the factory self-test's backend leg stops reading a loaded runner as a hang (consumer: master-project, on godswood's report; run 45922032764 failed three `test_agent_jobs_api.py` tests with `TimeoutError` at `asyncio/timeouts.py:115` while atlas ran at load about 120 on 20 cores). The stamped test's poll bound `_POLL_TIMEOUT_SECONDS` is 60s, not 10s: it exists only to turn a real hang into a failure, each turn spawns a Python process, and a green run never waits on it. Not reproduced here (62 of 62 pass at the old 10s at load 82 to 103), so the bound is a hedge, not a proven cause. Consumer must change: a stamped app takes the test by `copier update` and regenerates `.template-parity.json`.

Need: the kit's browser gate follows the phone list that scrolls with the page (consumer: master-project, on godswood's report; kit-typescript runs 45922032690 and 45910765198 failed 2 of 1174 checks). Since `@poodle64/ui` 2026.11.26 a phone's list is no pane, so the 411px foot-fade check (list overflowing its own scroller) and the 390px end-of-list check (scrolling only the shell and the list) asserted the old layout. The foot-fade check now runs at 1728px only, and the 390px check also scrolls `.ds-page-main`, the page's scroller. Harness change only; no package release. Measured in Playwright 1.64.1 Chromium: both checks pass, the 1173 others pass bar one ledger paperclip check that CI passed (font difference in the container). Consumer must change: nothing.

Need: a ledger row's attachment paperclip stays with the end of the payee however it wraps (consumer: godswood via master-project, radar-hooves/godswood branch `foreman/wt-c6801716`; at 411px the paperclip floated beside a wrapped payee). The paperclip is now inline in the title text, joined to the last word by a non-breaking span, in both the phone and wide rows. Cost: a row with an attachment shows its whole payee instead of clamping at two lines, because a clamp would hide the paperclip with the cut words; rows without one are unchanged. Measured by the kit's own browser checks, the two new ledger checks alone (`drive.mjs` block run in Chromium 156, 411px and 1440px: the icon's centre inside the payee's last line box, 4px from its last word); `src/test/ledger.test.ts` 69 of 69. The full `drive.mjs` was not run here (no WebKit on atlas). Consumer must change: a stamped app takes `frontend/package.json` with the new `@poodle64/ui` and a regenerated `.template-parity.json`.

Need: a change to an app's icons or web manifest is not a redraw of every route (consumer: godswood via master-project, radar-hooves/godswood#879; its branch changing only `apple-touch-icon.png`, `favicon.png`, `icon-512.png` and `manifest.webmanifest` was refused at the layout gate with every route asking to be judged). `static/` counted whole as a build input that draws every route. Now `static/favicon*`, `static/apple-touch-icon*`, `static/icon-*` and any top-level `static/*.webmanifest` are not: the browser's chrome reads them and no route renders them. Every other static file still redraws every route. New test `icons and the web manifest redraw no route; any other static file still does` failed before and passes. Consumer must change: nothing; apps take the script by `copier update` and regenerate `.template-parity.json`.

Need: an app whose icon family is drawn separately for each size supplies the 16px one through the stamp (consumer: godswood, radar-hooves/godswood#879). `app.html` linked `favicon.svg` and the 32px `favicon.png` only, so a 1x tab showed the 32px scaled; an app with no single vector mark has a different 16px drawing. It now also links `favicon-16.png` (`sizes="16x16"`). The 512px icon stays the manifest's, which is the app's own file: list it there. An app that supplies `favicon.svg` is unchanged, and no file is required: a missing link is answered with the SPA shell and the browser skips it. New `tests/template/test_icon_links.py`. Consumer must change: `copier update` and regenerate `.template-parity.json`; an app drawing 16, 32, 180 and 512 separately adds `favicon-16.png` to `frontend/static/` and a 512x512 entry to its `manifest.webmanifest`.

Need: the layout gate on a branch judges only the routes the branch touched, as on main (consumer: godswood via master-project, radar-hooves/godswood#985). `ownChanges` returned a copy of the base's file map without its `read`, so every route's key was computed without its imports and every route read as touched; a branch could not land a redraw while any route was judged "fix". The map now carries a `read` that takes each file from where its blob came from. New test `branch mode keys a route by its imports, as main mode does` failed before and passes. Verdict rules unchanged. Consumer must change: nothing; apps take the script by `copier update` and regenerate `.template-parity.json`.

Need: an app runs `node scripts/check-layout-gate.mjs` by hand without changing the repository's shape (consumer: godswood via master-project, radar-hooves/godswood#958). Its `--depth=1` fetches of main and of the base wrote a shallow boundary into a full clone, shared by every worktree, so `merge-base` and `merge` then failed. It now fetches shallow only where the checkout already is (CI's), and in full otherwise. Proven in a full scratch clone: the old script left `--is-shallow-repository` true, the new reads false, same verdict. Consumer must change: nothing; apps take the script by `copier update` and regenerate `.template-parity.json`.

Need: every conditional GET the template ships answers a matching weak or strong tag with 304, as RFC 9110 §13.1.2 requires (consumer: wordhoard via master-project, radar-hooves/master-project#488). `/elements/placed.js` compared `If-None-Match` to its ETag by exact string, so a client echoing back `W/"..."`, as a hop in front of the app (the CDN edge is the candidate) does to a strong tag, never got a 304. New `etag.py` holds `etag_matches`, which compares weakly and handles a comma list and `*`; `elements.py` uses it, and `test_elements.py` and `test_etag.py` carry a `W/` tag. The SPA shell's 304 is Starlette's, which already compares weakly. Consumer must change: wordhoard deletes its own `etag.py` for the template's at its next copier update; every other app takes the file by `copier update` and regenerates `.template-parity.json`.

Need: every caller of an app's `/mcp` names its person and carries that person's entitlements on the app, so `requires()` gates it and `config/actors.yaml` stops being a per-app allow-list (consumer: godswood, radar-hooves/godswood#931, through master-project, on the operator's word of 26/11/2026). Every Claude Code session presented one shared bearer that `actors.yaml` resolved to one actor, so a second household member's session reached admin tools. `authentik/exchange.py` now gives each `<app>-exchange` provider the client-credentials grant, so a machine asks as its own Authentik identity (a person's device, a service account) with that identity's app password and gets a persona's token: this app's issuer and audience, the identity's entitlements, `client_id` the app. The `asker` mapping holds that grant to the sign-in application's policy, as the outpost holds a browser. The stamped gate already admits the token as a person; stamped code changes only in two docstrings. Proven read-only on atlas's real godswood provider (`docs/design/exchange.md` §A machine asks as itself). Consumer must change: nothing in code. An estate re-runs `authentik/exchange.py` for each app to enable the grant; each machine caller gets its own identity, app password and broker producer; an app then deletes `mcp-service` from its `actors.yaml` (the deployed copy where its stack mounts one) once every machine consumer is proven on its own identity, which refuses the shared actor.

Need: a fresh desktop stamp passes its own pre-commit (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). Its home page composed `PageHeader`, which the shared drift gate refuses (`hand-rolled-page-title`), so the first commit of a new desktop app failed. It leads with `PageLead`. Consumer must change: nothing; the page is the app's after its first stamp.

Need: a desktop release never publishes a `latest.json` that strands an installed copy, and the check reaches every app by `copier update` (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). Each build leg merges its platforms into `latest.json` in turn, so a lost write drops a platform and a rerun leg can leave a stale signature; the skeleton and Thoth published unchecked, Bragi checked its two macOS keys. Both apps also cut notes from the tag's CHANGELOG section, in two scripts. New stamped `scripts/publish-release.sh <tag> [footer]` refuses unless every signed artifact on the draft is a platform of that tag carrying its `.sig`, refuses a tag with no CHANGELOG section, and publishes with those notes, as `latest` unless a newer release already is. It passes both apps' published releases (Bragi 2026.11.1, Thoth 2026.11.7, edits recorded, not made); `tests/desktop/test_publish_release.py` holds the refusals. The docs now say Linux `.deb`/`.rpm` installs update themselves, as Bragi 2026.11.1's `latest.json` shows. Consumer must change: the publish job checks out and runs `bash scripts/publish-release.sh "$GITHUB_REF_NAME"` in place of its own notes and `gh release edit`.

Need: the factory carries no desktop machinery nothing calls (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). `.github/workflows/desktop-ci.yaml` had no caller: both apps run the change pipeline's caller, whose cargo leg builds `src-tauri`. The `linux_cargo_args` question fed only its input. Both are deleted. Consumer must change: nothing; copier drops the recorded answer.

Need: the desktop skeleton declares nothing its stamp does not use (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). It made `tauri-plugin-window-state` a direct dependency and granted the webview `window-state:default`, only so that permission resolved; `desktop-shell` registers the plugin from Rust and no stamped page calls its JavaScript. Bragi runs `desktop-shell`'s window state with neither. Both are gone from the skeleton. Consumer must change: an app whose pages never import `@tauri-apps/plugin-window-state` (Thoth) may delete the dependency and the permission.

Need: a desktop stamp's `app.html` loads only what the stamp ships (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). It was the web template's, linking `favicon.svg`, `favicon.png`, `apple-touch-icon.png`, `manifest.webmanifest`, `/elements/placed.js` and, dark-first, `/dark-seed.js`, none of which a desktop stamp had; both apps excepted the file. The desktop now has its own (title, density, and the dark-first seed, which it now stamps). New `tests/template/test_desktop.py` renders both `dark_first` answers and fails on a link to a file the stamp lacks. Consumer must change: a dark-only app (both) runs `copier update --data dark_first=true`, takes `src/app.html` and `static/dark-seed.js`, drops its `src/app.html` exception, regenerates `.template-parity.json`.

Need: a desktop app's pre-commit hooks install on the Mac it is developed on (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). The desktop skeleton pinned `python3.15`, which huginn does not have (it has 3.14), so both apps edited the stamped file: Thoth under a parity exception, Bragi without one, which fails its parity gate. The pin is gone; the one Python hook builds under the Python that runs pre-commit. Consumer must change: take `.pre-commit-config.yaml` by `copier update`, drop its `.pre-commit-config.yaml` exception, regenerate `.template-parity.json`.

Need: a fresh desktop stamp resolves current crates (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). The skeleton and the three Rust kits declared `rust-version = "1.87"`, below what they build on (the kits' let-chains need 1.88; `sysinfo` 0.39 needs 1.95), and edition 2024's resolver held 19 crates behind for it: `cargo generate-lockfile` on a stamp took `tauri-plugin-process` 2.3.1 while `package.json` floated `@tauri-apps/plugin-process` to 2.4. All four now say 1.95 and the same stamp holds none back. Consumer must change: set `rust-version = "1.95"` in `src-tauri/Cargo.toml`.

Need: a desktop app's outbound call joins the trace it was made from (consumer: Thoth and Bragi via master-project, the desktop-layer review of 26/11/2026). The `telemetry` kit's `http_client()` sent no `traceparent` (0.7.1's CHANGELOG has the cause). New test `a_request_carries_its_client_span_as_traceparent` failed before and passes. Consumer must change: move the kit pin to this release and run `scripts/update-kit-hash.sh`.

Need: a small change to a factory app is live within a few minutes of its commit, and a broken one still does not stay live (consumer: godswood via master-project, the operator's ask of 26/11/2026, "16 minutes from a commit to deployed is still outrageous"; master-project#486, #447). 12 of godswood's 16 minutes was the pre-landing run, the whole backend suite (run 45676763325: 12m01s, pytest 546 s over 10,370 tests). A run that ships nothing (a branch's, before foreman lands it) now tests only what the change reaches in the members of a root image that runs from source and whose host puts back a commit main's run turns red: its live containers carry `household.run-from-source=true` and `household.puts-back-red=true`. The plan follows each changed module's importers through the member's `src/` and `tests/`. It stops at the factory's composing modules (`main.py`, `server.py`, `app_hooks.py`, `api/main.py`, `mcp/server.py`, `db/registry.py`). It selects: the tests those importers lead to; a slice's `tests/api/<slice>/` when a module of the slice is reached; any other test that imports a composing module once the app is reached; and everything under a changed `conftest.py`. A change outside `src/` and `tests/` (a migration, the lock, `pyproject.toml`), to a composing module, or to shared test data, and any other reason the member tests (a pin, its lock, a read), runs the whole suite. The leg is named `test <member> (scoped)`, so main's own run, which skips only a `test <member>` already green on its tree, tests the member whole behind the landing. An image-shipped app keeps the whole gate, since its deploy waits on main's run anyway. Measured on godswood: replaying its last 400 backend commits, 297 get a scoped leg, at a median 45% of the whole suite's test time (a leaf slice such as gym about 20%, the fat_controller hub about 57%). By hand on atlas with this branch's `uv.sh`, back to back at load 40-68, the whole suite took 1,596 s and the scoped leg of a gym change 351 s (42 files, 842 tests). The same day's CI run of today's pipeline (45721627173) spent 884 s in pytest. A gym response field added without regenerating the frontend types passes the scoped leg and reds the whole suite on `test_schema_contract.py`, which reaches the app only through its fixture. That is the put-back's case. No CI number for a scoped leg exists yet: none runs until a host carries the label. Proved by `plan_test.py`: the selection cases, the scope only on a run that ships nothing and only with both labels, main testing a member whole after a scoped leg, and a scoped leg passing in one pytest run where the whole suite fails. Consumer must change: no app changes. The host's go-live (yggdrasil's run-from-source) must put production back to the newest commit whose main run went green when main's run goes red, and hold until a green one. Only then does the app's stack set `household.puts-back-red=true` on its container. Until a container carries it, every app's pipeline is unchanged.

Need: an app's own tests are never failed by the declared-seams guard (consumer: godswood via master-project, radar-hooves/godswood#958; v2026.11.82's guard failed about 820 `/api/...` literals in godswood's own tests, which never move the prefix). `test_declared_seams.py` now scans only the `backend/tests/` files `.template-parity.json` lists, the factory's carbon copies; an app-owned test is the app's. Consumer must change: nothing beyond regenerating `.template-parity.json`.

Need: the schema contract test passes for a current `schema.d.ts` that has computed fields or tab indentation (consumer: godswood via master-project, radar-hooves/godswood#958; its freshly generated types reported 8 false diffs, and the printed fix made the next run crash with `StopIteration`). The parser skipped `readonly` members, which is how openapi-typescript emits a Pydantic computed field, and measured block closings in spaces, so a prettier-formatted (`useTabs`) file never closed. It now reads `readonly` members and compares indentation as the file's own whitespace. New `test_tabs_and_computed_fields_are_read` builds a tab-indented file for an app with a computed field (passes) and drops the field (fails naming it); it fails on the old parser with `StopIteration`. Real drift still fails. Consumer must change: `copier update` and a regenerated `.template-parity.json`.

Need: the stamped backend tests exercise the contract an app declares, never the template's defaults (consumer: portcullis via master-project, radar-hooves/app-factory#112; an app that mounts its API elsewhere than `/api`, or closes the OpenAPI document, failed generated tests that were not about either). Every stamped test now names a path as `f"{API}/..."` from the new `tests/support/api.py` (the app's `app_hooks.API_PREFIX`, as `main.py` reads it), and reaches for `{API}/system/health` where it needs any answering endpoint, so none requires `/openapi.json`; the live-server harness probes the same route. `test_rate_limit.py` mounts its probe app at the declared prefix, and its default-key test removes any `app_hooks.rate_limit_key` first, so an app that defines the hook passes it. New `tests/test_declared_seams.py` fails on any string in `tests/` that begins `/api` or `/openapi` (`test_app_posture.py` alone names the document routes). It caught a product fault: the feedback GitHub issue body and the MCP `screenshot_url` wrote `/api/feedback/...` whatever the prefix, and now read it. The frontend chat client test already leaves the stamp with the agent slice. Consumer must change: regenerate `.template-parity.json`; an app with its own `API_PREFIX` takes the rewritten tests and has none left to edit; the guard holds only the factory-owned tests (the `backend/tests/` files `.template-parity.json` lists), so an app's own tests may keep writing `/api` literals.

Need: a Python member can say which runners its test leg runs on, as a `command` member already could (consumer: library via master-project, radar-hooves/library#347, master-project#447; library's `test library` leg took 7.7-9.3 min on mimir's runners, 12.9-18 on titan's and 14.6-21.7 on atlas's for the same tests: pytest 311 s on mimir-test-1, 1,098 s on atlas-3). The workflow already read `matrix.member.test_on` for every member; the plan emitted it for `command` members only. It now emits it for any member whose `[tool.change]` (pyproject.toml, or package.json's `change` key) sets `test_on = [labels]`, validated as a list of labels. A member that does not set it is unchanged (`self-hosted, household, linux`). A member sets `test_on` in `[tool.change]`; the labels must all be on the runner (a job lands only where every label matches). Proved by two `plan_test.py` cases on the uv-workspace fixture. Consumer must change: library adds `test_on` to its `[tool.change]`; no other app changes.

Need: a factory app's JSON log format survives a gunicorn HUP (consumer: portcullis via master-project, portcullis#237; after `kill -HUP` on atlas's broker the new worker logged plain text and Loki lost every field until a restart). Cause: on each HUP gunicorn re-runs its logging setup, and its `dictConfig` (our `logconfig_dict`, merged over gunicorn's `CONFIG_DEFAULTS`, whose root carries a console handler) replaced the root handlers `api_common.telemetry.configure()` had installed; `configure()` returns early on an unchanged key, so nothing put the JSON handler back. `gunicorn.conf.py` now sets `errorlog = None` and an incremental `logconfig_dict` (levels and propagation only, no handlers), so a HUP leaves the root handler alone and gunicorn's master messages stay JSON. New `backend/tests/test_gunicorn_hup.py` (factory-owned, so rendered for the self-test only, and self-contained so every shape runs it; proved on the default, headless, headless-lean and lean renders) runs the stamped config under a real gunicorn, sends SIGHUP, and asserts the next line is JSON (fails on the old config with the plain line, passes on the new; gunicorn 27.0.1). Consumer must change: `copier update` and a regenerated `.template-parity.json` (the change is `gunicorn.conf.py`; no test reaches a stamped app); an app that edited `gunicorn.conf.py`'s logging block (parity exception) takes the same two settings. portcullis may drop its HUP caveat from CLAUDE.md once it takes this.

Need: the layout gate's primary judge answers (consumer: master-project's orchestrator, 25/11/2026; every app's gate had fallen to Gemini 4 Argon since openai/sol's gateway rows began answering 502 under Subscription Sharing's cap, about 14:45 22/11). The primary is now `codex/sol`, the gateway's `codex exec` route on the ChatGPT plan's own windows; Argon stays the fallback when it is unavailable, and a route Argon judged still ships only unanimously. The prompt and the record's prompt hash are unchanged (the hash names the judge family, not the route), so no app's recorded verdict is invalidated. Proved on the factory's own scratch app's /settings at 2550x1410, 1728x1117 and 411x820: codex/sol ship, ship, ship (openai/sol's recorded verdict on that page: ship, ship, ship), 30.9, 38.4 and 39.7 s a sample, 24,799, 24,799 and 24,784 prompt tokens (Codex's own harness included; three pictures a sample). Consumer must change: a `copier update`; nothing else, the gateway key already reaches `codex/*`.

Need: a backend change to the API ships with a frontend typed against the old one, and every check passes (consumer: master-project, every stamped app, radar-hooves/app-factory#70). New stamped `backend/tests/test_schema_contract.py` compares the app's live `create_app().openapi()` with the committed `frontend/src/lib/api/schema.d.ts`: the paths, each path's operation ids, the component schemas and each object schema's field names; it names what differs and the regeneration command. Python only, about 4 s, no Node and no committed spec (the schema is already the committed artefact, so there is no second file to keep in step; portcullis's spec-file shape needs one per app, and a headless app has neither). Types and enum members are not compared. A second test proves a client missing a path or a field fails. A headless app does not receive it. Consumer must change: `copier update` and a regenerated `.template-parity.json`; an app whose `schema.d.ts` is already stale fails its first run and regenerates it (`pnpm generate:api`, then prettier with `--ignore-path /dev/null`). portcullis may drop its `test_openapi_contract.py` and `schema-contract.test.ts` once it takes this one, or keep them for the spec file and field types this does not cover.

Need: an app's member in a toolchain the change pipeline does not recognise runs its tests there, on a change that reaches it (consumer: earworm via master-project, radar-hooves/app-factory#160; earworm's .NET Jellyfin plugin tests never ran in CI, so `343ed56` landed untested). A member directory declares `<dir>/.github/change.toml` with `test = "<command>"` (and optionally `test_on`) beside the recognised members; the plan makes it a member named by its path, run from its directory in the repo's flake shell, shipping nothing, tested only when a change touches that directory or its declaration. Declaring one beside a recognised manifest in the same directory fails the plan. Proved by three `plan_test.py` cases on a uv-workspace repo with a `plugins/jellyfin` declaration (reached, not reached, declaration edited). Consumer must change: earworm adds `plugins/jellyfin/.github/change.toml` with `test = "nix shell nixpkgs#dotnet-sdk_10 --command dotnet test Earworm.Plugin.sln"`; no other app changes.

Need: a branch that changes no frontend is never failed by a layout record that main left stale (consumer: godswood via master-project, radar-hooves/app-factory#176; godswood#971 and #943 failed only at the gate, every test green, after merging a main whose `/spending/transactions` change landed unjudged). The gate measured from the plan's base, so main's frontend files merged into the branch read as the branch's own redraw. `check-layout-gate.mjs` now leaves out, off main, every drawn file whose content is main's tip's (`ownChanges`, one `git fetch --depth=1 origin main`); a branch that took only main's frontend is unchanged and not asked, and one that edits a file itself is judged as before. On main itself the rule is not applied, so the push run still catches a stale record where it is somebody's to fix. Proved by `tests/layout-gate/record.test.mjs`. Consumer must change: a stamped app takes `frontend/scripts/check-layout-gate.mjs` with a regenerated `.template-parity.json`.

Need: `copier update` leaves the migrations an app carries alone, with nothing for a sweep lane to delete (consumer: master-project, every stamped app's fleet sweep, radar-hooves/app-factory#175). Two causes. `d29753436024` (the deployment-environment marker) was a first-stamp seed missing from the `_exclude` seed list, so an app whose baseline already holds the table got it back; it is on the list now. `d63b309b1239` and `e1f7a3b4c5d6` are factory revisions an app carries under its own filename (`20261005_1800_…`, `20261017_2301_…`), so the update wrote a second file with the same revision id; a last `_tasks` step now removes any file, untracked by git, that shares a revision with a tracked one. Proved on a scratch clone of godswood (v2026.11.79) updated with `copier update --trust`: before, three migrations re-created; after, none (the task names the two it removed, the seed is not rendered). `tests/migrations/test_carried_migrations.py` holds the task. Consumer must change: nothing.

Need: every app's change-pipeline run shows on its summary page where the minutes of its test job go (consumer: eight and godswood via master-project, Sitting 15's efficiency review; eight's `test eight` ran 2,089 s on a code PR and 3,339 s on a push to main, with no per-step split readable). The action's `timed` helper writes one summary line per phase (`uv sync`, `mypy`, the tests, `pnpm install`, each pnpm script, the layout gate, the image build and smoke) with its wall seconds, and each pytest run adds its 30 slowest tests (`--durations=30`) in a collapsed block. Nothing that runs, its order, its output or its exit status changes; the job is not split. Proved by `plan_test.py` (the suite's summary carries both). Consumer must change: nothing; the caller `change.yaml` reads this action at `@main`.

Need: godswood's Transactions ledger, grouped by day with no ticks, starts its columns and day headings at the card's own inset, and an opened row stands apart from its neighbours (consumer: godswood, radar-hooves/godswood#958, from the operator's look at production with PocketSmith as the exemplar). The stamp pins `@poodle64/ui` 2026.11.21: a `Ledger` gutter with nothing to hold (by day or none, no `bulkActions`) is 0.5rem, so the heads, rows and day headings start 1rem inside the card where they started 48px in; an opened row has 1rem clear above and below (was 0.5rem) and an accent edge. Measured by the kit's own browser checks, the ledger's block of `drive.mjs` run alone in Playwright 1.64.1's image, 57 of 57: ten new for the inset by day, none and month with and without ticks, and the opened row's check now asks 1rem of room and the accent edge where it asked 6px. Consumer must change: a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`.

Need: a stamped app's backend tests pay the Alembic replay only when a migration changed, never `create_all` plus stamp (consumer: godswood via master-project, radar-hooves/master-project#486). The replay over godswood's 259 revisions is 21 to 23 s of every run on atlas; with the cache a run of unchanged migrations spends 2.9 s there (cold 22.0 s, measured on godswood's chain, scratch copy with the factory conftest, 25/11/2026, load 11-14). `conftest.py` keeps the migrated schema as a `pg_dump` in `$XDG_CACHE_HOME/<package>-test-schema/<sha256>.dump` (default `~/.cache`), keyed on the Postgres image and every file under `alembic/versions/`, `alembic/env.py` and `db/roles.py`: an edited or added migration is another key, so it is replayed and its DDL runs. The dump is made and loaded with `pg_dump` and `pg_restore` inside the testcontainer (the host has none), written atomically (partial file, then rename) so xdist workers and concurrent lanes never read half a file; the runtime role is created on a hit, the owner keeps ownership, and the heads check still runs. A dump that will not load is removed and the migrations replayed with a warning. An explicit test server (`<APP>_TEST_POSTGRES_*`) is never cached. Dumps older than 14 days are pruned. New `tests/test_schema_cache.py` (key follows migrations, explicit server uncached, dump loads, corrupt dump falls back). No workflow change: CI on atlas's runner shares `~/.cache`. Consumer must change: nothing; `copier update` and a regenerated `.template-parity.json`.

Need: the layout gate costs a frontend change less time with its requirement unchanged (consumer: godswood via master-project, radar-hooves/master-project#487). Godswood's week 48 cost 12.3 min a landed change, single runs 15 to 43 min. The time is the judge: 24 of godswood's 25 judged routes were judged by Argon through the one `agy` lane, three samples a route, one at a time, about 85 to 115 s each (render is seconds a route). Two cuts, neither of which loosens a refusal. A route whose three pictures (their hash, with the viewports) equal the record's, judged ship under the same prompt, is not asked again, whichever files drew them: the record keeps `pictures` per route, and `LAYOUT_GATE_REJUDGE=1` asks anyway. A fix is always asked again, so its findings are read. A queued fallback sample is not asked once a fix is in, since the fallback ships only on all three and the route cannot ship. Measured on godswood's own screenshots (the /networth ship and the trip planner's fix, served as pictures to the real spec, `agy` argon, sol off as in the record): before 525 s for 6 calls (ship x3, fix x3); after 458 s for 4 (ship x3, fix), then 77 s for 1 (/networth reused, trip planner fix again); the trip planner is refused in all three. Not measured: a full godswood run (the gateway key is the runner's), and sol's side, whose three calls already ran at once. A mixed route (sol answers, then drops out) is unchanged. Consumer must change: a stamped app takes the new spec and `scripts/layout-gate.mjs` with a regenerated `.template-parity.json`; a record written before has no `pictures`, so each route is judged once more, then reused.

Need: three godswood routes the layout gate's judge refused after 2026.11.19 (consumer: godswood via master-project, radar-hooves/godswood#965 slice 1). The stamp pins `@poodle64/ui` 2026.11.20: an empty `RecordList` sits on a card, `SettingsRow` takes `icon`, and `ListToolbar`'s search box grows to the row's end on a phone with its placeholder whole. Judged by the gate on the scratch app (google/argon via agy, 3 samples, 2550, 1728 and 411 px, backend on a throwaway Postgres, the kit packed from this branch), godswood's markup reproduced: empty list fix x3 before, fix, fix, ship after with only the missing icon left, ship x3 once its `EmptyState` carries one; six neutral integration rows fix x3 before, ship x3 with `icon`; the 411 px search box ends at the row's edge, placeholder whole (read from the shot). Not measured: the 2026.11.76 render. df1590ec left the empty branch as it was (bare on the page ground), so the ship-to-fix flip is the judge's reading of a page that never had a surface, not something that commit removed. Consumer must change: a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`; godswood gives its ownership `EmptyState` an `icon` and its integration rows an `icon`.

Need: a page built on the kit's `RecordList` passes the layout gate's judge at 2550, 1728 and 411 px with no `max-w-none` on the page, and a settings section of two rows draws no empty third column (consumer: godswood via master-project, /admin, /admin/users, /networth/ownership, /settings). The stamp pins `@poodle64/ui` 2026.11.19: a wide `RecordList` flows its groups (ungrouped, its rows) into side-by-side lanes, each with its own head, as many as hold 40rem (more for many columns) and four rows, and the 96rem cap is gone; settings rows use `auto-fit` columns, never more than rows; `ListToolbar`'s controls stay on the title's line on a phone when they fit. Judged by the gate on the scratch app (google/argon via agy, 3 samples, 2550, 1728 and 411 px, backend on a throwaway Postgres, local kit linked), before then after: two-column flat fix, fix, ship then ship x3 (the first run's fixture, plain text, drew colour findings; every remaining before-finding at 2550 px is the empty band); two-column grouped fix x3 then ship x3; five-column grouped fix, fix, ship then ship x3; five-column flat fix x3 then fix x3, the after findings being only the fixture's plain Status and Held-by text (no width finding; the grouped page, whose group heads carry icons, ships); profile section of two rows fix x3 then ship x3, three rows ship x3 then ship x3, six rows ship x3 then ship x3. The 411 px toolbar: the column toggle sat on its own line before and sits beside the title after. Not judged: godswood's own /networth/ownership filter toolbar (the search box short of the right edge), whose markup is the app's; the toolbar's controls now grow to the row's right edge on a phone, and the app should give its search `flex-1` if it still stops short. Consumer must change: a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`; a page with `max-w-none` on a RecordList may drop it.

Need: a settings page with a short list of rows passes the layout gate's judge at any width with no per-app patching (consumer: godswood via master-project, #965 slice 1). The stamp pins `@poodle64/ui` 2026.11.18: from 86rem of frame a section of `SettingsRow`s fills the page in columns instead of standing in a 52rem column; the row sits on the Panel's edge; `PageHeader`'s subtitle wraps and `ListToolbar`'s controls align left on a phone. Judged by the gate on the scratch app (google/argon, 3 samples, 2550, 1728 and 411 px, a backend on a throwaway Postgres): three short-list shapes fix, fix, fix before and ship, ship, ship after; /settings ship, ship, ship before and after. Consumer must change: a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`; a hand-built row list becomes `SettingsRow`s.

Need: a main run's tests wait for none of atlas's four `release` units (master-project-4e, radar-hooves/master-project#448). Measured on mcp-servers' last 40 completed `change` runs on main (21/11 to 23/11/2026): 52 release-labelled legs, 33 queued over 2 min (p50 604 s, p90 6637 s, max 14273 s, 2033 queued minutes in all), and in each of those 33 a plain linux unit started a job meanwhile; the same legs spent 11564 s testing and 3147 s waiting and publishing. `member`, `carrier` and `library` legs now only test, on any linux unit; a new `publish` job (plan output `ships`: kind, path, name, markers) takes the `release` label, waits for the leg's own and its libraries' pass markers as `wait.sh` always did, then runs `wheel` or `mcp` with the same timeouts. The order the legs had holds: `publish-library` publishes the libraries one at a time, dependencies first, as soon as their legs end; `publish` runs the rest once every test leg has ended and waits for each library's own publish (a `published-<name>` marker, the library's `publish` job concluding success); a carrier group's legs start after the libraries published and wait for the same marker before publishing inside the group's leg. `wait.sh` now reads only the latest execution of each leg (`filter=latest`), for every caller: it read every attempt, so after a rerun an earlier attempt's pass could release a member, a carrier or an image whose leg now failed (the old in-leg deploy had the fault for the libraries a carrier waited on and for an image's markers, never for a member's own leg). Consumer: master-project, every repo on `change.yaml@main`. Consumer must change: nothing; a shipping run's non-library publishes start once every test leg of the run has ended, and a red leg now shows a red `publish` job beside it.

Need: two godswood routes the layout gate refused ship without godswood patching the factory (consumer: godswood via master-project-4e, #965 slice 1). The stamp pins `@poodle64/ui` 2026.11.17: the phone top bar's trail has a floor so a crowded bar wraps its actions instead of truncating "Purchases" to "> P"; `StatCard`'s glyph sits beside its label; `RecordList` shares `PageLead`'s left edge, caps at 96rem, and its heads over groups are labels, not a detached pill. Rendered on the kit harness at 2550, 1728 and 411 px before and after, with the kit's vitest for the touched components; the judge was not run (no stamped app, gateway key or agy login in the lane). The settings shell's 52rem panel measure is deliberate and unchanged: the "six cards" on /settings/integrations are godswood's own hand-rolled bordered rows (`IntegrationCredentialsSettings.svelte` line 120), which should be `SettingsRow`s. `corepack pnpm exec playwright test` failing with ERR_PNPM_BAD_PM_VERSION is not a template fault: the webServer runs `vite dev`, and the template's `packageManager` (12.16.1) against a 12.20.0 pnpm on the PATH is the app's own toolchain mismatch. Consumer must change: a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`; godswood swaps its integration cards for `SettingsRow`.

Need: a stamped app's backend suite binds its Postgres when run locally without xdist, for any test that reaches the database through the app's own fixtures (consumer: godswood via master-project-4e; `pytest tests/api/banking` errored at setup on `test-server-not-bound.invalid`). The lazy bind looked only for the factory's five fixture names, so a test whose `bound_session` reached `db_session` and `_test_engine` in `app_fixtures.py` bound nothing; CI's xdist controller bound at once and hid it. The conftest now walks a test's requested fixtures (arguments and `usefixtures`, never autouse) and binds when one is in `_DATABASE_FIXTURES` or is defined in `tests/app_fixtures.py`; a run whose tests touch neither still starts no container. Proved on godswood's own backend with the rendered conftest: `tests/api/banking/inbox/test_adapter.py` fails as reported before and passes after. Consumer must change: nothing; a stamped app takes `backend/tests/conftest.py` with a regenerated `.template-parity.json`. The rendered `tests/conftest.py` keeps two blank lines before `_BOUND`, so the stamped app's ruff format check passes.

Need: the kit's browser checks pass on main and keep passing (consumer: master, from the kit lane 20261122T201219Z-7838da10, which found them red on main). They ran only on pull requests, so main carried two failures unseen: the StatusBadge probe read a `.ds-dot` removed in 2026.11.14 (it now reads the colour of `.ds-status-icon`), and the Panel check's harness subtitle was too short to wrap at 390px (the component wraps; the fixture is longer). `kit-typescript.yaml` now also runs on a push to main that touches `kits/typescript/**`. Run in Playwright 1.64.1's image: drive.mjs 1141/1141, graph.mjs 45/45. Consumer must change: nothing.

Need: a page built only from the kit passes the layout gate's judge (consumer: godswood via master-project-4e; its kit-only categories page and its admin page were judged fix). The stamp pins `@poodle64/ui` 2026.11.16: a list's title and group headings on the type scale, a kind's mark on its group heading rather than a tile a row, `KeyFigures` for a page's key figures, a tool page's list run to the frame's foot, a balanced lead, and `cn` merging the type scale's keys as sizes. Kit-only copies of godswood's two pages on the scratch app, judged by the gate (google/carbon, prompt f4fca20a5936): ship, ship, ship each in light, and ship in dark. Consumer must change: nothing to take it; a stamped app takes `frontend/package.json` with a regenerated `.template-parity.json`.

Need: the layout gate returns a verdict when openai/sol is unavailable (consumer: godswood, radar-hooves/godswood#965; three frontend lanes were blocked). The fallback was Gemini 4 Carbon, which took 443, 623 and 688 s a sample on atlas (23/11/2026, load 22-43) against the 240 s timeout, and would take half an hour a route in the one agy lane; it is Gemini 4 Argon again, which took 85, 93 and 110 s on the same three godswood shots (load 27-29). Argon is the weaker judge, so a route it judged ships only when all three samples ship, never on a majority: it can fail a page sol would pass, never pass one on a thinner bar. The fallback keeps its own 300 s bound (sol keeps 240 s), and `playwright.layout.config.ts` allows a run four hours, since the fallback judges one sample at a time. Consumer must change: a `copier update`; nothing else.

Need: two frontend lanes landing close together must not turn a stamped app's main red (consumer: godswood, relayed by master-project-4e; godswood main run 45030856633 failed `judged another tree than this one` when foreman's landing merge folded Budget's `src/` change into #961's judged branch, and every branch measured from that base failed the same way). The record kept one hash of all of `src/`, so any lane's change voided every route's judgement. Each route is now judged against its own key (`routeKey`): the drawn files it renders, the closure of its page, its layouts, `app.*`/`hooks.*` and every import (relative, `$lib`, `#lib`, literal `import.meta.glob`; a computed import or glob, or an alias the read cannot follow, keys the route on the whole tree). The build's global inputs (`static/`, `vite.config.*`, `svelte.config.*`, tailwind and postcss config, `tsconfig*.json`), `src/params/` and every `+server.*` endpoint are part of every route's key; dependency versions (`package.json`, the lockfile) are not, as before. Route params match SvelteKit's rules (mid-segment, `[[x]]`, `[...x]`, `[x=m]`, groups), a brace glob and a bare CSS `url(tile.svg)` are followed, and a factory update owes only the shell routes and the pages it changed. A change to a file a route renders voids that route and asks for it again; a changed file no judged route renders asks for the routes that show it. Re-judging on the merged tree was refused: it needs the judge's key at foreman's landing and runs a judge per landing, where the key makes the unaffected route's judgement hold. Consumer must change: a `.layout-gate-record.json` written before this release holds whole-tree keys, so the first change after the update re-judges each route it touches (`pnpm layout-gate /route …`); the runner store under `LAYOUT_GATE_STORE` is now `<owner>/<repo>/<route-key>/<route>.json`.

Need: the layout gate and any E2E run on a runner launch the host Chromium that survives the runner's unit (consumer: master-project, lane 20261122T120211Z-9b60ee07; wordhoard PR #6 died with `browserContext.newPage: Target crashed` after 6.3 s on atlas-2). The unit forbids `capset`, which Chromium's zygote calls; the stamped `playwright.config.ts` launch (which `playwright.layout.config.ts` reuses) and `warm-routes.ts` now pass `--no-zygote` with the host executable, as the self-test's own browser already did. Consumer must change: nothing; a stamped app takes the new files with a regenerated `.template-parity.json`.

Need: a test leg of a run that ships nothing runs on any unit that can test (master-project-4e, radar-hooves/master-project#448). `member`, `carrier` and `library` asked `release` for a wheel or MCP leg whenever the member was `deploy_now`, on a branch or PR too, though only a main run publishes; mcp-servers' branch legs queued for hours behind the four atlas units that carry the label. They ask it only when `ship` is true, as `group` already did. A main run's shipping leg still tests and publishes in one job, so it keeps `release`. Consumer: master-project, every repo on `change.yaml@main`. Consumer must change: nothing.

Need: an answer's mark was refused 404 on a run in about three (factory self-test `test_an_answer_with_collections_is_marked_the_same_way`, main at 6227b9da). The passages task (`cite`) and the answer loop (`answered`, `made`) each read the conversation's turns JSON, edited one record and wrote it back unlocked; a `cite` landing between `answered`'s read and write dropped `answered=True`, so the settled answer read as unanswered. `conversations._record` now reads the row `FOR UPDATE`. Consumer: master-project, for the self-test and every stamped app with an agent. Consumer must change: nothing.

Need: a Renovate factory-update pull request lands with no agent (consumer: master-project, for every stamped app). The check judges it itself: on a CI runner that can read the layout gate's key (`/etc/litellm/layout-gate`, `LAYOUT_GATE_KEY_FILE`; absent, nothing is judged and the check behaves as before), a factory update whose record is not committed has SHELL_ROUTES and any factory page it changed judged at `http://172.38.0.8:4000` (`LAYOUT_GATE_URL`) through `pnpm layout-gate`, the verdicts kept on the runner host under `/var/lib/github-runner-home/shared/layout-gate/<owner>/<repo>/<drawn-tree-key>.json` (`LAYOUT_GATE_STORE`), never GitHub's storage and never a commit, so no job holds a credential that can push; the push after the merge finds the same verdicts for the same tree and judges nothing. An app's own change is never judged by the check. `template/renovate.json.jinja` drops the rule that disabled `gh:radar-hooves/app-factory` (master's preset now carries the factory-update rule), and the two `_tasks` pass `safe.directory=*` to their own git calls so they run over a clone another uid owns, as in Renovate's container, instead of skipping themselves. `release.yaml` runs on `[self-hosted, household]`. Consumer must change: nothing; an app's own `renovate.json` takes the removed rule with its update.

Need: a factory release costs the apps no agent, which starts with one publisher that releases at most once a day (master-project's factory-update-burden measurement: 71 tags in 20 days, 51 foreman lanes for 30 app updates). `release.yaml` tags `main` at 02:00 AEST when its shipped paths changed and its newest self-test is green, and dispatches the Python kit publish on the tag. Consumer: master-project, for every stamped app. Consumer must change: nothing; a tag now arrives at most daily, never on a merge.

Need: the test Postgres binds only when a selected test uses a fixture in `_DATABASE_FIXTURES`, so three factory-owned tests that reach the database without one failed when run alone and passed only inside a full run (consumer: eight, PR #739). `test_agent_lessons.py`, `test_db_session_commit_ordering.py` and `test_db_roles.py` (whose no-argument tests used the database through the app) now carry `pytestmark = pytest.mark.usefixtures("server_url")`. Swept: every database-touching test file, run with the bind disabled, left only `test_db_roles.py` besides the two named; each of the three then passes alone against a fresh render. Consumer must change: an app that took the v2026.11.71 files and worked around these with its own `usefixtures` takes the new copies with a regenerated `.template-parity.json`.

Need: the layout gate's Gemini fallback judges on Google's strongest model. Google's models page (22/11/2026) calls Carbon "our strongest reasoning model" and Argon its cheaper, faster sibling; the household's Ultra plan carries Carbon. The fallback is `google/carbon` (`gemini-4-carbon-high`); the record's `judge` names it. The prompt does not name the model, so its hash is unchanged. Consumer: master-project, for every stamped app's layout gate. Consumer must change: nothing.

Need: a sandboxed seat with no Docker socket runs a stamped app's scoped tests that never touch a database (eight's `test_vocabulary.py`, `test_costs.py`). `conftest.py` started the testcontainers Postgres at import, so every pytest process needed Docker. The server now starts when a selected test's fixtures include `session`, `client`, `app`, `server_url` or `make_user` (the xdist controller still starts it at once, as it collects nothing); until then POSTGRES_HOST is `test-server-not-bound.invalid`, which cannot resolve, so a test reaching the database without those fixtures fails loudly; the bind sets host, port and the role passwords (still derived from the server's) and clears the app's cached settings and engine. Database isolation is unchanged. Consumer: eight (radar-hooves/master-project#384). Consumer must change: an app test that reaches the database without any of those fixtures (a direct `get_engine()` use) must request `session`; an `app_fixtures.py` that reads POSTGRES_HOST/PORT at import sees the placeholders.

Need: a typed client error (BadRequestError, NotFoundError, ForbiddenError and every other 4xx) is logged at WARNING, not ERROR; a 5xx typed error and an unhandled exception stay ERROR with their cause chain, and no response body changes. godswood logged 2,732 expected ingest refusals at ERROR in 30 days (radar-hooves/app-factory#177). Consumer: godswood. Consumer must change: nothing; an app's per-route catch of a 4xx to quiet the log can go, and an alert keyed on ERROR no longer sees refusals.

Need: the public repo reads as a professional one. Consumer: master-project's orchestrator, via the Bragi go-public lane.

Need: every front-end change in a factory app is judged as a rendered picture, at the owner's own widths, by another lab's model, before it deploys, and no lane can skip it ("I'm so sick and tired of my front ends looking like a script kiddie put it together", the operator, 21/11/2026). The layout gate existed but nothing made anyone run it, it rendered at 1673 and 390, its rubric was structural only, and its judge never answered (google/pro 403; openai/sol refuses a system message). Consumer: master-project's orchestrator (lane foreman/wt-7a8f2ec8) on eight's /rounds incident; every stamped app.

Need: a factory update, and the security fixes it carries, is never held until every page of an app is redesigned; it is still judged, and refused only for a regression. As first written the check refused any redraw without a ship majority on every route it touched, and every page judged so far (eight's /rounds, /settings, /study-material, /wishlist) judges fix, so no app could take this release. With no base in CI it printed "not asked" and passed. Consumer: master-project's orchestrator (master-project-bb).

Need: the judge flags a flat, text-only page the way his eye does. eight's /rounds redraw (eight PR #684's boards) passed the picture test on every board, and he called it "very flat and text based … it could use more of the colour palette and more icons to help with the visual acuity and flair" (the operator, 22:20 21/11/2026). A stricter judge must not read as a regression a factory update caused. Consumer: master-project's orchestrator (master-project-bb), relayed by eight's orchestrator.

Need: the factory's `/settings` reads as designed at 2550x1410, 1728x1117 and 411x820, so every app's layout gate stops judging it `fix`. Consumer: master-project, from the v2026.11.67 fleet sweep (casefile, earworm, wordhoard, portcullis: the same width major at 2550 and 1728 px, and no closing rule under the last member row). Measured on the factory's own scratch app, openai/sol, 3 samples: before `fix, fix, fix`, after `ship, ship, ship`. `@poodle64/ui` 2026.11.15 lets a `panel` page's table-holding block take the frame's width (prose and forms keep 52rem) and closes a flush `Panel` with a rule; the owner badge in Members takes the quiet `secondary` tint so it no longer repeats the primary action's green. Findings the judge raised on apps' own settings pages (a title stranding its last word, caption-size helper text, input and Save heights, breadcrumbs at 411 px) are not the factory's own page and stay with each app.

Need: the layout gate keeps judging when openai/sol's plan is at its usage limit (every call answered 502 from about 14:45 22/11/2026, and every frontend change in every factory app waited). Consumer: master-project's orchestrator, godswood the first app blocked. The operator's rulings (21/11/2026): no pay-per-use; the OpenAI and Gemini plans back each other up, through the genuine `agy` CLI on his Google AI Ultra login and never the gateway; Gemini is used like any lane, with no gating of what it sees. A sample goes to `agy -p` (Gemini 4 Argon, foreman's google:cli invocation) when openai/sol is unavailable (a non-2xx, no connection, a timeout), never on its verdict; the same prompt and its hash are unchanged; the gate still fails closed when neither answers; `.layout-gate-record.json` gains a `judge` per route (`openai/sol`, `google/argon`, or both). Proved on the scratch app's /settings at 2550x1410, 1728x1117 and 411x820 with sol forced off: argon ship, ship, ship (sol's measured verdict on the same page: ship, ship, ship). Consumer must change: nothing; `AGY_HOME` (default `/var/lib/agy/google`, the Gemini seat's home on atlas) names the login elsewhere.

### Added

- **`LICENSE` (MIT, poodle64)** at the root, so GitHub detects it; every kit manifest that declares a licence already says MIT. The copier templates' own licence handling is unchanged.
- **`layout_gate_viewports` copier question**, with no factory default: `WIDTHxHEIGHT` pairs, widest first. A fleet supplies it from its own declaration, as with `private_index_name`.

### Changed

- **The layout gate is the picture judge.** It renders at the new `layout_gate_viewports` answer, and openai/sol judges each route three times on the household's craft prompt (legibility, hierarchy, typography, alignment, edges, width, AI tells, colour and icons, craft), all of it as the user's message. A major comes from a closed list, which names a flat, text-based content area: the eye meets only ink and grey, the palette shows as no more than a dot, a button or an avatar, and no icon marks a section, a kind or a state (the rail and the bar do not count). The AI tell is a decorative icon on every label that says nothing the label does not, never an icon that marks a kind or a state. Proved on the real renders: eight's live /rounds at the owner's widths, fix 3 of 3 with that major at every width; the twelve boards of eight PR #684, which the previous prompt shipped 3 of 3, flat at every width in every sample; Home Assistant's demo ships 3 of 3; CASPO's Library, approved 19/10, is flat at 411 only, where its rows drop their icons. and a route ships on a majority of the three. A route that a measured rule already broke is not sent to the judge. On a `reading` page the judge is told that a prose column held at its measure is the design, not a width fault. The google/pro primary and its fallback are gone.
- **A finished judged run records every route's verdict in `frontend/.layout-gate-record.json`**: per route, the key of the drawn tree it judged (`src/` less tests and type declarations), `prompt` (the judge's prompt and model as sent for that route, hashed), `ship` or `fix`, and each sample's verdict and call id, or the measured faults that kept it from the judge. A route keeps its latest verdict, so the record is the app's design backlog. A dry run (`LAYOUT_GATE_JUDGE=off`), an unfinished run or a sample the judge did not answer records nothing.
- **The change pipeline judges a redrawn `src/` by its record.** The pnpm leg runs the stamped `scripts/check-layout-gate.mjs`, measured from the plan's base, which the member and group legs now pass as `CHANGE_BASE`. An app's own change lands when every route whose page it changed is judged on the tree it lands, and every route judged on that tree ships. A factory update (`.copier-answers.yml`'s `_commit` moved) lands when `/`, `/settings` and any factory page it changed are judged on that tree, and no route the base's record judged ship on the same prompt now judges fix; a route already at fix, never judged, or judged on another prompt (a base record with no `prompt` included) does not hold it, since a stricter judge is not a regression the update caused. With no base (CI with an empty `CHANGE_BASE`) it refuses unless the record judges the drawn tree as it stands: a plain refusal there would keep main red for good, since a red run is never a base. A change that draws nothing is never asked, and an app has the check only once it updates to this release. The pipeline is called at `main`, so `CHANGE_BASE` reaches every repo when this lands. No repo acts on it until its app carries the check.
- **The kit's defaults give the eye places to land** (`@poodle64/ui` 2026.11.14, the template's floor): a state is its own glyph in its own colour (a check, a triangle, a cross, an `i`, a minus), in `StatusBadge`, `StatCard` and `StatList`, never a grey-worded dot; `PageSection` takes an `icon`; an icon in the content (a section's, a panel's, a figure's, a lead's) wears the accent in its tone layer, as the rail's do. Before it, every state was the same dot, a section heading took no icon, and a passed icon was grey, so a page built from the defaults was the flat page the judge now refuses.
- **What a factory update costs the judge**: 3 samples each of `/` and `/settings`, 6 openai/sol calls an app, about 45k tokens in at the measured 7.5k a call, on its shared weekly allowance; across the nine stamped web apps in master-project's `repos/` today, 54 calls and about 405k tokens in. Each factory page an update itself changes (a settings page, `/chat`) adds 3 calls an app, 27 across those nine, so the most an update can cost is 15 calls an app.

### Fixed

- **The desktop skeleton's actionlint config lists the `atlas` label** its `release.yaml` matrix uses, so actionlint no longer fails a stamped desktop app.
- Links to `radar-hooves/bragi#243` read `radar-hooves/bragi-archive#243`, the old repo's new name.

### Consumer must change

- A stamped app's update needs `layout_gate_viewports` answered: master's household values carry it, and `/master:converge-fleet` fills it.
- The update that brings this release, and every later one that redraws `src/`, lands with its record: run `pnpm layout-gate / /settings` (the check names any factory page to add) against the running app with `LITELLM_URL` and the app's own broker-vended gateway key (`portcullis exec --identity <app>-dev --vend LITELLM_VIRTUAL_KEY=litellm-api-<app> -- pnpm layout-gate …`), then commit `frontend/.layout-gate-record.json` with the update. A route judged fix does not hold it; the run fails and still records.
- From then on, an app's own change to its drawn `src/` lands with `pnpm layout-gate <routes>` run the same way, every route it shows on judged ship.

## [2026.11.65] - 2026-11-21

Need: a deploy never races another recreate of the same containers. At 14:42 21/11/2026 a library deploy through Watchtower's `/v1/update` stopped library, library-worker and library-worker-vision while stack-follow recreated them for a compose change; Watchtower failed on `Conflict. The container name "/library-worker" is already in use` and stack-follow alerted high. Consumer: yggdrasil's maintenance-day orchestrator; every repo with an image member.

### Changed

- **An image deploy, and its rollback, go through the host's stack-up alone.** `image.sh` moves `:latest` in the registry as before, then calls `CHANGE_STACK_UP` with the containers of `:latest` it moves (none that run from source). stack-up pulls, takes the stack's writer lock that stack-follow, container-recovery and image-refresh hold, and recreates a service whose image or config moved. A rollback puts `:latest` back and calls stack-up again. Watchtower is never called: `CHANGE_WATCHTOWER_URL` and `CHANGE_WATCHTOWER_TOKEN_FILE` go unread, and the hand-tagged-image refusal and re-ask loop that served Watchtower are gone (compose pulls the tag whatever the host holds locally). Every repo calls the change pipeline at `main`, so this reaches them all when it lands, not at this tag.
- **The `watchtower_url` copier question is gone**; nothing read it. An app's next update drops it from `.copier-answers.yml`.

### Consumer must change

- Every deploying host (atlas, mimir) runs yggdrasil's stack-up that pulls and recreates onto a moved tag before this lands. With the older stack-up an image-only deploy recreates nothing, its watch times out and it rolls back.
- A stamped app: nothing.

## [2026.11.64] - 2026-11-21

Need: every household app reads to the operator as AI-generated ("I'm still dissatisfied with the front end of basically all my apps"; "our icons are shit", 21/11/2026), because the kit wore shadcn's stock look, the one v0, Lovable and Bolt generate (#171). Consumer: eight's orchestrator, relayed by master-project's orchestrator; every stamped app.

### Changed

- **The household skin** (`@poodle64/ui` 2026.11.13, `@poodle64/design-tokens` 2026.11.1, `@poodle64/librarian` 2026.11.2): open sections in place of a bordered card each, sentence-case labels in place of small caps, status as a dot and a word, the answer as the page's largest type, underlined tabs, a plain ground in place of the dot grid, tighter corners, and the household icon set (Phosphor duotone, the accent in the rail's icons). Chosen over two other directions drawn in the kit's own CSS against eight's road page (tonal cards after Home Assistant; ruled monospace after Vercel), and matching the direction eight's orchestrator reached independently for its own landing page.
- **The template's icons are the household set**, and its lint refuses `@lucide/svelte` and `lucide-svelte`, naming the codemod. `@lucide/svelte` leaves the template's dependencies; the kit floors rise to the releases above. The factory self-test packs `@poodle64/design-tokens` from the checkout as it does the other two.

### Consumer must change

- Take the update (the floors task raises the three kit pins), then run `pnpm exec ds-icons-from-lucide src` in `frontend/`: it rewrites every Lucide import to its household name and lists any it cannot. Choose those by hand at phosphoricons.com, remove `@lucide/svelte` from `package.json`, and run `pnpm install`. Lint fails on a Lucide import until then.
- An app that wants the dot grid back names `texture="grid"` on `AppShell`.

## [2026.11.63] - 2026-11-19

Need: portcullis (#118, security-headers hook) and caspo (#110, feedback caps), both waiting on a tag (master-project, 19/11/2026).

### Added

- **An app sets its own `Referrer-Policy` and `Permissions-Policy` through the one security-headers middleware** (consumer: portcullis, #118). `app_hooks.security_headers() -> dict[str, str]` replaces those two defaults; no other header is the app's to set, and an app that declares nothing keeps today's values. Consumer must change: nothing; portcullis deletes its second `SecurityHeadersMiddleware` and returns its two values from the hook after taking the update (`main.py`, `middleware.py` and `app_hooks.py` are factory-owned: `copier update` brings them, then regenerate `.template-parity.json`).

### Fixed

- **The feedback slice caps and redacts, and the request id is validated** (consumer: caspo, #110 items 1-3). `FeedbackCreate` refuses a message over 10,000 characters and a screenshot over 4,000,000 (422), the filed issue's title is cut from the redacted text, and `RequestIDMiddleware` takes a caller's `x-request-id` only as 8 lowercase hex characters (the telemetry rule's form), else mints one. Consumer must change: nothing; an app dropping a vhost body-size exception for feedback may do so after the update. Item 4 (hashing the Claude installer) is not done: the script is a moving vendor URL, so a pinned hash fails every build the day it changes.
- **A Gradle group leg finishes inside its limit when the store is full** (consumer: rootstock, run 44321045841). `group.sh` realises the flake shell once as a `nix develop --profile` (a GC root removed on exit) instead of one fetch per member after auto-GC deleted it, and runs its Gradle members in batches of six per invocation (`--continue --max-workers=2`), naming failed members from the build's `Execution failed for task` lines; a failure no member owns names the whole batch. Every member's `check` still runs. Consumer must change: nothing.
- **One `cn()`, the kit's** (consumer: godswood, #92). `src/lib/utils.ts` re-exports `cn` from `@poodle64/ui/utils` (the path `components.json` names stays), and the workspace menu imports it from the kit. Consumer must change: an app's own imports of `#lib/utils.js` keep working; `clsx` and `tailwind-merge` stay in `package.json` for the kit's peer need.
- **The suite's default module is documented as the app's to replace** (consumer: wordhoard, #125). `playwright.config.ts` says an app whose specs need another module sets it in `env` of `tests/e2e/app-web-server.ts`, which already merges over the default; no app has to change.
- **No factory test that can only skip** (consumer: casefile, #131). `shell.test.ts` carries the chat hand-off test only where the agent slice is taken, and `shell.spec.ts` asserts the shell's search control (the shell always draws it) instead of skipping when absent. Consumer must change: an app that omits `agent` gets the test out of its next update.
- **The image names its commit** (consumer: master orchestrator, wordhoard, #122). The Dockerfile sets `org.opencontainers.image.revision` from `GIT_SHA`, so `docker image inspect` reads the deployed commit; nothing for a stamped app to change beyond the update (CI must pass `--build-arg GIT_SHA`, as it does for `REVISION`).
- **Weekly dependency bumps** (consumer: renovate #141, #142). The template pins `@playwright/test` 1.65.0; the kits move to pnpm 12.20.0, layerchart 2.10.0, nanoid 3.3.20 and refreshed action pins. Consumer must change: a stamped app's next update raises its `@playwright/test` pin to 1.65.0; run `pnpm install` and refresh `pnpm-lock.yaml`.
- **Four small template needs** (consumers: caspo #143/#144, library #98, master-project #68). The test setup gives jsdom's `Blob` Node's `stream()` (shiki 4.6); `vite.config.ts` pre-bundles `@poodle64/ui/telemetry` so the first dev page is not blank; a personal workspace is named from the display name, else `Personal`, never the uid; the `fast-uri` override floor is `^3.1.9`; the shell spec finds the palette's input inside its dialog, not by the placeholder an app may change. `variants.yaml` drops portcullis's eight entries that no longer differ (#152). Consumer must change: nothing.
- **A fresh render passes the factory self-test again** (consumer: master orchestrator). The stamped shell test, banner and spec are Prettier-formatted, `waitFor` is imported only with the case that uses it, and the self-test runs the lean render's `shell.test.ts` with the chat client set aside. Consumer must change: nothing.

## [2026.11.62] - 2026-11-18

Need: earworm's update to 2026.11.61, which still took two hand edits (master-project, 18/11/2026).

### Fixed

- **Two floors were below what the template calls** (consumer: earworm). `api-common` is `>=2026.9.319`, the first release whose `make_redactor` path takes `low_entropy_secret_keys` (the 2026.11.60 entry's `2026.9.5` was wrong: earworm's relock kept 2026.9.288 and `test_webhooks` raised `TypeError`), and `redactyl-core` is `>=2026.9.48`, the first release whose `make_redactor` accepts it. The factory self-test now installs `api-common`, `redactyl-core`, `nextcloud` and `library` at the lowest release their floor admits (`tests/template/pin_to_floors.py`, then `uv sync --resolution lowest-direct`; everything else stays at the tested version, since a PyPI floor older than the interpreter has no wheel) and runs the backend suite again, so a floor below what the template's code needs fails the self-test. Consumer must change: nothing; the update's floor task raises both.
- **An update never re-creates a first-stamp seed the app deleted** (consumer: earworm). `_exclude` hides the five seed migrations (example items, users and workspaces, the admin gate, feedback reports, agent sessions), the scaffold slice (`api/example/`, `config/sections/example.py`) and its tests (`test_example.py`, `test_workspaces_api.py`, `example.spec.ts`) unless `_copier_operation` is `copy`; a new stamp carries all of them. Later factory migrations still reach an app by update.

## [2026.11.61] - 2026-11-18

Need: rootstock (a change leg should not download a large repo's object store); eight, whose runs broke on it (its app serves `docs/research/sittings/` at runtime and its screen gate clones its own checkout). A repo chooses its checkout by its repository variable `CHANGE_LEAN_CHECKOUT` (the caller is byte-identical in every repo, so a caller input cannot): `true` makes every `change.yaml` checkout a blobless partial clone (`filter: blob:none`, history kept for the plan) with `docs/research/` left out of the working tree; unset, the whole repo with every blob, on every runner: a work directory whose `.git` carries a partial-clone or sparse config from an earlier lean run has that `.git` removed before the checkout (eight's screen gate failed on a reused runner with `could not fetch ... from promisor remote`). Measured on rootstock: full-history clone 508 MB to 127 MB, depth-1 clone 376 MB to 121 MB. Consumer must change: rootstock sets the repository variable `CHANGE_LEAN_CHECKOUT=true`; every other repo changes nothing.

### Changed

- **The parity files are derived, never hand-edited** (need: master-project, `docs/research/2026-11-15-factory-update-cost.md`: 25 of 27 updates edited `.template-parity.json`, 17 `.canonical-exceptions`). A `_tasks` entry regenerates `.template-parity.json` (master's `household-precommit-template-parity --generate`) at the end of every web stamp and `copier update`, from the render at the `_commit` just written; and the stamped `template-parity` hook deletes the `.canonical-exceptions` lines the gate reports RETIRABLE (the file now matches the factory), so pre-commit asks for one re-add. A NEW exception stays hand-written: its reason, expiry and tracker are a judgement no gate can make. Consumer must change: update with `--trust` (the `_tasks` need it, as `_migrations` do); a machine without the PATH gate fails the update loudly.

- **The factory's dependency floors reach the app's own files on update** (need: master-project, same research: earworm raised `@poodle64/ui`, `api-common` and `impeccable` by hand in `frontend/package.json` and `backend/pyproject.toml` and re-locked). A second `_tasks` entry reads the `deps` of the manifest the first just generated (the render's floors at the new `_commit`), replaces any spec of the app's below its floor with the factory's (extras, an app-only package, a spec at or above the floor and a `deps:<name>` exception are left alone), then runs `uv lock` and/or `pnpm install --lockfile-only` for the file it changed. Chosen over the Renovate preset: it needs no tag-to-PR round trip and the app takes the floor in the very update that moves its manifest. Consumer must change: nothing beyond `--trust`; the machine needs `uv` and `pnpm` and the app's private-index credentials in the environment, as for any lock.

- **Every `copier copy` and `update` of the factory needs `--trust`, whatever the skeleton** (found by the factory self-test's android stamp, which refused with exit 4: copier refuses a template that defines `_tasks` without `--trust`, even where every task's `when` is false). Consumer must change: rootstock's `:stamp` leg passes `--trust` for the android skeleton too.

## [2026.11.60] - 2026-11-18

Needs: portcullis, via master-project (radar-hooves/app-factory#145 to #150; #151 refused: a root entry is the operator's ratified variant, not an answer). Every stamped app takes the new `compose.yaml`, `Dockerfile`, `logging.py` and `app_hooks.py` and a regenerated `.template-parity.json`.

### Added

- **The container healthcheck's route is an answer** (need: portcullis, radar-hooves/app-factory#148; reshaped). `healthcheck_path` defaults to `/openapi.json`, so no stamped app changes: the factory keeps its database-free liveness probe, on purpose, so a database outage restarts nothing. An app whose readiness is more (portcullis's `/status`, which reports its engine) answers its own route and the probe passes on a 200 alone, never following a redirect. An included compose fragment cannot override the main file's healthcheck, so the answer is the only way in.

- **`mcp_auth` joins `omitted_slices`** (need: portcullis, radar-hooves/app-factory#146; reshaped). An app that authenticates its own machine callers (portcullis mints and verifies attested bearers) plugs in through `app_hooks.mcp_auth` and records that the Authentik gate is not its own: `mcp/http_auth.py`, `mcp/auth.py`, `mcp/actors.py`, `config/sections/mcp.py`, `config/actors.yaml` and the tests that drive them are `slices.yaml`'s `mcp_auth`, absent or differing is conforming, no variant. Like users, the slice stays in the render, since `mcp/server.py`, `main.py` and the alerts and feedback dispatchers compose on it; the app replaces the files. `pyyaml` is not in the slice: `api/agent/chat.py` reads `chat.yaml` with it, and an app that keeps `agent` needs the floor.

- **Files that only an omitted slice reads are that slice's** (need: portcullis, radar-hooves/app-factory#145; reshaped). `slices.yaml` maps `config/sections/identity.py`, `entitlements.py` and `security_events.py` to `users`; `tests/support/machine_token.py` to `users`, `workspaces` and `alerts`; `tests/e2e/shell.spec.ts` (it visits `/chat` and `/settings/members`) to `agent` and `workspaces`; `tests/support/live_server.py` to `agent` and `feedback`; `deps:pyjwt` to `agent`, where `exchange.py` already was. Absent or differing is conforming for an app that omits the slice, with no variant. `elements` is a new slice (`elements.py`, `test_elements.py`) for an app that serves no element. `live_server.py` is the one file that leaves the render, when `agent` and `feedback` are both omitted: its only readers are those two slices' tests.
- Not taken: `main.py`'s exchange wiring stays. `Exchange` is also the verifier of a person's token another app minted for this one, which the `/mcp` gate admits whatever the agent slice does, so an app that omits `agent` still needs it; an app that replaces `main.py` owes the variant, as composition does.

### Changed

- **A person-chosen secret's length is never logged** (need: portcullis, radar-hooves/app-factory#150). `logging.py` passes `password` and `secret` to the telemetry call as low-entropy keys, and an app adds its own through `app_hooks.LOW_ENTROPY_SECRET_KEYS`, so a failed login shows `<redacted, secret>`, never `<redacted, 8 chars>`. The `api-common` floor is `2026.9.5`, the release that takes the argument.

- **An app adds its own build stages below the Dockerfile's marker** (need: portcullis, radar-hooves/app-factory#149; reshaped). The runtime stage is named `runtime`, and the tail may define build stages followed by a last `FROM runtime AS app` that copies from them. The build stages sit below REVISION's cache break, so they stay cached, and no stage above the marker changes: no exception on the whole file.

- **The shell's identity store belongs to the users slice** (need: portcullis, radar-hooves/app-factory#147; reshaped). `frontend/src/lib/auth.svelte.ts` resolves `/users/me` and `/workspaces/me`, so an app that omits users supplies its own store at the same path with the same surface (`user`, `failure`, `can`, the workspace getters; `rules-library/platform/authentication.md` §Frontend Auth Store Contract), and `slices.yaml` now maps the file and its test to `users`: absent or differing is conforming, with no variant. No second import path: the frame, the layout and fourteen other modules keep importing `#lib/auth.svelte.js`, so one surface serves them all.

### Consumer must change

- Portcullis drops its `logging.py` variant and names its own keys in `app_hooks.py`. Any app takes the new `logging.py`, `app_hooks.py` docstring and a regenerated `.template-parity.json`; an app holding a login password lists its field name.

- Portcullis answers `healthcheck_path: /status` and drops its `compose.yaml` variant. No other app acts.

- Every app takes the new `Dockerfile` and a regenerated `.template-parity.json`. Portcullis moves its two build stages (age, age-plugin-tpm) below the marker and ends on `FROM runtime AS app`, then drops its `parity:Dockerfile` exception (portcullis#320).

- Portcullis drops its `frontend/src/lib/auth.svelte.ts` variant.

- Portcullis adds `mcp_auth` to `omitted_slices` and drops the `mcp/http_auth.py`, `mcp/auth.py`, `mcp/actors.py` and `config/sections/mcp.py` variants.

- Portcullis adds `elements` to `omitted_slices` and drops the variants for `identity.py`, `entitlements.py`, `security_events.py`, `elements.py`, `machine_token.py`, `live_server.py`, `shell.spec.ts` and `deps:pyjwt`; `main.py` stays a variant. Other apps change nothing, and an app that omits `agent` and `feedback` deletes `live_server.py` in the commit that takes the release.

## [2026.11.59] - 2026-11-18

Need: a public repo calls the change pipeline without carrying a copy (consumer: thoth, via radar-hooves/master-project#460). The runner fetches this repo's composite actions as GitHub's tarball and failed on the governance symlinks that resolve outside the repo (casefile's first caller run).

### Fixed

- **The archive omits the governance links** (`.gitattributes` `export-ignore` for `docs/master`, `.claude/commands/master` and `.claude/skills/*`). They stay committed; GitHub's tarball no longer carries them, so a caller's action download succeeds. The skeletons' in-repo links are unchanged.

### Consumer must change

- Nothing; a caller re-runs.

## [2026.11.58] - 2026-11-18

Needs: a desktop app's test build that fits a 6 GB CI runner (consumers: thoth, bragi, via radar-hooves/thoth#208).

Need (refused as a hold): an app updated from before 2026.11.51 could not build its image on Python 3.15 (consumer: godswood, radar-hooves/godswood#953). Its `uv.lock` was stale, not the stack: at godswood's locked versions (pydantic-core 2.46.4, cffi 2.0.0, markupsafe 3.0.3, regex 2026.7.10, hiredis 3.4.0, jiter 0.15.0) PyPI has no cp315 wheel, and the builder stage has no compiler. The current release of each (pydantic-core 2.50.4, cffi 2.1.1, markupsafe 3.0.4, regex 2026.11.15, hiredis 3.5.0, jiter 0.19.0, uvloop 0.23.0, httptools 0.9.0, psycopg-binary 3.3.9) ships cp315 wheels, read from PyPI 17/11/2026, and casefile, caspo, earworm, eight, library and portcullis already lock them and build. The hold stays retired; a wheel gate would only repeat what `uv sync` reports.

### Changed

- **The change pipeline lives here** (consumers: master-project, radar-hooves/master-project#460; thoth, supacrawl and pebblestone cannot call master's private copy). `.github/workflows/change.yaml`, `.github/actions/change/` (with `plan_test.py`, run by `change-pipeline.yaml`) and `.github/actions/setup-uv/` are moved from master-project, with host names, private issue refs and private doc pointers reworded. Callers use `radar-hooves/app-factory/.github/workflows/change.yaml@main`; the template's and the desktop skeleton's `change.yaml` now do. Master's copy stays until every caller has moved.

- **The desktop skeleton's dev profile splits debug info out** (`split-debuginfo = "unpacked"` in `src-tauri/Cargo.toml`). Every test binary links the whole app library; in Thoth eight such links at once held 3.9 GB and the kernel killed a 6 GB runner unit. With the debug info in side files the linker skips it, and a debugger still reads them. Measured on atlas at 8 CPUs, cold: oom-kill at 6 GB before, success at 4 GB after.

### Consumer must change

- A stamped app takes the new `change.yaml` caller (one `uses:` line) and a regenerated `.template-parity.json`; until it does, it keeps calling master's copy.
- `Cargo.toml` is app-owned: an existing app adds the `[profile.dev]` lines itself (Thoth and Bragi have).
- An app whose `backend/uv.lock` predates the Python 3.15 move runs `uv lock --upgrade` before its first image build on 3.15, so every locked package resolves to a release with a cp315 wheel. Pebblestone (locked at pydantic-core 2.46.4) is in godswood's position; wordhoard's lock already resolves.

## [2026.11.57] - 2026-11-16

Needs: a desktop app's test build that fits a 6 GB CI runner (consumers: thoth, bragi, via thoth's holistic review, radar-hooves/thoth#208).

### Changed

- **The desktop skeleton's library is an `rlib` alone** (`src-tauri/Cargo.toml`). `staticlib` and `cdylib` are the outputs iOS and Android link; a desktop app's `main.rs` links the `rlib`. In Thoth the two cost every test build a 1.16 GB static archive and a 261 MB shared library that nothing read.

### Fixed

- **`update-kit-hash.sh` matches `kitHash` at any indentation** and keeps it on rewrite. It anchored on two spaces; the stamped `flake.nix` indents it eight, so on a real stamp it reported "no kitHash" and `--check` passed without checking. Tested against the skeleton's own line, with `nix` stubbed (consumers: thoth, bragi, radar-hooves/thoth#213).
- **The desktop skeleton stamps its own `src/test/setup.ts`**, no longer a symlink to the web template's, which imports a `mocks/app-state.svelte` a desktop stamp does not have, so vitest could not load. `setup.test.ts` still links the template's, as it asserts only the shims (consumers: thoth, bragi).

### Added

- **`bump-version.sh` refuses a regression and a stray declaration.** The version must exceed both `package.json`'s and the last tag (a tag-only check accepts a reset of untagged commits), and no other tracked file may declare the outgoing version as `version = "X"` or `"version": "X"`; `CHANGELOG.md` and the lockfiles are exempt. Carried from Thoth's script and its cases into `tests/desktop/test_bump_version.py` (consumers: thoth, bragi).

### Consumer must change

- `Cargo.toml` is app-owned, so an existing app sets `crate-type = ["rlib"]` itself (Thoth and Bragi have).
- Thoth and Bragi take the skeleton's `bump-version.sh` guards (dropping their own copy and its tests) and its `src/test/setup.ts`; `update-kit-hash.sh --check` now really checks, so a stale `kitHash` that passed before fails until refreshed.

## [2026.11.56] - 2026-11-16

Needs: Thoth and Bragi become desktop stamps the factory reaches (radar-hooves/app-factory#138; consumers: thoth, bragi, via thoth).

### Added

- Desktop skeleton: `scripts/bump-version.sh` (`package.json` is the one version; it sets `Cargo.toml`, `Cargo.lock` and `tauri.conf.json`, and `--check` fails on a difference) and `scripts/update-kit-hash.sh`.
- Desktop skeleton `flake.nix`: `packages.default` (`cargo-tauri.hook`, `fetchPnpmDeps`), present once both lockfiles are committed; its version is read from `package.json`, and the kit crates' `outputHashes` are derived from `Cargo.lock` and share one `kitHash`.
- `docs/design/desktop-skeleton.md`: the version and hash rules, and what `copier update` onto an existing desktop app needs (answers file, parity record, where each departure goes).

### Fixed

- `docs/design/desktop-layer.md` no longer says Thoth and Bragi call local traffic-light modules; `desktop-skeleton.md` no longer says the skeleton lists `desktop-ci.yaml`.

### Consumer must change

- thoth, bragi: nothing on the pin. First stamp the app (`docs/design/desktop-skeleton.md` §Moving an existing app onto the stamp) to take these files; their `flake.nix` stays theirs, so each moves its kit hashes to `kitHash` by hand once.

Needs: window hooks and one store for several services (radar-hooves/app-factory#140; consumers: bragi, thoth, via thoth).

### Added

- `desktop_shell::window` 0.4.0: `setup_with` (each close request put to a `hide_on_close` callback; `false` lets the close proceed), `plugins_with` (the window a second launch raises, and a `tracked` filter scoping `tauri-plugin-window-state` to the labels it accepts) and `on_run_event_with` (the window a Dock reopen raises). `plugins`, `setup` and `on_run_event` are these with today's behaviour: hide on close, raise the managed window, track every window.
- `SecretStore::with_service(name)`: another service in the same file under the same lock, reading entries earlier releases wrote under that name.

### Fixed

- The 2026.11.54 line that `for_app` reads Bragi's entries as they are was wrong: `for_app` keys them under the bundle identifier, Bragi's are under `bragi-jellyfin`, `bragi-llm`, `bragi-subsonic` and `bragi-music-service`.

### Consumer must change

- bragi: build one `SecretStore::new("bragi-jellyfin", path)` and take the rest with `with_service` (one lock, no lost write across services); adopt `window::setup_with` (hide only when its close-to-tray setting is on, or off macOS never), `plugins_with` and `on_run_event_with` raising its active window.
- thoth: take the pin. Its `plugins` call tracks every window, so with four windows (`main`, `recording-indicator`, `history`, `prompt-guide`) it moves to `plugins_with(builder, |app| window::show(app, "main"), |label| label == "main")` to save and restore the managed window alone.

## [2026.11.55] - 2026-11-16

Needs: the weekly major upgrades (radar-hooves/app-factory#108), the template's frontend devDependency majors Renovate cannot see (wordhoard#3), one Node baseline, and a stale Python hold. Consumer: master-project's weekly major-upgrade run, via wordhoard.

### Changed

- **Frontend devDependency majors** (template): `globals` ^17, `jsdom` ^31, `stylelint` ^18, `stylelint-config-standard` ^41, `@types/node` ^26. The kits take `jsdom` ^31 and `@types/node` ^26.
- **One Node baseline, 26** (LTS since October 2026): the Dockerfile's frontend stage was already `node:26-slim`; the factory's CI now sets up Node 26 too, and the factory's own `renovate.json` no longer holds Node, `@types/node` or `actions/node-versions` below it. The stamped `renovate.json` carries no Node hold, so the two now say the same thing.
- **The Python 3.15 hold is retired** from the stamped `renovate.json`: psycopg-binary 3.3.9 ships cp315 wheels and the template has been on Python 3.15 since 2026.11.51.

### Held

- **keyring 4** (`desktop-shell`): not a bump but a new architecture (`keyring` is now a sample app; apps use `keyring-core` plus a per-platform store crate, and the `windows-native` and `sync-secret-service` features are gone). That entries 2026.11.54's `SecretStore` wrote with keyring 3 read back unchanged under the new Secret Service and Credential Manager stores is not shown, and a failure would sign every user out, so keyring stays on 3.
- **tauri-action v1**: breaking changes to the release path (`latest.json` download URLs now use the GitHub API URL, `.app.tar.gz` names carry the version, the action fails if `draft: true` meets a non-draft release). The skeleton's release cannot be run from here, so it stays on v0.

### Consumer must change

- A stamped web app takes the new `package.json` devDependencies by `copier update`, then `pnpm install`, and regenerates its `.template-parity.json`. Its CI and dev Node should be 26 (jsdom 31 and stylelint 18 need `^22.22.2 || ^24.15.0 || >=26`). `stylelint` 18 and `jsdom` 31 can change lint results and computed styles: run the app's own suite once.
- An app that copied the Python 3.15 hold into its own `renovate.json` deletes it.

## [2026.11.54] - 2026-11-15

Needs: the desktop layer's four gaps from Thoth's holistic review (radar-hooves/app-factory#139, #135, #136, #137; consumers: thoth, bragi, via thoth).

### Added

- **A tray fault is reported** (#139): `guard_tray` logs on `desktop_shell::tray` (`TRAY_TARGET`), and `tauri-plugin-telemetry` 0.3.0 allows `desktop_shell` itself, so a tray that fails to build reaches the log store.

- **Secret storage** (#135): `desktop_shell::secrets` 0.3.0: `write_private(path, bytes)` (a `0600` temporary file made with `create_new`, synced, renamed over the target; a new directory `0700`) and `SecretStore` (service, key, value: the native keyring in a Linux or Windows release build, a `0600` JSON file at `credentials.json` in the app's data directory on macOS and in every debug build, per `rules-library/stacks/tauri.md`; `for_app` takes the identifier as the service; a corrupt file is an error, never an empty store).
- **The main window, managed once** (#136): `desktop_shell::window` 0.3.0 on the official plugins: `plugins(builder, label)` (single-instance, whose second launch shows and focuses the first; window-state without `VISIBLE`), `setup(app, label, start_minimised, min)` (a window saved on a gone display fitted back, hide-on-close, start minimised) and `on_run_event` (Dock reopen). The desktop skeleton uses it, builds then runs with the event callback, declares `tauri-plugin-window-state` and grants `window-state:default`.
- **Command spans mark the IPC boundary** (#137): `tauri_plugin_telemetry::invoke_handler(generate_handler![..])` opens one `ipc_command` span per webview call, named by Tauri's own message, with no arguments read.

### Changed

- `traced`, `traced_sync`, `traced_sync_value` now open a `command_body` span, no longer `ipc_command`: the name is the boundary's alone.

### Consumer must change

- #139: an app takes the new pin; nothing else.
- #135: Thoth replaces `write_private_file` with `desktop_shell::secrets::write_private`, its three callers keeping their own error text. Bragi replaces `credential_store.rs` with `SecretStore`; its keyring entries and its macOS `credentials.json` (service, key, value) are read as they are only under their own service names, which 2026.11.56's `with_service` serves (`for_app` keys everything under the bundle identifier and does not read Bragi's `bragi-*` entries). Bragi's `keyring` dependency moves to the kit.
- #136: both apps delete their own single-instance, hide-on-close, reopen and start-minimised code and call `desktop_shell::window`. Thoth gains the window-state plugin and `window-state:default` in its capability; Bragi drops its `window.rs` rectangle maths and its window-state registration. An app that has a second window (Bragi's MiniPlayer) keeps its own `show` for it.
- #137: both apps wrap `generate_handler!` in `tauri_plugin_telemetry::invoke_handler` and delete the `traced*` wrapper from every command that wants no body time (146 sites in Thoth, 123 in Bragi); a Tempo query or dashboard on `ipc_command` children, `outcome` or duration now reads `command_body` for the commands that keep a wrapper.

## [2026.11.53] - 2026-11-15

Needs: a desktop app updates itself from its own signed releases, built once for every Tauri app (radar-hooves/app-factory#133; consumer: bragi, from thoth's holistic review, via thoth).

### Fixed

- The updater's first cut: a release now fails unless the tag is `v` plus `tauri.conf.json`'s version (`latest.json` carries the config's, so a mismatched tag told every install it was current); macOS bundles are verified by `scripts/tauri-release.sh` before `tauri-action` uploads; `report_update_check` takes two booleans and no webview text, and a failed check is a warning on the command target; the release header comment reads.

### Added

- **Desktop self-update** (`docs/development/desktop-updater.md`): `@poodle64/ui` 2026.11.12's `./updater` (check, download, install, relaunch, six-hourly re-check); `tauri-plugin-telemetry` 0.2.0's `report_update_check`, in `telemetry:default`; and in the desktop skeleton the updater and process plugins, `updater:default` and `process:allow-restart`, `plugins.updater` (endpoint from the project name, an empty pubkey the app fills with its own), the layout starting the checks, and a `release.yaml` that builds, signs and publishes with `latest.json` through `tauri-action`, refusing an empty pubkey or missing secrets.

### Consumer must change

- Every file above except `scripts/tauri-release.sh` is app-owned (`release.yaml` included) and skipped by `copier update`: an existing desktop app takes the lines by hand, mints its own keypair and sets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (`docs/development/desktop-updater.md` §What an existing app changes). A Nix-built app refreshes its `outputHashes` for `tauri-plugin-telemetry-0.2.0`.
- A fresh desktop stamp's release fails until the app sets `plugins.updater.pubkey`; its dev and local builds are unaffected.

## [2026.11.52] - 2026-11-15

Needs: Renovate's weekly dependency PRs (radar-hooves/app-factory#107, #64) failed `Build, test and type-check` and `Drive @poodle64/ui in a real browser`; the factory takes what they propose (radar-hooves/master-project, via foreman).

### Changed

- **kits/typescript dependencies:** pnpm 12.18.0, shiki 4.6.0, `@lucide/svelte` 1.69.0, style-dictionary 5.8.0, vitest 5.1.0 and their transitive updates. #64 was stale behind main (it reverted landed work) and is superseded.

### Fixed

- `@poodle64/librarian` tests: shiki 4.6 inflates its wasm through `Blob.stream()`, which jsdom's `Blob` lacks; the test setup uses Node's `Blob`.
- `@poodle64/ui` browser drive: the "does not print" texture check demanded `#fff`, but the shell's own print rule strips the region's background with `!important`, so it prints as the paper (transparent). The check accepts either; the failure predates the dependency bump.

No stamped-app change.

## [2026.11.51] - 2026-11-15

Needs: the estate moves to Python 3.15 in one change, the factory first (radar-hooves/master-project#455; core-memory's Renovate PR moved one Dockerfile stage and the image failed its smoke with `No module named 'uvicorn'`).

### Changed

- **Python 3.15 everywhere the template names a minor:** both Dockerfile stages' base images (`uv:python3.15-trixie-slim`, `python:3.15-slim-trixie`), the base interpreter's `pip`/`setuptools` strip and the `.venv/lib/python3.15/site-packages` copy target, `backend/.python-version`, `requires-python`, ruff `target-version`, mypy `python_version`, the pre-commit `python:` default, the README prerequisite, and the same in the factory's own kits, `ruff.toml`, pre-commit and kit publish workflow. The `renovate.json` hold on Python 3.15 is removed.
- `uv.lock` (kits workspace) re-resolved for `>=3.15`, with `pydantic-core` 2.50.4 (the first locked release with a cp315 wheel).

### Consumer must change

- `copier update`, then regenerate `.template-parity.json`, then `uv lock` (an app's lock must carry cp315 wheels: `pydantic-core` >= 2.50, `psycopg-binary` 3.3.9). An app's own Dockerfile stages move together or not at all: the venv is built by the builder's interpreter and copied into the runtime stage, so a runtime on another minor fails with `No module named 'uvicorn'` (reproduced here).
- `pyyaml` 6.0.3 publishes no cp315 wheel; it builds from its sdist (about 45 s, no libyaml, which the allow-list loader does not use). The host's uv must hold a stable 3.15 for that build: uv's managed 3.15.0b2 segfaults it.

## [2026.11.50] - 2026-11-15

Needs: code and comments state what is required, never who ruled it (godswood, radar-hooves/godswood#945).

### Changed

- Comments and docstrings only, no behaviour change: the operator-ruling attributions are rewritten as the requirement they state, across `template/` (`exchange.py`, `app-frame.svelte`, `shell.test.ts`, `lib/agent/chat.ts`, `chat/[persona]/+page.svelte`, `workspace-menu.svelte`, `check-layout-ownership.mjs`, `check-ui-drift.mjs`), the TypeScript kits (`ui`, `console`, `librarian`), the `telemetry` Rust kit and the desktop release workflow. Issue references are kept.

### Consumer must change

- `copier update` (the stamped files change; regenerate `.template-parity.json` as every update does). `frontend/src/app.css` is app-owned (`_skip_if_exists`): an attribution there is the app's own to rewrite.

## [2026.11.49] - 2026-11-15

Needs: an app carrying master's change pipeline passes actionlint with no parity exception (pebblestone, radar-hooves/master-project#413); a code-only commit should not rebuild the frontend (pebblestone); a consumer sets the android launcher icon's background per app and changes it later, without a parity exception (rootstock, radar-hooves/rootstock#244, #129).

### Changed

- **`.github/actionlint.yaml`** (template and factory): runner labels are master's own list, `household, light, macos, atlas, titan, mimir`. Master's `change.yaml` runs on `light`; the template's list lacked it.
- **`skeletons/android`**: the adaptive-icon frame reads `@drawable/ic_launcher_background`, a first-stamp drawable under the app-owned `drawable/` (default `#2E7D49`). `values/colors.xml` is removed. The frame stays the factory's.

### Refused

- Build SHA out of the frontend layer: the template already does it. `GIT_SHA` is read only by the final `ARG`/`ENV REVISION`, after every `COPY`, and no `VITE_BUILD_SHA` exists, so a code-only commit hits the frontend layer cache. pebblestone's `ENV VITE_BUILD_SHA` before `pnpm build` is its own; it drops it on its next re-stamp.

### Consumer must change

- Every stamped app: nothing to set; regenerate `.template-parity.json` on `copier update`. portcullis may retire its `.github/actionlint.yaml` variant (`atlas` is now listed).
- rootstock: bump the pin to `v2026.11.49`; `copier update apps/<name>` adds `drawable/ic_launcher_background.xml` (only if absent) and deletes `values/colors.xml`. The icon generator writes the disc colour as `<shape android:shape="rectangle"><solid android:color="#RRGGBB"/></shape>` in that drawable; drop the `parity:src/main/res/values/colors.xml` exceptions; any `@color/ic_launcher_background` becomes `@drawable/ic_launcher_background`.

## [2026.11.48] - 2026-11-15

Needs: system/health's 503 body no longer names the database host, port or name (portcullis, radar-hooves/portcullis#280; app-factory#116); a migration may use `autocommit_block` on a replay from an empty production-named database (godswood, #111); the test conftest logs through a named logger (master-orchestrator, godswood lane, #126). #120 was already fixed by `3bed2967` in 2026.11.43.

### Fixed

- **`api/system/router.py`**: the 503 carries no `details`; the driver error is logged with `logger.exception`.
- **`alembic/env.py`**: the guard's transaction is committed before `context.configure`, so `op.get_context().autocommit_block()` works.
- **`tests/conftest.py`**: `logger = logging.getLogger(__name__)` in place of three root `logging.warning` calls.

### Consumer must change

- Every stamped app: nothing to set. Each takes the three files on its next `copier update` and regenerates `.template-parity.json`.

## [2026.11.47] - 2026-11-14

Need: the android skeleton's activity lacked the portrait default every Rootstock app declares, so rootstock's tuner added it by hand. Consumer: rootstock (radar-hooves/rootstock), via foreman.

### Changed

- **`skeletons/android` `AndroidManifest.xml`**: `MainActivity` declares `android:screenOrientation="portrait"`.

### Consumer must change

- rootstock: bump the pin in `stamp/build.gradle.kts` to `v2026.11.47`. Apps already stamped: `copier update apps/<name>`; tuner already carries the line.

## [2026.11.46] - 2026-11-14

Need: every Rootstock Android app stamped from the factory and updated from it per app, as web and desktop apps are (the operator's ruling, 14/11/2026). Consumer: rootstock (radar-hooves/rootstock), through its orchestrator.

### Added

- **`skeleton=android`, `skeletons/android/`**: rootstock's `stamp/skeleton/` module files, byte for byte, rooted at the module. `copier copy --data skeleton=android gh:radar-hooves/app-factory apps/<name>` from a rootstock checkout asks `project_name` (the module's directory, validated) and `project_title`; `copier update apps/<name>` updates that app alone, from the answers file it keeps. Neither needs `--trust`. `android_package` and `class_prefix` are derived. The skeleton owns `values/colors.xml` and `mipmap-anydpi-v26/ic_launcher.xml`; the rest is first-stamp (`_skip_if_exists`). Design: `docs/design/android-skeleton.md`.

### Changed

- `team_name`, `dark_first`, `density`, `frontend_port` and `description` are not asked of an android stamp. Web and desktop renders are byte-identical to 2026.11.45.

### Consumer must change

- Web and desktop apps: nothing.
- rootstock: `:stamp` renders `skeletons/android/` from tag `v2026.11.46` in place of `stamp/skeleton/`. Its renderer skips the answers-file template `{{ _copier_conf.answers_file }}.jinja`, which is copier's own Jinja. The module intent (`docs/product/modules/<name>/M01-module-intent.md`) and the sweep config (`tools/verify/screens/<name>.json`) sit outside the module, so a stamp does not write them; they join `rs-01-new-app`'s shared-tree steps.

## [2026.11.45] - 2026-11-14

Needs: one place in every app where a list is reshaped, the same everywhere, lifted from godswood's ledger, whose Columns menu already groups its transactions; wordhoard's Words page grouped by the replacement each word becomes. And an app's whole icon set linked without a parity exception, for wordhoard's new mark (wordhoard `200342085`). Consumers: wordhoard and godswood, through the master orchestrator (the operator, 14/11/2026).

### Added

- **`@poodle64/ui` 2026.11.10: `RecordList` `groupings`**, the viewer's choice of grouping in the Columns menu beside the columns, as the Ledger's periods are; None after the last, the first the default, kept in `preferences.group`. The Columns menu is the one place a Ledger or a RecordList is reshaped: columns, then Group by, then Reset. Sort stays on the heads, Find stays the module's. The stamp pins `^2026.11.10`.
- **`frontend/static/manifest.webmanifest`**, stamped from `project_title` with the two icons below, then the app's (`_skip_if_exists`).

### Changed

- **`app.html` links the app's icon set** from its own `frontend/static/`: `favicon.svg`, `favicon.png` (32px), `apple-touch-icon.png` (180px) and `manifest.webmanifest`. No 16px PNG: a browser that draws SVG draws the mark at 16px, and one that does not scales the 32px.

### Consumer must change

- `copier update` and regenerate `.template-parity.json` (`app.html` changed). Supply `favicon.svg`, `favicon.png` and `apple-touch-icon.png` in `frontend/static/`: a missing one is answered with the SPA shell, which the browser skips for the next icon. wordhoard drops `favicon-16.png`, which nothing links.
- wordhoard: `@poodle64/ui` `^2026.11.10`, and the Words page's `group={(r) => letterOf(r.title)}` becomes `groupings`: the letter first, then the replacement (`r.row.value`, `order: 'label'`; a spelling, which has none, under a label of its own); its kept preferences gain `group`.
- godswood: nothing for the ledger, whose menu is unchanged. A RecordList that should let the viewer regroup trades `group` for `groupings`; a `DataTableTanstack` that wants the menu becomes a RecordList.

## [2026.11.44] - 2026-11-14

Need: a stamped app files its feedback reports as GitHub issues with no hand step. Consumer: master-orchestrator (night shift 14/11, master-project#335).

### Changed

- **`github_repo` is a copier answer, default `radar-hooves/<project_name>`** (web skeleton). `FeedbackSettings.github_repo` defaults to it, so every app files to its own repository from the stamp; `<APP>_GITHUB_REPO` overrides it per host, and an empty value turns filing off.
- **An app with filing off says so.** `create_app` logs a warning at start, and `GET /api/system/health` gains `feedback` (`files to owner/name`, `disabled: no github_repo set, reports stay received`, or `not carried` where the app omits the slice). Reports are still stored `received`, never dropped.

### Consumer must change

- `copier update` takes the new `github_repo` default (answer it only where the repo is not `radar-hooves/<name>`) and regenerate `.template-parity.json`. An app whose own feedback module ignores `github_repo` keeps its own behaviour until it drops that module. The app's token must be grantable: filing vends `github-feedback` from the broker, so an app whose broker identity lacks it sets `<APP>_GITHUB_TOKEN` or gets the grant, else reports stay `received` with the error on the row.
- `frontend/src/lib/api/schema.d.ts`: `HealthResponse` gains `feedback: string` (app-owned file; regenerate).

## [2026.11.43] - 2026-11-13

Need: a fresh stamp must commit clean whatever the app is called. Consumer: wordhoard's scaffold (master-project#454); its `test_alerts_api.py`, `test_db_session_commit_ordering.py` and `test_mcp_person_gate.py` were rewritten by the app's own ruff hook.

### Fixed

- **Import order of `tests` no longer depends on the app's name.** `tests` was first-party beside the app package, so ruff's isort sorted it by name: before an app named after "tests" (wordhoard), after one named before it (the selftest's `factory_selftest`, which is why CI never saw it). `pyproject.toml` now sets `known-local-folder = ["tests"]` (own import group, always last) and nine test files render with the blank line that group needs.

### Consumer must change

- `copier update` (or `converge-to-template.py --apply`) and regenerate `.template-parity.json`; an app that hand-sorted these imports drops its parity exceptions for `test_alerts_api.py`, `test_db_session_commit_ordering.py`, `test_mcp_person_gate.py`.

## [2026.11.42] - 2026-11-13

Need: a checkout that will never run its backend (a read-only steward clone) enters its directory under direnv with the committed `.envrc` unmodified. Consumer: godswood's steward clone on macintosh-mandy (its devpi credential is not held there, so `uv sync` cannot succeed; a hand-edited `.envrc` blocked checkout-sync's fast-forward).

### Changed

- **`.envrc` skips the `uv sync` and venv block when `no-backend` exists in the repo's git directory.** Opt out with `touch "$(git rev-parse --git-common-dir)/no-backend"`: untracked, so no tracked file changes, and a worktree inherits its primary checkout's choice. `.envrc.local` and the `ANTHROPIC_*` unset still run, last. Dev boxes behave as before.

### Consumer must change

- Regenerate `.template-parity.json` (`converge-to-template.py --apply`). A steward clone creates the marker once.

## [2026.11.41] - 2026-11-13

Need: one list of the files an app owns, and it is the factory's (operator's ruling at Sitting 14, master-project#454). Consumer: master-orchestrator.

### Changed

- **`_skip_if_exists` is the app-owned set.** The parity gate reads it, at the factory version the app is stamped from, in place of the rule's `sanctioned-per-app` block. It gains what the block held that a stamped app diverges on: `CHANGELOG.md`, `frontend/src/app.css`, `backend/pyproject.toml`, `frontend/package.json`, `backend/.env.example`, `backend/system-packages.txt`, `backend/alembic/versions/`, the scaffold slice (`api/example/`, `config/sections/example.py`, `tests/test_example.py`, `example.spec.ts`), `backend/tests/test_workspaces_api.py`, `frontend/src/lib/api/schema.d.ts`, `config/actors.yaml`, `app_hooks.py`, `app_fixtures.py`, `app-web-server.ts`, `app-proxy.ts` and `.mcp.json`. A trailing slash names a directory. Everything else stamped is a carbon copy.
- `variants.yaml` drops portcullis's `shell.ts`, now on the list.

### Consumer must change

- Regenerate `.template-parity.json` (`converge-to-template.py --apply`): it now carries `app_owned`, and the gate refuses a manifest without it. Delete the `parity:` exception lines for `frontend/src/lib/shell.ts` and `.github/renovate-app.json`.
- `frontend/src/lib/app-frame.svelte` is the factory's, byte-identical: an app still carrying its own takes the factory's copy.

## [2026.11.40] - 2026-11-11

Need: a stamped app accepts connections only on the network its front door reaches it on; every other network it joins (telemetry, cortex, mcpnet) is outbound-only. Consumer: yggdrasil#438 (a throwaway container reached caspo on cortex and mcpnet after .39), app-factory#109.

### Fixed

- **`gunicorn.conf.py` binds an allow-list, not a deny-list: loopback and the interface on the front door's network.** .39 bound every address except the collector's, so an app on cortex and mcpnet answered both; for an app that had pinned its listener (caspo, godswood's `*_LISTEN_ADDRESSES`) it was a step back. The front door's network is the interface whose subnet holds an entry of `<APP>_TRUSTED_PROXY_NETWORKS` (the deployment already names the front door's address there), else the one holding the address `FRONT_DOOR_HOST` resolves to (default `nginx`, the service name in the atlas, titan and mimir front-door stacks). Docker answers a name only from a network the two share, but it answers with ONE: the front door's first-joined, measured on Docker 29.9.1 and independent of the app's order or alphabet. A front door on cortex and mcpnet as well as the app's own network (caspo's case) can therefore name the wrong one, so a declared trusted-proxy entry wins; an entry broader than an interface's subnet matches nothing. No address is pinned, no compose change per app. The collector special case is gone: the telemetry network is simply not the front door's. Traces are untouched (the app dials out).
- Considered and not built: a bind by named interface (the name is not stable across Docker versions), a per-app listen-address setting (needs a pinned IP), a source-IP check in the app (accepts the connection first), a per-network alias on the front door (a change in every host's stack).
- `tests/test_gunicorn_bind.py` covers the cases. `tests/listener/proof.sh` runs in the self-test on three real Docker networks, twice (front door found by name; front door multi-homed so the name resolves to the wrong network and the declaration decides): the front door's network answered, the telemetry and the third network refused, a trace delivered to the collector.

### Consumer must change

- **A start-time refusal.** The app now resolves the front door at start: it waits 30 s for `FRONT_DOOR_HOST` (default `nginx`) to resolve and then exits (the restart policy retries once the front door is up), and exits when the front door's address is on none of the app's networks. It never falls back to every address: a loopback-only listener would stay up and unreachable, a restart loop is seen. A host whose front door service is not called `nginx` sets `FRONT_DOOR_HOST`; a deployment fronted by nothing sets it empty to listen on every address. Every deployment verifies, before its merge, that the front door shares a network with the app.
- **A front door on more than one network the app joins** (caspo: caspo, cortex, mcpnet) sets `<APP>_TRUSTED_PROXY_NETWORKS` to the front door's address on the network it reaches the app on (caspo already does: `172.41.0.100/32`); without it the name may resolve to another network and the app is unreachable from the front door.
- **Pinned apps:** caspo and godswood drop their `*_LISTEN_ADDRESSES` and the pinned address behind them.
- `compose.yaml` and `.github/image-smoke.sh` set `FRONT_DOOR_HOST=` empty (no front door beside a local build). Take them, `gunicorn.conf.py`, `tests/test_gunicorn_bind.py` and `backend/.env.example`, and regenerate `.template-parity.json`: a copier update, nothing else.

## [2026.11.39] - 2026-11-10

Need: a stamped app answers only on the network its front door reaches it on, not on the shared `telemetry` network it joins to dial the OTLP collector. Consumer: yggdrasil#438 (earworm#96 M2), app-factory#109.

### Changed

- **`gunicorn.conf.py` binds every address the container holds except the one on the collector's network, in place of `0.0.0.0`.** `listen_addresses()` resolves the host of `OTEL_EXPORTER_OTLP_ENDPOINT`; Docker's resolver answers a name only from a network the two share, so the collector's address names the telemetry interface and the listener leaves it unbound. Loopback (the healthcheck) and every other network stay bound. Traces are untouched: the app dials out and needs no listener there. No address is pinned and no setting is added. Considered and not built: a bind by named interface (the name is not stable across Docker versions), an `*_LISTEN_ADDRESSES` setting (needs a pinned IP, which the compose rule forbids), a source-IP check in the app (accepts the connection, trusts a CIDR list a deployment sets broadly), and an OTLP relay sidecar per app (one more container to run for each app).
- Unset endpoint, or a collector reached by a route rather than a shared subnet: `0.0.0.0`, as before. `tests/test_gunicorn_bind.py` covers the cases; `tests/listener/proof.sh` runs in the self-test on two real Docker networks: own network answered, telemetry network refused, trace delivered.

### Consumer must change

- **A start-time refusal.** With `OTEL_EXPORTER_OTLP_ENDPOINT` set, the app waits 30 s for the collector's name to resolve and then exits (the restart policy retries), and it exits when the collector is the app's only network. A deployment that sets the endpoint to a collector that is not running must start the collector or unset the endpoint. Verify per host that the front door and the app share a network that is not the collector's.
- Take `gunicorn.conf.py` and `tests/test_gunicorn_bind.py`, and regenerate `.template-parity.json`: a copier update, nothing else. caspo and godswood may drop their `*_LISTEN_ADDRESSES` override.

## [2026.11.38] - 2026-11-10

Need: a 2xx reply whose body is not JSON comes back as `{ error }`, not a rejection. Consumer: radar-hooves/eight (round 12, #290).

Need: the factory carries none of python-basics' `asyncio.gather` and process-level `basicConfig`. Consumer: master-project#423.

### Changed

- **`db/stamp.py` configures logging through `configure_logging()`, not `logging.basicConfig`.** Its one warning (`--force` on a production database) now prints as the household JSON line instead of a bare message.
- **Template tests `test_agent_jobs_api.py` and `test_workspaces_api.py`, and the kit's `agent-common` `test_bridge.py`, use `asyncio.TaskGroup` in place of `gather`.** A failing task now cancels its siblings and raises an `ExceptionGroup`; a failure fails the test either way. The watchers test keeps its poll timeout through `asyncio.timeout`.
- No `Optional`, `TypeVar`, unnamed logger or library-side logging configuration was found in `template/`, `kits/` or `skeletons/`. The quoted-name loggers (`alembic.roles`, `alembic.rekey`, `<package>.security`) are deliberate shared channels.

### Fixed

- **`client.ts`: a 200 whose body is not JSON (a proxy's HTML page, an empty body on a JSON route) returns `{ error: { error: 'invalid_response', message: 'The API sent a reply that could not be read.' } }`, status 502**, through a new `unreadableReplyMiddleware`. openapi-fetch parses a 2xx body after every hook, so `errorNormaliserMiddleware` (onError) never saw it and the call rejected, leaving a page that awaits `{ error }` in its last good state. 204/205, HEAD, a declared zero length and a call with `parseAs` other than `json` are untouched. `error.ts` titles the new code "Unreadable response". A test drives a real HTML 200 and an empty 200 through the client.

### Consumer must change

- Take `client.ts`, `client.test.ts` and `error.ts`, and regenerate `.template-parity.json`: a copier update to this tag, nothing else.
- Take `db/stamp.py`, `tests/test_agent_jobs_api.py` and `tests/test_workspaces_api.py`, and regenerate `.template-parity.json`: a copier update, nothing else.

## [2026.11.37] - 2026-11-10

Need: library's three `.canonical-exceptions` lines for app-factory#72 item 3 (a per-route timeout), #81 (the test Postgres's connection ceiling) and the refused-identity log line. Consumer: radar-hooves/library (master-project#431, app-factory#72, #81); #82's pins for master-project#445.

Also, for master-project#406: app-factory#32 and #41.

### Added

- **`set_value` / `reset_value` (`app_slices.settings.service`) take `machine_actor=<name>` in place of `actor_user_id`** (app-factory#41). A machine caller on the embedded `/mcp` has no `users` row, so the library passed `actor_user_id=None` and the change was recorded with no actor. Exactly one of the two is required (`ValueError` otherwise); `setting_changes.changed_by_machine` records the name and the history's `changed_by` shows it. New migration `e2a8b4c6d1f7`. **Consumer must change:** an app taking this by `copier update` repoints the migration's `down_revision` at its own head; the library drops its `# type: ignore[arg-type]` and passes its caller's name.
- **`frontend/src/lib/api/slow-paths.ts` holds `SLOW_PATHS`**, the per-route timeout budgets (milliseconds, by schema path), and `client.ts` reads it. The map was an empty `const` in the factory-owned `client.ts`, so an app needing 180s for one retrieval route had to fork the file. An app extends it in its own `app.ts` with `Object.assign(SLOW_PATHS, { ... })`; `client.ts` imports `app.ts` for that effect. An `app.ts` that never mentions it is correct, so no app edits anything to take this. A test drives the budget through the real client.

### Changed

- **`tests/conftest.py`: a failed stop of the test Postgres keeps its metadata file and logs the container id and `org.testcontainers.session-id`**, removing the file only after a successful stop. It was unlinked first, so a stop that timed out under load left a running container nobody could attribute. Consumer: radar-hooves/eight (#303 review).
- **`require_app_module` refuses with "This needs an entitlement to the app itself; an account admitted to a chat alone has none"** (app-factory#32), not "the people in this app", which fitted only `/users/`. **Consumer must change:** mission-command drops its wording exception.
- **`mcp/auth.py`: the refused-identity warning logs `client=<12 hex of sha256(client_id)>`**, not the raw `client_id`. redactyl reads a client id as a token and masked it, so the line that should name the failing identity said `<redacted>`; the hash is stable per caller.
- **`tests/conftest.py`: the test Postgres starts with `max_connections=400`.** The container's default of 100 is exhausted at `-n 8` by any suite of size ("too many clients"); one higher default, no setting.
- **`frontend/package.json`: `@playwright/test` 1.64.1 (was 1.58.2) and `impeccable` 3.6.1 (was 3.5.0)**, the highest each stamped app already declares, so an app in step with the factory fails no dependency floor. The factory's own `renovate.json` regex manager now reads `@playwright/test`, `impeccable` and `@poodle64/librarian` beside the two design-system floors (librarian had no rule), and holds impeccable below 4 as the stamped `renovate.json` does.

### Consumer must change

- Take `client.ts`, `slow-paths.ts`, `client.test.ts`, `mcp/auth.py`, `tests/conftest.py`, `tests/test_mcp_auth.py` and regenerate `.template-parity.json`.
- An app that edited `client.ts` for its own budget (library) moves its entries into `app.ts` as above and drops its parity exception.

## [2026.11.36] - 2026-11-09

Need: an app with `run_mode: source` must start on a release carrying `db/guard.py`. Its container mounts the checkout at `/srv/<app>` (so a `.git` sits above the package) but its image has no git binary, so 2026.11.33's guard raised `Cannot verify the checkout against origin ([Errno 2] ... 'git')` at the migration step and caspo's backend crash-looped. Consumer: master-project's weekly factory sweep (caspo reverted to v2026.11.28; godswood next).

### Fixed

- **`db/guard.py`: a container with no git binary passes.** The guard tells the two cases apart by who could have moved the checkout: a source-run app's container (`/.dockerenv` or `/run/.containerenv`, and no `git` on PATH) runs what its deploy unit put there; a seat or script on a checkout has git, or is not in a container, and is still compared with origin and refused. A container that has git, or a git-less host, is still refused on an unverifiable checkout.

### Consumer must change

- Take `db/guard.py` and `tests/test_db_guard.py`, and regenerate `.template-parity.json`. caspo and godswood (`run_mode: source`) update past v2026.11.35 to this release. No setting is added; the image still needs no git.

## [2026.11.35] - 2026-11-09

Need: Renovate's weekly major PRs on every stamped app move the image's frontend stage to `node:26-slim`, which ships no corepack, so `corepack enable` fails the image build on main while PR CI (which does not build the image) stays green. Consumer: master-project's weekly major-upgrade run (casefile#30, caspo#195, earworm#81, eight#150, godswood#939, library#159, portcullis#222).

### Changed

- **`Dockerfile`: the frontend stage builds on `node:26-slim` and installs pnpm with npm, at the version `frontend/package.json`'s `packageManager` declares.** The line reads the field (`node -p`, a `+sha` suffix dropped) instead of restating `pnpm@x.y.z`, so image and manifest cannot drift and Renovate's bump of the field alone moves both; `pnpm install --frozen-lockfile` is unchanged. Proven by stamping a scratch app and running `docker build --target frontend`: node v26.13.0, pnpm 12.16.1, `pnpm build` complete.

### Consumer must change

- Take `Dockerfile` and regenerate `.template-parity.json`. Close the app's open `node:26-slim` Renovate PR once converged: the Dockerfile already carries it. No setting is added.

## [2026.11.34] - 2026-11-08

Need: eight's study loop records decisions and outcomes in core-memory, a live write that is not a database write; from unmerged code they record evidence the deployed code never produced. Consumer: eight (radar-hooves/eight#240).

### Added

- **`db/guard.py`: `assert_checkout_on_default_branch(*, backend_dir=None)`, the checkout half of the guard as a public function.** Raises `ProductionWriteForbiddenError` unless HEAD is origin's default-branch HEAD and `backend/` is clean; a deployed image (no `.git`) passes, an unreachable origin refuses. `assert_can_write_to_database` calls it after its production-stamp checks, so the database path behaves as before (refusal messages now open "A live write is forbidden").

### Consumer must change

- Take `db/guard.py` and `tests/test_db_guard.py`, and regenerate `.template-parity.json`. eight calls `assert_checkout_on_default_branch()` from its study script in place of its own `assert_checkout_on_main`. No setting is added.

## [2026.11.33] - 2026-11-08

Need: eight's council seats wrote product rows to the live database from unmerged branches, and the deployed code could not read them. Consumer: eight (radar-hooves/eight#217); every stamped app runs seats and scripts against live databases alike.

### Added

- **`db/guard.py`: a database stamped production takes a migration only from a clean checkout of origin's default branch.** `assert_can_write_to_database` runs in `alembic/env.py` before the first migration. It compares HEAD with `git ls-remote origin HEAD` (the remote's own default branch, no fetch, no branch name assumed) and refuses on a mismatch, on any change under `backend/` (untracked included), or when origin cannot be reached. It passes untouched a deployed image (no `.git` above the package, so boot migrations run), a database not stamped production, one with no marker table (before its first migration), and one whose name contains `test`. Scripts that write by hand call it on their connection.

### Consumer must change

- Take `db/guard.py`, `alembic/env.py` and `tests/test_db_guard.py`, and regenerate `.template-parity.json`. eight drops its own `db/guard.py` and the `parity:backend/alembic/env.py` exception (radar-hooves/eight#217). No setting is added; the image needs no git.

## [2026.11.32] - 2026-11-08

Need: godswood's #928 security slice found two holes in kit files it rightly did not edit: any workspace owner could force a membership on any user (M7), and a 5xx body carried raw `str(e)` from about 39 raise sites (F-23). Consumer: godswood, through master-project's orchestrator (#417).

### Fixed

- **A workspace membership is an invitation the invitee accepts (M7).** `POST /api/workspaces/{id}/members` now writes a `pending` row (`MemberRead`, with `status`). Nothing that resolves a workspace, authorises a request or counts owners reads a pending row, so an invitation changes no caller's workspace resolution (a machine caller's `X-Workspace-Id`-less call stays unambiguous) until the person accepts. New: `GET /api/workspaces/invitations` (the caller's own), `POST /{id}/invitation/accept` and `/decline` (only the invitee; anyone else gets 404), `POST /{id}/leave` (any member, never the last owner, never the caller's last workspace). `DELETE /{id}/members/{user_id}` on a pending row withdraws the invitation. The members page shows the invitations, a pending badge, Leave and Withdraw.
- **A 5xx body carries `error` and `message` only; `details` only under `settings.debug` (F-23).** A 4xx keeps its details (the workspace chooser reads them). The log already recorded them.

### Consumer must change

- Take `api/workspaces/*`, `exceptions.py`, `tests/test_workspaces_api.py`, `tests/test_error_bodies.py`, `lib/workspaces/workspace-members.svelte`, `lib/api/schema.d.ts` and `tests/e2e/workspaces.spec.ts`, and regenerate `.template-parity.json`.
- **Migration `5a3c9e71b2d4`** (factory branch, `depends_on` the barrier) adds `workspace_memberships.status` with every existing row `accepted`; no standing grant lapses. Its downgrade deletes pending rows first, since without the column they would read as grants. It reaches an app through `alembic upgrade heads`; an app on the barrier needs nothing repointed.
- **`workspaces.service.add_member` is gone**: `invite_member` then `accept_invitation` is the flow. An app whose own code calls `add_member` moves to it (measured 08/11/2026: casefile's `tests/mcp_tools/test_dispatchers.py` ×3, godswood's tests ×7 across seven files; no app's `src/` calls it). A test or script that POSTs `/members` and expects a seat accepts as the invitee next. An app's route-gating table lists the new routes (caspo's `test_route_gating.py`).
- Carrying the workspaces slice, so their next factory bump takes this: casefile, caspo, earworm, eight, godswood, library, pebblestone. portcullis omits it.
- Raise sites that read `details` from a 5xx body must read the log instead; none in the fleet is known to.

## [2026.11.31] - 2026-11-08

Need: a resumed agent job must not start an MCP server bound to an owner a rekey replaced. Consumer: godswood (#894), through master-project's orchestrator (#417).

### Added

- **`app_hooks.agent_job_resumable(spec: RunSpec) -> bool`**, asked by `jobs.send_message()` when no live run holds the job, before it reopens the row. False raises `jobs.StaleSessionError` (409), resumes nothing and leaves the row; the app starts the job again with `start()`, carrying the answer. Absent, every session resumes as before. `test_a_session_the_app_says_no_longer_binds_its_owner_is_never_resumed` covers both answers.
- `docs/development/uuid7-rekey.md` tells the window to define the hook or retire stored sessions.

### Consumer must change

- An app that resumes agent jobs after a rekey defines the hook (read its stored `mcp_config` against the active user and workspace) and catches `StaleSessionError` to start the job again. Take `jobs.py`, `jobs_models.py`, `app_hooks.py`'s docstring and the test, and regenerate `.template-parity.json`.

## [2026.11.30] - 2026-11-07

Need: the stamped `shell.spec.ts` failed 20 of its 24 cases on a fresh stamp (15 in godswood), and godswood's re-stamp lost its persisted rail choice. Consumer: godswood, through master-project's orchestrator.

### Fixed

- **`shell.spec.ts` looks for the page's heading where the shell puts it.** Since the 03/11/2026 shell ruling the page body carries no title: the last crumb names the page in the document's one `h1` (`data-testid="ds-page-heading"`, visually hidden) in the top bar's banner, outside `#ds-main`. The spec waited for a heading inside `#ds-main` and so failed `/settings/members`, `/settings/application`, `/chat`, the report-button and covered-control cases at all four sizes, and the API-link case. It now waits for that heading to name a page (the rail's row where the app has one, else the route's title) and for `#ds-main`. Reproduced on a scratch stamp (20 failed), 24 pass after.

### Added

- **The frame remembers the rail's open or folded choice** in `localStorage` (`ds-rail-collapsed`, per origin); `shell.railCollapsed` is only where it starts. `shell.test.ts` covers a reload.

### Consumer must change

- Take `app-frame.svelte`, `shell.test.ts` and `tests/e2e/shell.spec.ts` and regenerate `.template-parity.json`. An app with its own persisted rail store (godswood's `stores/shell.svelte.ts`) drops the local binding in the frame; its Cmd+B shortcut and other uses of that store are the app's.

## [2026.11.29] - 2026-11-07

Need: two starts against one Postgres server must not fail each other, and the roles doc must not promise a reload that a bind-mounted `pg_hba.conf` ignores. Consumer: caspo (caspo#221) and portcullis, through master-project's orchestrator.

### Fixed

- **`adopt_on_first_start` and `ensure_runtime_role` run under a Postgres advisory lock** (`roles_lock`, held for that block only, taken as the owner or, before it can log in, the bootstrap). Two concurrent starts (two workers, parallel test databases) raced, and one failed with "tuple concurrently updated" on a role change. `test_two_starts_against_one_server_adopt_in_turn` fails without the lock. A start that can log in as neither runs unlocked and meets the refusal itself.
- **`docs/development/database-roles.md`** says `pg_reload_conf()` does not reach a bind-mounted `pg_hba.conf` that was rewritten (a new inode): write it in place or restart the Postgres container.

### Consumer must change

- Take `db/roles.py`, `alembic/env.py` and `tests/test_db_roles.py` and regenerate `.template-parity.json`. An app that serialised its tests to avoid the race can stop. No setting is added.

## [2026.11.28] - 2026-11-07

Need: a stamped app never starts healthy while its bootstrap superuser accepts the store password over TCP. Consumer: portcullis (radar-hooves/portcullis#257), through its lane and master-project's orchestrator; app-factory#106.

### Fixed

- **`adopt_on_first_start` tries the bootstrap login at every start**, not only when the owner is refused. A dump and restore into a fresh initdb gives the bootstrap the store password back while the owner keeps its old verifier and logs in; the start now re-runs adoption, which removes the password again, and fails if it cannot. A refused password or a `pg_hba.conf` that rejects the bootstrap reads as closed, not a fault. No setting is added.

- **The stamped frontend takes `@poodle64/ui` ^2026.11.8**, whose `<SchemaForm>` no longer compiles schemas with `new Function` and so works under the apps' `script-src 'self'`. Need: library (front-end lane), via master-project's orchestrator.

### Consumer must change

- An app that moved `<SchemaForm>` behind a soft-failing toggle because of the CSP can put it back.
- Take `package.json`'s `@poodle64/ui` bump and run `pnpm install`.
- Take `db/roles.py` and `tests/test_db_roles.py` and regenerate `.template-parity.json`.

## [2026.11.27] - 2026-11-07

Need: the stamped shell test resolves in a render without the agent slice. Consumer: eight (radar-hooves/eight), through its orchestrator. Fixes 2026.11.25's headless break.

### Fixed

- **`shell.test.ts` warms the chat client through the frame's own `import.meta.glob('./agent/chat.ts')`**, not a literal `import('#lib/agent/chat.js')`, which Vite resolves at transform time even inside a skipped test and so failed every headless render ("Failed to resolve import"). Test only: the palette's behaviour is unchanged, and the import is still warmed where chat exists.

### Consumer must change

- Take `src/lib/shell.test.ts` and regenerate `.template-parity.json`.

## [2026.11.26] - 2026-11-07

Need: the agent chat carries every library id as a UUID only, the form the library serves since its UUID v7 swap (library revision 8519f9b0), with no path that reads both forms (the operator, 07/11/2026: "no ways to read both old and new"). Consumer: eight (radar-hooves/eight), through its orchestrator; godswood, caspo and the library move to this release too. The Factory self-test had been red since the UUID-only `library` client 2026.11.7085808, its fixtures still serving integer ids.

### Changed

- **`agent-common` types a library document id as `UUID`**, in `Source.document_id`, `Collections.document` and the opened-documents bookkeeping. The `int | str` union of 2026.11.24 is gone. The kit and the template floor the `library` client at `2026.11.7085808`.
- **The agent's document route takes a UUID** (`DocumentId` is gone); the follow-up carry-over keeps a recorded citation only if it is a UUID, so an integer citation from an older conversation is dropped. The chat page sends the id as the string it is.
- Fixtures and tests (`fake_library.py`, the kit's suite, the chat page and e2e specs) serve and assert UUIDs.

### Consumer must change

- The template requires `agent-common>=2026.11.26` and `library>=2026.11.7085808`. Regenerate `.template-parity.json`; take the template's `schema.d.ts` (`document_id: string`) or regenerate yours.

## [2026.11.25] - 2026-11-07

Need: the stamped shell's palette test passes on a loaded CI runner. Consumer: eight (radar-hooves/eight), through its orchestrator (eight run 42312953912, `asks the chat persona what was typed, on Enter`).

### Fixed

- **The palette's Ask test no longer races the chat client's first import.** The frame imports `agent/chat.ts` lazily when the palette first opens; the test's mock factory loads that module's whole real graph, which on a slow runner outlasts `findBy`'s 1s default, so the Ask row was not yet drawn. The test now warms the import before rendering and gives the row a 10s budget. Test only: the palette's behaviour is unchanged. Reproduced by delaying the mock factory 2.5s (fails with `Unable to find an element with the text: Ask Milton: what is owed?`; passes 6/6 fixed).

### Consumer must change

- Take `src/lib/shell.test.ts` and regenerate `.template-parity.json`.

## [2026.11.24] - 2026-11-07

Need: the agent chat keeps working when the library's document ids are UUID strings (the library rekeys them to UUID v7; an integer id still resolves). Consumer: eight (radar-hooves/eight), through its orchestrator.

### Changed

- **A library document id is an integer or a UUID string, passed to the library as it came.** `agent-common`'s `Source.document_id` and `Collections.document` take `int | str`. The agent's document route takes both (an id that reads as an integer stays one). The follow-up carry-over keeps a UUID citation instead of dropping it. The chat page sends the citation's id as it is, where `Number(...)` turned a UUID into `NaN`.
- The `library` api-client pin is not bumped. Its current release validates the id as an integer, so a UUID reaches the library only once the app takes the UUID-only client the library publishes; an integer id works on both sides of that swap.

### Consumer must change

- The template requires `agent-common>=2026.11.24` (the kit published by this tag). Regenerate `.template-parity.json`; regenerate `schema.d.ts` if the app does not take the template's.

## [2026.11.23] - 2026-11-06

Need: every stamped app's runtime connects to Postgres as a role that is not a superuser, its password from the broker (master's decision of 06/11/2026 under the operator's delegation, from portcullis#257; consumer: master-project orchestrator, radar-hooves/app-factory#103). Godswood's two needs relayed mid-lane (godswood#928): an app already running the 2026.10 opt-in runtime role adopts with no hand step, and the runtime role reads `alembic_version`. Decision: `docs/product/P09-decisions.md` §Roles. Adoption: `docs/development/database-roles.md`.

### Changed

- **Three roles, none of them serving as a superuser.** `POSTGRES_USER` defaults to `<app>_owner`, which runs the migrations and owns the schema (CREATEROLE, nothing more). `POSTGRES_RUNTIME_USER` defaults to `<app>_runtime`, which the app's engine connects as: DML on the app's tables and sequences, `SELECT` on `alembic_version`, no DDL. `POSTGRES_BOOTSTRAP_USER` defaults to the `postgres_user` answer, initdb's superuser. Migrations refuse to run as a superuser.
- **The first start on this release adopts the database** (`db/roles.py`, run by `alembic/env.py`). If the owner's login is refused for its password, the app logs in as the bootstrap with the same `<app>-db` password and, in one transaction, creates the owner, moves the database and everything the bootstrap owns to it, and takes the bootstrap's password away. A runtime role made earlier loses every attribute and membership and comes into the owner's charge in the same transaction.
- **Every start creates the runtime role if it is missing**, sets its password from the broker's `<app>-db-runtime` (hashed to a SCRAM verifier in the app), revokes all it holds and grants DML back, then proves it. The runtime role is made to try `CREATE TABLE`, `DROP TABLE`, `ALTER ROLE`, `COPY … PROGRAM`, `TRUNCATE` and `CREATE TRIGGER`, each rolled back; if any is not refused, or the role holds an attribute or a membership, the start stops. The `alembic.roles` log lines record it.
- **The test suite runs as production does.** It migrates as a non-superuser owner and serves as the runtime role. The server's own user makes the owner role and the databases. The scoping test's throwaway tables are `TEMPORARY`.
- `db/grants.py` is `db/roles.py`; `test_db_runtime_role.py` is `test_db_roles.py`, which adopts on the test server's own bootstrap superuser in a transaction it rolls back.

### Removed

- The empty-means-owner opt-in, and `Vended.requires`, which only it used.

### Consumer must change

Every app adopts in its own window by `docs/development/database-roles.md`, portcullis first. It takes `db/roles.py` (copier deletes `db/grants.py`), `config/sections/database.py`, `config/vend.py`, `alembic/env.py`, `conftest.py`, `support/explicit_server_guard.py` and the factory tests, and regenerates `.template-parity.json`.

- **Start-time refusals.** The new release will not start until its stack has dropped `POSTGRES_USER: <bootstrap>` and vends `POSTGRES_RUNTIME_PASSWORD` from `<app>-db-runtime`, minted in the broker and granted to the app's identity. A `pg_hba.conf` that names roles must admit `<app>_owner` and `<app>_runtime`.
- After the first start the bootstrap has no password. Nothing may log in as it over TCP; dumps and restores reach it through the container's socket. A migration that creates an untrusted extension needs it created by hand through the socket first.
- The app's own tests serve as the runtime role. A table made through the session must be `TEMPORARY`. A teardown that `TRUNCATE`s uses `DELETE` or the owner's engine.
- The app's own `.github/image-smoke.sh` adds `-e POSTGRES_RUNTIME_USER=postgres -e POSTGRES_RUNTIME_PASSWORD="$pgpass"`.

## [2026.11.22] - 2026-11-06

Need: no template variants, so apps are consistent unless master brings the operator a specific case, and some services need no front end (operator ruling 06/11/2026; consumer: master-project orchestrator, radar-hooves/app-factory#101); the MCP route's 500s and 503s (#77). Decisions: `docs/product/P09-decisions.md` §Shapes and slices.

### Added

- **`headless` copier answer** (default false). `true` renders the backend, its API and its `/mcp` alone: no `frontend/`, no SPA mount and no elements in `main.py`, no frontend build stage in the `Dockerfile`, no frontend hooks in `.pre-commit-config.yaml`, no frontend launch entries. `content_security_policy()` takes no build directory for it. The frontend questions are not asked of a headless app.
- **Omitted slices leave the render.** An app that declares `agent`, `feedback`, `alerts` or `files` in `omitted_slices` no longer carries their files, and `main.py` (the agent lifespan), `api/main.py`, `config/__init__.py`, `db/registry.py`, `mcp/server.py`, `pyproject.toml` (`agent-common`, `library`, `python-multipart`; `nextcloud`), the `Dockerfile` (no Claude Code without `agent`), `.env.example`, the protected layout's report widget and the app frame's alert bell render without them. `alerts` and `files` are refused without `agent`, which uses both. `users`, `workspaces`, `admin`, `settings` and `system` stay in the render; declaring one is a record the gates read, as before. Chat is the `agent` slice.
- **The factory self-test renders three more shapes**: headless, headless with the four slices omitted (each backend suite), and the web app with them omitted (its frontend suite). `tests/template` runs in CI; it had not.

### Fixed

- **A caller that hangs up while `/mcp` waits on userinfo is answered 499, never 500** (#77). Cause, from Loki and Tempo: Authentik's one userinfo endpoint, which the front door also asks for every MCP request, saturates when agent sessions start (149 calls in 25 s, median 3.6 s, max 7.9 s). The transport's body read then raised `ClientDisconnect` and FastMCP's own error middleware answered 500 before 2026.11.16's catch at the gate saw it. The gate now reads an admitted request's body itself, after the auth decision; a refused one is drained without being kept, as before.
- **A slow userinfo is waited for once, never answered 503 at 5 s** (#77): 5 s to connect, 15 s to answer, no retry queued behind the burst (seven days of Authentik's runtimes: p99 4.2 s, 12 of about 200,000 over 15 s).
- **The element client's test loads no component.** `lib/elements/client.ts` holds the API client and the sign-in hop, and `index.ts` re-exports it beside `element` and `Overlays`, so an element's imports are unchanged. The test re-imported `index.ts` per case, and with it `bits-ui`'s whole barrel through `overlays.svelte`: 12 s for its first case in the self-test, over 20 s in a lean render, where three cases failed (run 42163106736). Measured locally: 1.3 s then about 150 ms a case before, 89 ms then 7 ms after.

### Removed

- **`variants.yaml`**: the library's seven entries and portcullis's `test_db_session_commit_ordering.py` and `deps:library`. The render now covers four of them (the library's `main.py` agent lifespan, `shell.spec.ts` and `deps:library`, and portcullis's two); the operator did not ratify the other four (#80): the library converges on them.

### Consumer must change

Every app takes `mcp/http_auth.py`, `middleware.py`, `app-frame.svelte`, `lib/elements/client.ts`, `lib/elements/index.ts`, `vitest.config.ts` and the factory tests, and regenerates `.template-parity.json`; a web app that declares nothing renders `main.py` unchanged. An app that gives up a slice runs `copier update --data 'omitted_slices=[...]'` and deletes the slice's files in the same commit, since copier never deletes a file `_exclude` newly hides: and regenerates `schema.d.ts`: casefile `[agent]` (no persona); the library `[agent]`, and it converges (the operator did not ratify #80): its `main.py` lags the factory and closes its own Redis client, which belongs in `app_hooks.lifespan_tasks`, and `test_route_walk.py`, `test_mcp_person_gate.py`, `mcp/dispatchers/alerts.py` and `test_alerts_api.py` are owed again; portcullis declares nothing new and keeps 29 variants, 20 of them master's of 04/11. A headless app runs `copier update --data headless=true` and deletes `frontend/`. Master's shape gate (`frontend-dir`) must read `headless` before a headless app's gate is green.

## [2026.11.20] - 2026-11-06

Need: primary keys consistent across the fleet, as UUIDs (operator ruling 06/11/2026; consumer: master-project orchestrator, app-factory#100). Decision: `docs/product/P09-decisions.md` §Keys.

### Changed

- **Every key the factory stamps is a UUID v7 the app mints** (`default=uuid.uuid7`, no server default): `users`, `workspaces`, `workspace_memberships`, `alerts`, `example_items`, `feedback_reports`, `agent_job_events` and the kit's `setting_changes`, and every foreign key to them (`WorkspaceScoped.workspace_id`, `SharedReference.workspace_id`). `agent_conversations.id` is typed uuid and keeps its value; a new one is v7. `agent_jobs.job_id` stays the CLI's session id, minted v7. Natural keys stay as they are. Ids are UUIDs through the API (path parameters, `X-Workspace-Id`, schemas, the feedback MCP tool), `schema.d.ts`, the auth store and `@poodle64/ui` 2026.11.7's `AlertBell`. A typed error's `details` may carry a UUID (`jsonable_encoder`).
- **`app_slices.rekey.rekey_to_uuid7`** (kit release with this tag) converts a schema in the caller's transaction: order-keeping v7 keys, every reference rewritten, rows, checksum, order and references proved per table before it commits, or it raises and nothing changes. A key the database does not generate, a view over a converted column, a partitioned table holding a converted key and a dangling reference are refused first; a type change Postgres refuses rolls back naming the table. `keep`, `include`, `soft_refs`, `mapped` name what the catalogue cannot know.
- **Revision `2bce3d4f6105`** calls it, on the app's own chain: a barrier (`docs/development/migrations.md`), so a fresh stamp has two heads, the app chain's and the factory's. `tests/migrations/test_migration_branch.py` allows barriers.

### Consumer must change

Every app converts in its own lane, in an offline window after a dump, by `docs/development/uuid7-rekey.md`: take this release, `app-slices>=2026.11.20` and `@poodle64/ui` `^2026.11.7`; point `2bce3d4f6105`'s `down_revision` at the app's own head and name its own keys in the call (the doc lists what each app holds outside itself); retype its own models, schemas and frontend; regenerate `schema.d.ts` and `.template-parity.json`. Taking any later release means converting: the factory's models are UUID from here.

## [2026.11.19] - 2026-11-05

### Added

- **`config/vend.py` re-attests once on a 401 from a credential read.** A broker restart forgets every bearer it minted, so a cached bearer is refused until its hour runs out. `vend` and `vend_envelope` now drop it, attest afresh and read again, once; a second 401 is raised with its typed message, never looped. Beside the existing connection/5xx/429 retry. Need: godswood's pipeline held its queue on HTTP 401 from 12:34 to 13:07 after the broker restarted at 12:29 (27/09/2026; local patch godswood `562e75cb2`; consumer: godswood, radar-hooves/godswood#928). Consumer must change: take `config/vend.py` and `tests/test_vend.py`, drop godswood's local `_get_credential`, and regenerate `.template-parity.json`.

## [2026.11.18] - 2026-11-05

Need: a slice an app does not take is a declared option, never an exception or a variant (operator ruling 04/11/2026; master-project#445 "slice declaration"; consumers: library, portcullis, radar-hooves/app-factory#80).

### Added

- **`omitted_slices` copier answer** (default none; any of `users`, `workspaces`, `admin`, `feedback`, `agent`, `alerts`, `settings`, `system`, `files`), recorded in `.copier-answers.yml`. **`slices.yaml`** maps each slice to the files it owns. Master's gate reads the answer and the map at the app's `_commit` and counts those files conforming, absent or differing. The answer removes nothing from a stamp.

- **`config/vend.py` rides out a broker restart.** Every broker request (attest challenge, token, credential read) retries through `tenacity` on connection errors, timeouts, 5xx and 429 (honouring `Retry-After`): 3 attempts, jittered 1 s / 2 s backoff. A 4xx still fails at once with its typed message. The old `_vend_with_retry` loop, which retried every `VendError` including a 403, is removed. Need: godswood's go-live migration step and its rollback both failed `get_settings()` with `Connection refused` while the portcullis container was recreated (05/11/2026 02:21; consumer: godswood, radar-hooves/godswood#928). Adds the `tenacity>=9.0.0` dependency.

### Consumer must change

Every app takes the new `config/vend.py`, `tests/test_vend.py` and `pyproject.toml` (`tenacity`), re-locks, and regenerates `.template-parity.json`. Library sets `omitted_slices: [agent]`; portcullis `[users, workspaces, agent, alerts, feedback, settings, files]`. Each drops the exception or variant lines `slices.yaml` now covers once master's gate reads the answer.

## [2026.11.17] - 2026-11-04

Need: running an app from its own code is a canonical, declared option, never an exception (operator ruling 04/11/2026; consumer: radar-hooves/master-project#445, godswood, caspo).

### Added

- **`app_hooks.agent_engine(base, entitlements) -> Agent`**: `chat.agent`, `chat.for_turn` and `chat.keeper` pass the persona's `LocalAgent` through it, so an app answers a persona from another `Agent` implementation (a plain Messages-API engine) without editing `chat.py` or `router.py`. `entitlements` are the caller's on a turn, `None` for reading a conversation back, an artefact and forgetting a session. Absent, the agent is `base`; a hook that raises propagates. `chat.agent` and `chat.for_turn` gain an `entitlements` argument. Need: caspo's colleagues are answered from an Anthropic API grant that refuses Claude Code requests (operator ruling 04/11/2026; consumer: caspo, app-factory#86). Consumer must change: nothing; an app that wants it defines the hook, and regenerates `.template-parity.json`.

- **`run_mode` copier answer** (`image` default, or `source`), recorded in `.copier-answers.yml` beside `registry_host`. `source` is production as a checkout of `main` moved by the app's own deploy unit. The shape gate and fleet convergence in master's `skills-library/canonical-app-migration` read it in place of `registry-and-tag` / `health-revision` exceptions.

### Consumer must change

An app on `source` (godswood, caspo) sets `run_mode: source` in `.copier-answers.yml` and drops its `registry-and-tag` and `health-revision` exceptions once master's gate reads the answer. Every other app takes the `image` default on its next update.

## [2026.11.16] - 2026-11-04

Need: the holistic review's faults that need no decision (radar-hooves/app-factory#57; consumer: radar-hooves/master-project#445, and every stamped app).

### Fixed

- **`fastmcp>=4.1.2`**, closing GHSA-7xgj-8392-5q4r and GHSA-vqqp-x5qm-5qp4 on every stamped `/mcp`.
- **The MCP gate no longer reads a missing identity claim as `sub`** (an opaque id that matches no actor); the token is refused with 401. It retries one slow userinfo answer before a 503, and a caller that hangs up mid-request (`ClientDisconnect`, `ClosedResourceError`) raises nothing (#77, #78).
- **The route walk matches person-facing prefixes by whole path segment**, so `/api/feedbackexport` is no longer exempt as `/api/feedback`.
- **Two stamped-test lint findings** (an unused `noqa`, an unescaped `match=` pattern) that the self-test now catches.
- **The factory self-test runs the stamp's own lint hooks** (ruff, gateway-only-models, stylelint, eslint, the arbitrary-values, colour-surface and layout-ownership gates) over the scratch app, which is how #63 and #76 shipped.
- **A factory test holds `_skip_if_exists` to files the factory ships.**

### Consumer must change

Regenerate `.template-parity.json` (`test_mcp_auth.py`, `test_route_walk.py`, `test_database_settings.py` and `http_auth.py` are parity-gated). An app whose MCP callers' tokens lack the configured identity claim (`mcp_actor`, default `preferred_username`) now gets 401 where it was silently admitted as `sub`: set the claim.

## [2026.11.15] - 2026-11-04

Need: the stamped `gateway-only-models` hook fails an ordinary backend commit in an app whose suite runs coverage (radar-hooves/app-factory#76; consumer: portcullis, and every stamped app).

### Fixed

- **The `gateway-only-models` hook runs its one test with `-o addopts=`**, so an app's `--cov` / `--cov-fail-under` in pytest `addopts` no longer trips on a one-file run, and no `PYTEST_ADDOPTS=--no-cov` override is needed. `--no-cov` was not used: it is an unrecognised argument in an app without `pytest-cov`. `backend/tests/test_gateway_models.py` is stamped and kept on update (checked on a fresh render).
- Consumer must change: regenerate `.template-parity.json` (the hook is in a parity-gated file).

## [2026.11.14] - 2026-11-03

Need: the shell's two visible faults, app-factory#37 and #38; consumer: the operator's holiday drain, radar-hooves/master-project#432.

### Fixed

- **`@poodle64/ui` AppShell prints without chrome**: under `@media print` the rail, top bar and skip link go, the shell and its scroller unclip, and the ground clears (`@poodle64/ui` 2026.11.6; the template pins `^2026.11.6`).
- **The search affordance's `kbd` takes the chrome tokens** (`bg-shell`, `border-shell-muted-foreground/40`), not the page surface, so it reads on any app's rail (`@poodle64/ui` 2026.11.6).

### Consumer must change

Nothing: `copier update`, then `pnpm install`, takes `@poodle64/ui` 2026.11.6.

## [2026.11.13] - 2026-11-03

Need: the stamped `shell.test.ts` runs byte-identical with or without the agent slice; consumer: the library, radar-hooves/master-project#424.

### Fixed

- **`shell.test.ts` no longer needs `lib/agent/chat.ts`**: its mock reads the original module without naming its type, and the palette's "Ask <persona>" case is skipped when the frame's own glob (`./agent/chat.ts`) matches nothing; every other case runs everywhere. The Factory self-test sets the slice aside, runs that one file, and puts the slice back.

### Consumer must change

1. Library: after `copier update`, delete the `.canonical-exceptions` line for `frontend/src/lib/shell.test.ts`.

## [2026.11.12] - 2026-11-03

Need: one banner-free Python estate; consumer: the operator, radar-hooves/master-project#424.

### Changed

- **The stamped `.pre-commit-config.yaml` gains `no-section-banners`**, a pygrep gate after `uv-lock-check` that fails a `# -----` or `# =====` banner comment in Python. A stamped app re-renders (`copier update`) to get it. The shipped `test_vend.py` lost its two banner lines so a fresh stamp passes. App-factory's own config carries the same gate.

## [2026.11.11] - 2026-11-03

Need: an app without the agent slice needs no stub; consumer: the library, radar-hooves/master-project#443.

### Changed

- **`app-frame.svelte` no longer imports `#lib/agent/chat.js`**: the palette's Ask row loads it through a glob that matches nothing in an app without `lib/agent/chat.ts`, and the row is then simply absent. An app with the slice is unchanged. `shell.test.ts` waits for the hand-off the Ask row now makes after the lazy load.

- **`brand.wordmark` is drawn as a mask in the rail's ink** (`@poodle64/ui` 2026.11.5), so a one-colour wordmark reads in both themes; **`PageLead` takes an optional `icon`** snippet. The template pins `^2026.11.5`.

### Consumer must change

1. Library: delete `lib/agent/chat.ts` (the stub returning no personas).
2. Caspo: a wordmark must be a single-colour image (its alpha is the shape; its own colour is ignored). Pass the record type's mark to `PageLead` as `icon`.

## [2026.11.10] - 2026-11-03

Need: the one shell's second round of gaps, found by earworm, eight and the library adopting v2026.11.9; consumer: every stamped app, radar-hooves/master-project#443.

### Changed

- **The `hand-rolled-page-title` drift rule forbids what the ruling forbids: a page drawing its own title** (an `<h1>`, or `PageHeader`, which draws one over the rail's). A page's section `<h2>` is right and no longer fails, and no baseline is needed. Eight and the library demoted section headings to `<h3>` to pass: they can go back to `<h2>`.
- **A page's own actions live in the rail's middle, through `ShellActions`** (already in the kit). An action takes `disabled`, for a Refresh in flight. Eight's Refresh and "Back to Round n" register there with `{ label, icon, onclick | href }`; no app-side bar stands in.
- **`PageLead` (`@poodle64/ui/page-lead`), the answer-led lead**: one answer sentence (an `h2`), an `eyebrow`, `subtitle` and `meta` row, under the rail's title. Its actions go to `ShellActions`, so it takes none. The scaffold's home opens on it.
- **The account menu's commands are in every app's palette**: Settings, the app's account links, "View as colleague" where held, and Sign out, in an "Account" group, from the one list `app-frame.svelte` feeds the menu.
- **The factory's Members page draws no title**; the rail's last crumb ("Members") names it.
- **`shell.test.ts` passes a viewer with `can`** to `nav(viewer)`, and asserts the palette's account commands.
- **The brand mark takes `text-primary`**: the factory sets its colour.
- `@poodle64/ui` `^2026.11.4` (2026.11.3 was published before caspo's round landed).
- **`shell.test.ts` holds for a rail declared `railCollapsed: true`**: it reads the state the rail starts in and asserts the toggle flips it.
- **`brand.wordmark`**, a wordmark image (a URL) drawn in place of the title's text, which stays the home link's accessible name.
- **`accountLinks[].entitlement`**: a link shown only to a caller for whom `viewer.can(entitlement)` holds, beside `admin`.
- **The palette from data**: a child is listed as "Section · page" (a landing-page child is the section's own row); `shell.paletteGroups` (an array or `(viewer) => [...]`, each `{ heading, items: [{ label, href, icon? }] }`) adds groups of an app's own; and any app with a chat persona gets an "Ask {name}: …" row that hands the typed question to that persona's chat on Enter.
- **The layout-ownership gate no longer reads `@container` as the `container` class**, and a `<style>` `max-width` (or `max-inline-size`) fails only on a rule whose selector ends on the page's own top-level element, `main`/`body` or a conventional page name (`.page`, `.wrap`, `.content`…); a rule on content inside the page passes.

### Consumer must change

1. Library: delete `lib/components/LeadAnswer.svelte` for `PageLead` (put its `actions` in `ShellActions`); promote section headings back to `<h2>`. casefile opens on `PageLead` too.
2. Eight: register Refresh and "Back to Round n" with `<ShellActions actions={[…]} />`; promote section headings back to `<h2>`; drop any `PageHeader` left on a page.
3. Earworm: delete any `accountCommands` stand-in; the palette lists them. Any app: drop `text-primary` from your mark in `shell.ts` (harmless if left).
4. caspo: declare `railCollapsed: true` if wanted, `brand.wordmark` for its lettering, `entitlement` on "Chip in", and its lessons group in `paletteGroups`; delete the palette's own Ask row, lessons group and "Section · page" labels, and the `QueryContainer` and `max-inline-size` workarounds. pebblestone: its image brand goes in `brand.wordmark`.
5. Any page still on `PageHeader` (a title or a trail) fails `lint:drift`: delete it, declare `title` and `breadcrumbs` in the route's load data. `copier update` re-stamps `check-ui-drift.mjs`, `app-frame.svelte`, `shell.test.ts` and the Members page.

## [2026.11.9] - 2026-11-03

Need: two gaps in the one shell that casefile found adopting v2026.11.8; consumer: casefile, radar-hooves/master-project#443.

### Changed

- **The chat index draws no title.** `chat/+page.svelte` carried a hero `PageHeader` ("Ask"); the rail's breadcrumbs name the page (its `load` title), so the heading and its subtitle are gone.
- **`usePageTitle` names the shell's last crumb as well as the tab.** A detail page whose record name is fetched calls `usePageTitle(() => record?.name)` and the breadcrumb's last crumb reads it once it resolves (a declared trail's last crumb, else the title the rail shows); until then, and after the page is left, the route's `load` title or crumb stands. `app-frame.svelte` reads `dynamicPageTitle()`; `shell.test.ts` covers it.

### Consumer must change

1. Delete any local copy of the chat index's header; `copier update` re-stamps `chat/+page.svelte` (a parity-gated file).
2. On a detail page, replace a generic last crumb ("Matter") by calling `usePageTitle(() => record?.name)` from `#lib/page-title.svelte.js` during component init; keep the generic one in `load` as the fallback.

## [2026.11.8] - 2026-11-03

Need: one shell for every app: the factory owns the top rail, the sidebar and the page types, apps declare data; consumer: the operator, radar-hooves/master-project#443.

### Changed

- **`frontend/src/lib/app-frame.svelte` is the factory's**, byte-identical in every app, and leaves the sanctioned per-app list. What an app is lives in **`frontend/src/lib/shell.ts`** (`ShellData`: `workspaceLabel`, `brand`, `nav` or `nav(viewer)`, `railCollapsed`, `accountLinks`), the new extension point (copier `_skip_if_exists`). `workspaceLabel` moves there: `#lib/app-frame.svelte` no longer exports it.
- **The rail to the ruling of 03/11/2026**: breadcrumbs left; from the far right the account, day/night, alerts, report, a small search; the sidebar toggle on the sidebar's top; Settings in the account menu; no page title (one hidden heading). A route declares `pageType` (`reading`, `panel`, `tool`, `bare`), `title` and, for a detail deeper than the rail's row, `breadcrumbs`, in its load data.
- `bare` is for presentation and print surfaces only, and the factory draws it: a page that needs room but is not one of those declares `tool`.
- **Two checks every app runs in its unit leg and pre-commit**: `src/lib/shell.test.ts` (the bar's order, the toggle's place, the account menu, each page type's frame, rendered through the real layout with the app's own `shell`) and `src/lib/layout-ownership.test.ts` over `scripts/check-layout-ownership.mjs` (`pnpm lint:layout`): an app composing its own `AppShell`, writing shell chrome, sizing or centring its own page's outermost element, or declaring a `pageType` the factory lacks, fails. Neither is the app's to edit; each app's own layout specs go.
- `@poodle64/ui` `^2026.11.2`.

### Consumer must change

Before `copier update` (the frame is overwritten, and `shell.ts` is stamped with a one-row nav if absent):

1. Create `frontend/src/lib/shell.ts` from your `app-frame.svelte`: `workspaceLabel`, `brand: { title, mark?, homeHref? }`, the `nav` (a function of `viewer` for entitlement-gated rows), `railCollapsed`, and `accountLinks` for any extra account-menu row.
2. Delete everything else in `app-frame.svelte` (it is re-stamped), drop `searchPlacement`, and drop `workspaceLabel` imports from `#lib/app-frame.svelte` for `shell.workspaceLabel` from `#lib/shell.js`.
3. Delete the app's own layout specs (`tests/e2e/layout.spec.ts` and its like), and any route heading or `max-w-*`/`mx-auto` on a page's outer element; declare `pageType` instead.
4. Add `lint:layout` runs through pre-commit on its own; baseline nothing.

## [2026.11.7] - 2026-11-03

Need: the factory on SvelteKit 3 and style-dictionary 5, closing the GHSA-27mw-82g8-phjj advisory fix; consumer: radar-hooves/master-project#417 (the estate sweep), radar-hooves/app-factory#60.

### Changed

- **SvelteKit 3, `@sveltejs/adapter-static` 4, `@sveltejs/package` 3 and style-dictionary 5**, in the template, the desktop skeleton and the kits. The Renovate holds on all three are gone (the `bits-ui` peer warning on `runed` is a pnpm peer notice only: build, check, lint and the specs the change touches are clean with it).
- **`$lib` is `#lib`.** `package.json` carries `"imports": { "#lib/*": "./src/lib/*" }`, imports name their extension (`#lib/api/index.js`, `#lib/app-frame.svelte`), and the `$components`, `$stores` and `$api` aliases are retired for `#lib/components/…`, `#lib/stores/…` and `#lib/api/…` (SvelteKit 3 deprecates `kit.alias`). `svelte.config.js` is deleted: the adapter, `vitePreprocess`, the custom-element warning filter and the version poll sit in the `sveltekit({…})` options of `vite.config.ts`. `tsconfig.json` extends `$app/tsconfig`.
- **`$app/environment` is `$app/env`; `$app/stores` is gone** (the test mocks follow: `app-env.ts` in, `app-stores.ts` out). `goto` takes `replace` and `reset: false` in place of `replaceState`, `keepFocus` and `noScroll`; `handOff` resolves `/(protected)/chat/[persona]` with its parameter and `warmChat` preloads that route id. `handleError` in `hooks.client.ts` returns nothing for an ordinary error, so SvelteKit's own status and message stand. The `spa` param matcher moves from `src/params/spa.ts` to `src/params.ts` (`defineParams`).
- **The `cookie` security floor in `pnpm-workspace.yaml` is scoped to `cookie@<0.7.0`.** A bare `cookie` override pinned SvelteKit 3's own cookie 2 to 0.x and `vite build` died with `parseCookie is not a function`.
- **The element client's unit test no longer compiles the kit's stylesheet through Tailwind** (a stub for `elements.css` in `vitest.config.ts`; the build and the proof compile it for real). It cost 7s of a 10s file on an idle host, and three of its tests timed out at 60s on atlas under load (v2026.11.6's first self-test run).

### Consumer must change

- `package.json`: `@sveltejs/kit` `^3.0.0`, `@sveltejs/adapter-static` `^4.0.1`, `svelte` at least 5.57.1; add the `imports` block above. `pnpm-workspace.yaml`: the `cookie` override key becomes `"cookie@<0.7.0"`.
- Source: `npx sv migrate sveltekit-3` rewrites `$lib` to `#lib` with extensions, `$app/stores` to `$app/state`, `$app/environment` to `$app/env`, the `goto` options and the type imports. It leaves `$components`, `$stores` and `$api` alone: rewrite them to `#lib/components/`, `#lib/stores/` and `#lib/api/` (`$api` itself is `#lib/api/index.js`). Then `resolve()` takes a route id with its parameters, or a literal pathname, and `preloadCode` a route id; `page.url` is read-only (copy it before mutating); `ActionResult` carries `location`; `invalidateAll` is `refreshAll`; a file named `server.ts`, or any `server/` directory outside `src/routes`, is now server-only.
- A `svelte.config.js` that carries anything beyond the factory's options has no seam in the factory-owned `vite.config.ts`: name it before `copier update`.
- Re-stamped files: `vite.config.ts`, `vite.elements.config.ts`, `vitest.config.ts`, `tsconfig.json`, `eslint.config.js`, `components.json`, `scripts/check-ui-drift.mjs`, `src/hooks.client.ts`, `src/params.ts`, `src/test/mocks/*`, `src/test/setup.ts`, `renovate.json`.

## [2026.11.6] - 2026-11-03

Need: one pre-commit config for the fleet, template first; consumer: radar-hooves/master-project#420.

### Changed

- **A stamped app's `.pre-commit-config.yaml` carries `check-history`** (a file states what is, not what was), after `check-pii`, and `ruff-pre-commit` moves to v0.15.21. The desktop skeleton gains `default_language_version`, the `commit-msg` install type, `check-handoff-tracks-work` and `check-handoff-closed-trailer` (it had neither handoff gate), and its `check-history` moves into the core order. Both match `docs/master/templates/pre-commit-config.md`.
- The factory's own config follows the same template: plain hook names, `actionlint`, `ruff`, `ruff-format`, `uv-lock-check`, `mypy` over the Python kits, both handoff gates, `check-history`, `commit-msg` installed. `.github/actionlint.yaml` names the household runner labels and `ruff.toml` excludes `template/backend/alembic` (import order there is the stamped app's own).
- `skeletons/desktop/scripts/webkit-layout/sweep.py` drops an unused `# noqa: BLE001`.

### Consumer must change

- An app whose tail (below the factory marker) declares `check-history` must drop it: a tail hook may not repeat a factory id. Pebblestone carries one. Re-run `pre-commit install` after `copier update` so the `commit-msg` hook type is wired.

## [2026.11.5] - 2026-11-02

Need: one version baseline for the estate, moved by the factory first; consumer: radar-hooves/master-project#414. The factory's own routine updates had also stopped (below).

### Changed

- **The runtime image is `python:3.14-slim-trixie` and the builder `ghcr.io/astral-sh/uv:python3.14-trixie-slim`** (Debian 13; bookworm is oldstable). The `debian-archive` stage reads `trixie`, `trixie-updates` and `trixie-security`, so the apt layer's key follows the suites the base reads. Proven 02/11/2026 on atlas: a scratch render built the whole image on the new base (the archive check, `apt-get upgrade`, `curl`/`ca-certificates`, the Claude Code install, `useradd`), the app imported under Python 3.14.10 and fastmcp 4.1.5, and `libglib2.0-0`, `libgl1`, `ffmpeg`, `tesseract-ocr` and `poppler-utils` all install.
- **`fastmcp>=4.0.1`** (the floor was 3.4.2; mcp-servers runs 4.0.1). Nothing in the template's `/mcp`, its person gate or the agent lessons client needed a change: `test_mcp_stateless.py`, `test_mcp_person_gate.py`, `test_mcp_auth.py`, `test_agent_lessons.py`, `test_agent_api.py` and `test_agent_jobs_api.py` pass on fastmcp 4.1.5 in a scratch render (276 tests), and `mypy src` is clean. Apps never saw 4 because the floor is a `>=` range: Renovate sees 4 as already allowed and proposes nothing, and an app's `uv.lock` moves only when its lock-file-maintenance PR does.
- **`renovate.json` holds nine more updates, each with its reason:** `tailwindcss` and `@tailwindcss/*` below 4.3.3 (the variant tests compile to nothing), `bits-ui` below 2.20 (`AppDialog` dismissal), `sysinfo` below 0.40 (`System::new` returns a `Result`), `astral-sh/uv` (the household pin is master-project's), Node, `@types/node` and `actions/node-versions` majors (the estate baseline is 24), Python 3.15 (no wheels for the stack yet), `astral-sh/setup-uv` above 8.2 (the NixOS runner cannot tell glibc from musl without `ldd`), and major bumps of `pnpm-workspace.yaml` overrides (cookie 2 breaks SvelteKit 2's build).

### Fixed

- **The factory's weekly Renovate PR was never refreshed after 09/10/2026.** The estate's Monday runs inside the "before 5am on Monday" window are the 17:00 UTC ones, which ran over the one-hour GitHub App token and aborted this repository with `Bad credentials` (18/10 and 25/10); the 19:00 UTC runs finished but sit outside the window, so they touch no weekly branch. A catch-up run (`ignoreSchedules`) refreshed the branches on 02/11/2026.

### Consumer must change

- An app takes the base image with `copier update`; its next build pulls trixie, and a Trivy baseline for bookworm no longer applies. An app's own `backend/system-packages.txt` is checked against Debian 13: a name Debian renamed for the 64-bit `time_t` transition resolves through its old name (`libglib2.0-0` installs `libglib2.0-0t64`), but a package trixie dropped (`libgl1-mesa-glx`) needs its replacement.
- An app regenerates its lock for fastmcp 4 (`uv lock --upgrade-package fastmcp`) and runs its own suite; code of its own that uses fastmcp 3 APIs is the app's to check, the factory's slices are done.

## [2026.11.4] - 2026-11-02

Need: a desktop app's process telemetry showed `rss_bytes` flat at about 520 MB for 11 days while the OS charged the process 20 GB, because macOS compresses untouched memory out of RSS; consumer: radar-hooves/thoth.

### Added

- **`telemetry` 0.7.0: the `process_metrics` event carries `footprint_bytes`,** the memory the OS charges the process (`phys_footprint` on macOS, anonymous + shmem + swap on Linux, absent on Windows). Proven on huginn against `footprint <pid>`: 2150696928 bytes against 2051 MB. `rss_bytes` is unchanged.

### Consumer must change

A Nix-built app bumping its `telemetry` tag refreshes its `outputHashes` entry to `"telemetry-0.7.0"`.

## [2026.11.3] - 2026-11-02

Need: a superforms 3 form rendered through the kit's `Form.Field` showed no field error under the 2026.11.2 `$app/state` mock, and each app worked round it differently; consumer: master-project for the app fleet (eight, caspo, godswood).

### Changed

- **The `$app/state` mock's `page` holds each field as `$state.raw`, as SvelteKit does,** behind own enumerable accessors so `{ ...page }` still reads the values. A test's `page.form` and `page.data` come back as themselves, not a deep Proxy, so formsnap's `structuredClone` of a form's errors no longer throws `DataCloneError`. It stays reactive: `applyAction` and `resetPage()` write through it. The factory's self-test proves it (`superforms-field.test.ts`: a zod-validated field fails client validation and its error renders); a stamp does not carry that test.
- **`frontend/pnpm-workspace.yaml` overrides `cookie` to `^0.7.0`:** `@sveltejs/kit` pulls 0.6, which accepts out-of-bounds characters in a cookie's name, path and domain (GHSA-pxg6-pf52-xh8x, fixed in 0.7.0).
- **`renovate.json` disables Renovate for `gh:radar-hooves/app-factory`,** the `_src_path` every app's `.copier-answers.yml` now carries. The rule named the archived `full-stack-app-template`, so each Renovate run warned `Failed to look up git-tags package gh:radar-hooves/app-factory: no-result` on every branch.
- **`minimumReleaseAgeExclude` lists `@poodle64/*`.** pnpm 12 holds a new version back for a day, which refused the household's own kits on release day. The scope is published to public npm (not a private registry) by its one owner through trusted publishing with provenance, so the exemption lets in nothing from anyone else. Measured with pnpm 12.16.1 and `minimumReleaseAge: 1440`: `@poodle64/ui@2026.11.1`, five hours old, was refused without the line and installed with it.

### Consumer must change

After `copier update` and `pnpm install`, an app deletes:

- a production `$state.snapshot` wrapper around a superForm (caspo);
- an app-owned page mock (godswood's `reactive-page.svelte.ts`);
- a superforms 3 hold in `.github/renovate-app.json` (eight);
- a `cookie` override and its `.canonical-exceptions` line;
- the `minimumReleaseAgeExclude` lines for `@poodle64/ui` and `@poodle64/librarian`, and the parity exceptions that went with them.

## [2026.11.2] - 2026-11-02

Need: seven apps took 2026.11.1 and each worked round the same factory faults locally, three with `.canonical-exceptions` lines that fail the gate after 02/12/2026; consumer: the app fleet (casefile, earworm, caspo, godswood, eight, console, library).

### Changed

- **The `$app/state` test mock is reactive** (`src/test/mocks/app-state.svelte.ts`, replacing `app-state.ts`): `page` is `$state`, as sveltekit-superforms 3 needs, `applyAction` writes the result into it, and `setup.ts` resets it after each test. An app deletes its own reactive-page helper and may take superforms 3.
- **`src/fonts.d.ts`** declares `@fontsource-variable/*`, which TypeScript 6 checks and the packages ship no types for. The library deletes its own `fonts.d.ts`.
- **`dark-seed.js` uses `catch {}`**, which ESLint 10 accepts. earworm drops its `eslint.debt.js` block; eight drops its edit.
- **Stylelint `no-invalid-position-declaration` is off**: it reads every inline `style=` attribute as a bare declaration. caspo drops its parity exception (app-factory#63).
- **`frontend/pnpm-workspace.yaml` carries `overrides`** for `js-yaml ^4.3.2` and `fast-uri ^3.1.6`. casefile drops its copy.
- **`renovate.json` includes `.github/renovate-app.json`**, the app's own Renovate rules (stamped once with empty `packageRules`, never overwritten). An app holding a dependency of its own (earworm's FluentAssertions, eight's superforms) puts the rule there and drops its `parity:renovate.json` exception. `renovate.json` is now `renovate.json.jinja`, as it names the app's repo.
- **impeccable 4 is held** (`<4`) in `renovate.json`: the exact 3.5.0 pin is what each app's `.design-craft-baseline.json` was banked against and a major changes the findings, so adopting it is one fleet re-bank, not a weekly pull request per app.
- **Retired "room" vocabulary leaves stamped apps:** a migration replaces the `frontend/src/lib/agent/app.ts` header only if it still names `RoomExtensions`, and prunes `rooms` rows from `.template-parity.json`. `docs/design/agent-console.md` loses its stale migration table and master-rule claim.

### Consumer must change

- **Start-time refusal, in force since 2026.11.1:** an app refuses to start when `<APP>_OIDC_USERINFO_URL` is set and `<APP>_OIDC_AUDIENCE` is empty. Set `<APP>_OIDC_AUDIENCE` in the deployment before merging the update (casefile's and godswood's first deploys failed on it).
- After `copier update`: delete the workarounds above, regenerate `.template-parity.json`, and `pnpm install`.

## [2026.11.1] - 2026-11-02

Need: the weekly major-upgrade pull request (#27) had been red since 09/10, and twelve stamped apps carried the same frontend majors in red pull requests of their own; consumer: the whole fleet.

### Changed

- **Adopted:** Vite 8 with `@sveltejs/vite-plugin-svelte` 7, Vitest 5 (and `@vitest/coverage-v8`), jsdom 30, `@testing-library/jest-dom` 7, ESLint 10, Stylelint 17 with `stylelint-config-html` 2 and `postcss-html` 2, TypeScript 6 (not 7), pnpm 12.16.1, the Node 24 base image and CI runners, `sveltekit-superforms` 3 and `isomorphic-dompurify` 4 (accepted by `@poodle64/ui` 2026.11.1 and `@poodle64/librarian` 2026.11.1). The desktop skeleton takes the same Stylelint and Vitest.
- **Held in `renovate.json` and `template/renovate.json`, each with its blocker:** TypeScript 7 (typescript-eslint, svelte-check and SvelteKit do not support it; sveltejs/kit#17537, sveltejs/language-tools#3063); SvelteKit 3 with `adapter-static` 4 and `@sveltejs/package` 3 (bits-ui#2243; `@sveltejs/package` 3 also stops rewriting `$lib` in a built package; app-factory#60); `@tanstack/table-core` 9 (a rewrite of the table API `@poodle64/ui` exposes; app-factory#61). The old `vite-plugin-svelte` < 7 hold is gone with Vite 8. The desktop skeleton keeps pnpm 10, which is the pnpm nixpkgs ships.
- **The unit test of `hooks.client` reads the import-time telemetry call at module scope.** Vitest 5 clears every mock's history before each test.

### Consumer must change

- `copier update` carries the template. Then, per app: `pnpm install` with pnpm 12 to rewrite the lockfile (the `packageManager` field moves with the update), and run the app's own suite.
- **pnpm 12 ignores package.json's `"pnpm"` field.** The template no longer has one: build-script decisions are in the new `frontend/pnpm-workspace.yaml` (`allowBuilds`, esbuild on, puppeteer off). An app that added its own `pnpm.overrides`, `onlyBuiltDependencies` or similar moves them to that file, and decides every other dependency with a build script there (an undecided one fails the install). The app's own `Dockerfile` must `COPY frontend/pnpm-workspace.yaml` beside the lockfile, as the template's now does.
- **Vitest 5:** `clearMocks` is on, so a test that reads a mock's calls made at import time or in another test must capture them at module scope (as `hooks.client.test.ts` does) or set `clearMocks: false`.
- **ESLint 10 / eslint-plugin-svelte:** `svelte/prefer-svelte-reactivity` now flags a `new URL(...)` held in `$state`; use `SvelteURL`, or disable it on a value that is only ever replaced.
- Apps with their own `typescript`, `vite`, `jsdom`, `stylelint` or `isomorphic-dompurify` pins take the versions above (Node 22.12 or later is required by several of them). An app using `sveltekit-superforms` takes 3 with `formsnap` 2.1 and needs `$app/state` aliased in its unit runner (the template's `vitest.config.ts` does).

## [2026.10.95] - 2026-11-01

Need: the stamped backend suite left a Docker volume behind whenever a run was cancelled or killed, and a busy spinning disk made its Postgres miss the readiness limit; consumer: pebblestone (#893).

### Fixed

- **The test Postgres runs on tmpfs** (`tests/conftest.py`): the image's anonymous data volume is gone, so no run leaves one, and the server starts in seconds rather than minutes under disk contention. Measured on the household CI host: 8 s ready, `Mounts: []`.

### Consumer must change

- Nothing: `copier update` carries it. Delete any orphaned anonymous Postgres volumes already on a CI host.

## [2026.10.94] - 2026-10-31

Need: a document with a wide table or a long URL scrolled the page sideways at 360px; consumer: caspo.

### Fixed

- **`DocumentReader` bodies no longer overflow at phone width** (`@poodle64/ui` 2026.10.33, floor `^2026.10.33`).

### Consumer must change

- Delete any app-owned `contain: inline-size` / `overflow-wrap` rules on `.prose` or `.ds-prose` from `app.css`; the package owns them.

## [2026.10.93] - 2026-10-30

Need: the shell's three faults the operator found walking caspo (30/10/2026); consumer: caspo.

### Changed

- **The rail's collapse toggle is in the rail** (`@poodle64/ui` 2026.10.32, floor `^2026.10.32`), at its foot, not in the top bar.
- **Members is a settings section, not a page of its own.** The route moves from `/workspace` to `/settings/members`, inside the settings layout, so it is drawn in the same panel frame and `PageHeader` as every other setting. `settingsSections()` lists it in a "This workspace" group (named from the frame's `workspaceLabel`) between the app's own groups and "This deployment", so `/settings` now opens on the first section the app declares and, for an app with none, on Members.

### Consumer must change

- In `src/lib/app-frame.svelte`, set `membersHref` to `'/settings/members'` (the template's default moved; an app-owned frame is not rewritten by `copier update`). Any app link, test or redirect to `/workspace` moves with it; the old route is gone, not redirected.
- A section's pages live in the rail (`NavItem.children`) and nowhere else: a bar control that navigates between them (a `Segmented` or tabs in `ShellControls`, the rule's "scope control" being only what changes the view and never navigates) duplicates the rail and is the app's to remove.

## [2026.10.92] - 2026-10-30

Needs: the report trigger is drawn as the bug the operator ruled it should be (30/10/2026), and a chat page can say where a person's question goes; consumer: caspo.

### Added

- **A chat page can carry one line under the composer: `composerNotice`** (`@poodle64/librarian` 2026.10.16, which stamped apps now pin). An app returns it from `copy()` in `frontend/src/lib/agent/app.ts` (`{ composerNotice: 'Your questions go to … [More on the About page](/about).' }`); `ask-box.svelte` already hands that copy to the composer. It shows on every visit, quietly, never a modal; `[text](/path)` and `[text](https://…)` become links. Absent, nothing renders.

### Changed

- **The shell's report trigger is a bug** (`@poodle64/ui` 2026.10.31, floor `^2026.10.31`): the bar button and the phone drawer's foot row draw Lucide `bug` where they drew a speech bubble with a plus, which read as "new conversation" beside a chat. The label stays "Report a problem".

## [2026.10.91] - 2026-10-29

Need: an app's conversations have a retention period the operator sets, and a delete that leaves nothing behind (radar-hooves/caspo#180); consumer: caspo.

### Added

- **`agent.conversation_retention_days`, a setting on the settings page under This deployment.** Whole days, 0 to 3650; the default 0 keeps every conversation until its owner deletes it, so no period is a code default. When set, `retention.sweep` (run by `jobs.supervise` on every worker, each minute, 100 a pass) deletes each conversation idle longer than the period, skipping one still being answered. An app reads it with `app_slices.settings.get_value(db, "agent.conversation_retention_days")` (`api/agent/settings.py` declares it) and sets nothing: the operator sets it on `/settings`.

### Changed

- **One delete for a conversation, however it goes.** The owner's delete, "Delete all" and the sweep share `retention.erase`: the agent's files first, then the row, so a failure leaves it listed. A deleted conversation leaves no turn row, no stored answer or share, and nothing on disk. `agent_common.LocalAgent.forget` now also removes what the CLI filed under the session id in the persona's home (todos, file history, debug log), which it left before.
- **"Delete all" names the count and focuses Cancel** (`@poodle64/librarian` 2026.10.15, which stamped apps now pin): "Delete all 43 questions? This can't be undone." The route is the existing `DELETE /api/agent/{persona}/conversations`, one persona at a time; it spares a conversation still being answered.

Migration: `copier update` carries the code, the stamped floors (`agent-common>=2026.10.91`, `@poodle64/librarian` 2026.10.15) and the new `api/agent/settings.py`. An app that overrode `clearAllPrompt` or `clearAllDetail` adds `{count}` and `clearAllPromptOne`. Nothing is deleted until the operator sets a period.

## [2026.10.90] - 2026-10-29

Need: the numbers a colleague sees on an answer agree: the count of sources and the numbers on their rows are the ones the answer cites; consumer: caspo.

### Fixed

- **The sources fold lists the sources the answer cites, not everything retrieved** (`@poodle64/librarian` 2026.10.14, which stamped apps now pin). Migration: bump `@poodle64/librarian` to 2026.10.14; a host with its own citation pane numbers it off `citedSources`.

## [2026.10.89] - 2026-10-29

Need: every control in the shell's bar and drawer is at least 44px on a phone (radar-hooves/caspo#188); consumer: caspo.

### Fixed

- **The shell's touch targets meet the 44px floor** (`@poodle64/ui` 2026.10.30, which stamped apps now pin): Menu, theme, search, Account, brand link and drawer rows at a coarse pointer only; desktop density is unchanged. Migration: bump `@poodle64/ui` to 2026.10.30.

## [2026.10.88] - 2026-10-29

Need: an app's chat persona answers each caller on a model chosen by who is asking, with no control shown (radar-hooves/caspo#183); consumer: caspo.

### Added

- **A chat persona routes its model by the caller's entitlement.** A `config/chat.yaml` row takes `models`, a map of entitlement to model alias, and `model`, the alias for a caller who holds none of them. The first entry of `models` the caller holds answers them (the reserved `admin` among them; `viewing-as` narrowing applies), else `model`, else the `model` of the persona's `settings.json`. The alias reaches the CLI as `--model`, which outranks `settings.json`, so the row decides; the page shows nothing. A malformed `model` or `models` stops the app at start. `agent_common.LocalAgent` takes `model`; `chat.agent` and `chat.for_turn` take `model=`, which `chat.model_for(persona, entitlements)` computes. The stamped floor is `agent-common>=2026.10.88`.

```yaml
outrider:
  name: Outrider
  model: credit/sonnet      # everyone else
  models:
    admin: saiyan/sonnet    # first held wins
```

### Migration

`copier update` carries the code and the floor. An app routes by adding the two keys to its `chat.yaml` row; one that adds neither answers on its `settings.json` model as before. Jobs (`api/agent/jobs`) keep their own model.

## [2026.10.87] - 2026-10-28

Need: an app commits `frontend/scripts/layout-gate.mjs` as stamped (radar-hooves/app-factory#56); consumer: caspo.

### Fixed

- **`layout-gate.mjs` is formatted to the stamped `.prettierrc`.** Two `console.error` lines ran past the 100-column printWidth, so a stamped app's prettier hook rewrote the file and the template-parity gate refused the rewrite. Every other non-Jinja file under `template/frontend` already passes `prettier --check` with the stamped config.

### Migration

`copier update` carries the file.

## [2026.10.86] - 2026-10-26

Need: stamped apps check the root handoff in its new form (operator ruling 26/10/2026; master-project#400, Sunset Review Sitting 12); consumer: every stamped app.

### Changed

- **`check-handoff-tracks-work` reads `HANDOFF.html`.** The hook's `files:` in `template/.pre-commit-config.yaml.jinja` is now `^HANDOFF\.html$`; the `check-handoff-closed-trailer` hook is unchanged, and its name now says removals name their ids (`Handoff-closed: <id>, <id>`). A repo with no `HANDOFF.html` still passes.

### Migration

`copier update` carries the hook. Converting an app's own `HANDOFF.md` is that app's session, with master's handoff skill.

## [2026.10.85] - 2026-10-26

Need: the per-repo DESIGN.md retires (operator ruling 16/10/2026; master-project#378, #400); consumer: every stamped app.

### Removed

- **The factory no longer stamps `DESIGN.md`.** `template/DESIGN.md.jinja` and its `_skip_if_exists` entry are gone, and so is `@poodle64/design-tokens`' `templates/DESIGN.md.template` (dropped from the package's `files`). The design system lives in Penpot and the token package; an app's rulings live in its product docs. The design-tokens README now carries the `app.css` wiring (font-size, `@source`, primary override) the template's section 8 held.

### Migration

An app's existing `DESIGN.md` is left untouched by `copier update`; its own agent deletes it, moving any rulings into its product docs first.

## [2026.10.84] - 2026-10-26

Need: numbered handoffs are replaced by one committed root `HANDOFF.md` per repo (master-project#400, Sunset Review Sitting 12); consumer: every stamped app.

### Changed

- **`.pre-commit-config.yaml` matches master's canonical handoff gates.** `check-handoff-status-chain` and `check-handoff-retention` are gone (master deleted their scripts, so a stamped app declaring them failed any commit staging a handoff). `check-handoff-tracks-work` watches `^HANDOFF\.md$`; `check-handoff-closed-trailer` is added at the `commit-msg` stage, and `commit-msg` joins `default_install_hook_types`.

### Migration

Re-stamp (`copier update`), then run `pre-commit install` once so the `commit-msg` hook is installed. The desktop skeleton carries none of these gates and is unchanged.

## [2026.10.83] - 2026-10-26

Need: a small UI change must not cost 20 to 70 minutes of hand-run layout gating (master-project#400, Sunset Review Sitting 12); consumer: caspo.

### Changed

- **`pnpm layout-gate` gates the routes a change touches, not every route.** It was a crawl of the whole rail, 9 to 10 minutes a run with the judge on, repeated 7 to 8 times in one session. `pnpm layout-gate` now takes the routes from the `+page` files that differ from `origin/main` (working tree and untracked files included); `pnpm layout-gate /library /settings` names them; `pnpm layout-gate --all` is the whole-app sweep, kept for CI or a release; `--list` prints the routes and stops. A diff of only shared files (`src/lib`, a `+layout`, `app.css`) reaches routes it cannot name, so the run stops and asks for them rather than guessing or sweeping. A `[param]` page asks for a concrete URL. `LAYOUT_GATE_ROUTES` still works under the spec directly. `DESIGN.md` now tells an agent to run it once, at the end, on the changed routes.
- Measured on the console kit (judge off, so the model's per-route minutes are not in it): a named route ran in 24.6 s against 33.4 s for the four-route crawl, the gap being render and discovery; with the judge on, cost is linear in routes, three at once.

### Migration

Re-stamp (`copier update`): `package.json`'s `layout-gate` script becomes `node scripts/layout-gate.mjs`, which the stamp adds. A caller running `playwright test --config playwright.layout.config.ts` directly still sweeps everything.

## [2026.10.82] - 2026-10-26

Consumer: library#185. A deploy left a browser holding an older cached shell on a blank page, and an app with a userinfo URL but no audience answered every machine bearer with a silent 401.

### Security

- **An app whose bearer gate has no audience started anyway and 401'd every machine caller in silence.** With `<APP>_OIDC_USERINFO_URL` set and `<APP>_OIDC_AUDIENCE` empty, `create_app()` now refuses to start (a `RuntimeError` naming both variables); before, it logged an error. The check is not a settings validator, so a process that reads settings but never serves `/mcp` (a worker) still starts, and an `app_hooks.mcp_auth` replacement gate is exempt. An empty userinfo URL still only warns.
- **The `entrypoint.sh` comment claimed the deploy runs `migrate` as a pre-flight.** It does not; the comment no longer says so.

### Fixed

- **A browser holding a shell cached from an earlier build rendered blank after a deploy.** Builds before 2026.10.55 sent no `Cache-Control` on the shell, so it was held on heuristic freshness and its entry modules 404'd in the new image (measured on library#207: four blank warm navigations before one rendered). A missing `/_app/immutable/entry/*.js` that the current shell does not name is now answered with a no-store module that reloads the page once per URL, with a 15 s guard; the reload revalidates the no-cache shell. Every other miss keeps its 404, so SvelteKit's own recovery and `hooks.client.ts` still handle a live stale tab's chunks, and a broken build still surfaces. Proven in Chromium, Firefox and WebKit (Playwright 1.58.2) against a heuristically cached shell; with the old 404 all three stayed blank. Chosen over carrying the previous image's assets: it needs no change to the household image build, it covers source-run apps and shells older than one deploy, and it does not leave an old UI on a new API.

### Migration

Before taking 2026.10.82, or any release from 2026.10.68 on, set `<APP>_OIDC_AUDIENCE` to the app's Authentik client id(s) in its production environment wherever `<APP>_OIDC_USERINFO_URL` is set, and in any test fixture that builds `create_app()` with a userinfo URL. Otherwise the new container refuses to start: Watchtower has already replaced the old one, so the app is down for up to the deploy's 300 s watch, then the deploy goes red and rolls back to the prior digest, and every later deploy stays red until the variable is set. The stale-shell reload needs nothing beyond taking the release and its re-stamped parity manifest; an app still on a build before 2026.10.55 should take 2026.10.82 directly at its crossing.

## [2026.10.81] - 2026-10-24

Need: the operator's "Transparency on the front page does not work" (24/10/2026); consumer: caspo.

### Fixed

- **The composer's collection picker is never painted over** (`@poodle64/librarian` 2026.10.13, which stamped apps now pin): it draws in the top layer on an opaque surface, so cards below it no longer cut its rows. Migration: bump `@poodle64/librarian` to 2026.10.13.

## [2026.10.80] - 2026-10-24

Consumer: caspo. The 2026.10.78 rubric line about a "More actions" button made the judge fail every phone page whose scope controls or body toolbar are not bar actions.

### Fixed

- **The layout gate's bar-title rubric judges the title alone.** Migration: take `tests/layout/layout-gate.spec.ts` from the render.

## [2026.10.79] - 2026-10-24

Consumer: caspo. `tests/layout/layout-gate.spec.ts` in 2026.10.78 failed a stamped app's `prettier --check`.

### Fixed

- **The layout gate spec is prettier-clean.** Migration: take `tests/layout/layout-gate.spec.ts` from the render.

## [2026.10.78] - 2026-10-24

Need: the operator's standing complaint of text that is cut off for no reason (24/10/2026); consumer: caspo, whose phone bar read "Security › Overv…" and "B…".

### Changed

- **The phone bar never cuts its title** (`@poodle64/ui` 2026.10.29, which stamped apps now pin): below `sm` the bar shows the page's one name (a section's "Overview" reads as the section), and the page's own actions, registered with the new `ShellActions`, fold into one "More actions" menu. Desktop is unchanged. Migration: bump `@poodle64/ui` to 2026.10.29; where an app drew page actions in its own `actions` snippet, register them with `ShellActions` instead.

### Fixed

- **`pnpm layout-gate` judges settled pages**: it waits for no `[aria-busy="true"]`, no skeleton and loaded fonts before each capture (a different route failed on each run, judged mid-load), and fails a route whose phone bar title is cut. Migration: take `tests/layout/layout-gate.spec.ts` from the render.

## [2026.10.77] - 2026-10-24

Need: the operator's standing complaint of text that breaks or cuts for no reason (24/10/2026), and app-factory#53; consumer: caspo. v2026.10.76 was tagged on `7ba114f3` while this was in flight, so it does not carry it.

### Changed

- **A rail label never truncates, and `NavItem.badge` takes an icon form** (`@poodle64/ui` 2026.10.28, which stamped apps now pin): `badge: { icon: Lock, label: 'Only you' }` draws a 12px icon pill with `label` as its tooltip and accessible name; the string and number forms still work. The label wraps instead of ending in an ellipsis. Use the icon form wherever a label could collide with its badge (documented in the package README). Migration: bump `@poodle64/ui` to 2026.10.28 and give a wordy badge the icon form.
- **A past-questions row is its title** (`@poodle64/librarian` 2026.10.12, which stamped apps now pin): the time and the full question are the row's tooltip, the "···" menu shows on hover and keyboard focus (always on touch), and the title wraps to two lines before it cuts. Migration: bump `@poodle64/librarian` to 2026.10.12.

### Fixed

- **`pnpm layout-gate` no longer hangs on an app whose rail starts collapsed** (#53): a fresh browser context leaves the pointer at (0,0), inside the rail, so the collapsed rail peeked open over its own toggle and Playwright retried the click until the test timeout. `settle()` moves the pointer to the frame's far corner before each click and capture. Migration: take `tests/layout/layout-gate.spec.ts` from the render.

## [2026.10.76] - 2026-10-24

Need: a chat persona can be offered with no attachments; consumer: pebblestone (its portal chat policy forbids attaching third-party documents, and none of its personas may Read). v2026.10.75 was tagged on `9b6e85c` while this was in flight, so it does not carry it.

### Added

- **A chat persona can take no files** (`attachments: false` on its `config/chat.yaml` row; default true, so no other app changes). `GET /api/agent/personas` carries `attachments`, `AskBox` passes it to the Composer, so neither the chat page nor a Home page's box offers Attach, and `POST /api/agent/{persona}/ask` refuses a multipart body for that persona before reading it (400 "<name> takes no attachments"): nothing stored, no turn charged. No kit release: `@poodle64/librarian`'s Composer already takes `attachments`. Migration: regenerate `schema.d.ts`, and set `attachments: false` on each row that takes none.

## [2026.10.75] - 2026-10-24

Need: the collection picker the operator asked for (24/10/2026, subjects then collections); consumer: caspo. v2026.10.74 was tagged on `9b49eac6` while this release was in flight, so it does not carry the picker.

### Changed

- **The collection picker is two steps, subject then collection** (`@poodle64/librarian` 2026.10.11, which stamped apps now pin): subjects on the left each with its count, "All of <subject>" then its collections on the right, search across both, a bottom sheet under 48rem; every name wraps and nothing truncates. New copy keys `subjectsLabel`, `allOfSubject`, `subjectRow`, `inSubject`, `backToSubjects`. Migration: bump `@poodle64/librarian` to 2026.10.11.

### Fixed

- **`kits/typescript`'s build-and-test job runs on `atlas`** too: on huginn, which has no npm, it failed at Setup pnpm.
- **The stamped chat-page test drives the two-step picker**: its scope-by-subject case opens the subjects list, then the subject's own list.

## [2026.10.74] - 2026-10-24

Need: a persona whose CLAUDE.md is a thin file of `@` imports keeps its identity in a chat turn; consumer: pebblestone (five personas importing their briefs from `company/`, the business's one declarative source, one of them nesting three more).

### Fixed

- **A chat turn's persona brief has its `@` imports expanded** (`agent-common`): `Persona.brief()` (`persona.expand`) replaces each `@<path>` at a line's start or after whitespace, outside a code span or fence, with that file, resolved against the file naming it (the seeded `CLAUDE.md` the session would read first) and followed to Claude Code's five hops; a prose mention naming no file (`accounts@`, `ask @someone`) stays text; `cli.argv` appends it for a restricted turn. Since 2026.10.60 a restricted turn took CLAUDE.md raw, so a persona of imports answered with no brief. An unreadable import standing alone on its line or list item, a cycle or a sixth hop raises `ImportUnreadable` (a `ValueError`), and `INSTRUCTIONS_LIMIT` holds of the expanded text. A job is unchanged: its CLI follows the imports itself. Migration: take `agent-common` 2026.10.74.
- **The stamped `handOff` passes `svelte/no-navigation-without-resolve`**: `lib/agent/chat.ts` wraps its `goto` target in `resolve()` from `$app/paths`. The rule is off for `.svelte*` files only, and eslint-plugin-svelte 3.22.0 reports this plain `.ts` call. Consumer: pebblestone.
- **`Publish kits/python` and the self-test's render job run on `atlas`**, not the whole `household` pool: they read atlas's upload password file and its index's LAN address. huginn joined the pool and took v2026.10.72's publish, so `agent-common` 2026.10.72 was never served (2026.10.73's ran on atlas and was).

## [2026.10.73] - 2026-10-24

Need: the operator's ruling of 24/10/2026, "the app factory is the right place to own this, and that way, each app, like CASPO, doesn't need to think about what it needs to do on the page, it just chooses the page type that it wants. The less that an app has to think, the better; all the thinking should have already occurred in the templates"; consumer: caspo.

### Changed

- **A route says what kind of page it is, and the shell lays it out** (`@poodle64/ui` 2026.10.27, which stamped apps now pin). The frame passes `pageType={page.data.pageType}` and `title={page.data.title}` to `AppShell`, where it passed `measure` and `padded`, and a route returns `pageType` from its load: `reading` (the default: one centred 44rem column, a `PageAside` beside it, the pair centred), `panel` (a `PagePane` flush against the rail, the content beside it left-aligned) or `tool` (the whole frame, the content filling it and scrolling inside itself, the page never scrolling). Settings is a panel page (`settings/+layout.ts`), and its bar reads "Settings › Account"; the chat page is a panel page whose pane is past questions; Members and the shared answer are reading pages, the answer's wrapper gone. The layout is Gemini's (google/pro), from caspo's pages at 1673 and 390px; `@poodle64/ui`'s README §Page types records where it differs and why. Migration: in `app-frame.svelte` replace `measure={…}` and `padded={…}` with `pageType={page.data.pageType}` and `title={page.data.title}`; replace `measure`/`padded` in every route's load with `pageType` where it is not `reading`; delete every page's own `mx-auto`, `max-w-*`, page padding, negative margin and `.ds-measure`, and any frame table mapping paths to widths; move a hand-placed right-hand column into `PageAside` (`ContextColumn` already is one) and a second column beside the rail into `PagePane`; an app's own test that found the chat column or its bar action by `chat-past-column` or `chat-past-questions` finds `ds-page-pane` or `ds-page-pane-open`.

### Added

- **`pnpm layout-gate`**: renders every route in the rail, `/`, and `/settings` where the app serves it, at 1673x1679 and 390x844, signed in as the E2E suite is (`playwright.layout.config.ts` reuses the app's own `playwright.config.ts` and its `webServer`; `LAYOUT_GATE_BASE_URL` gates a server already running), and sends each route's pair to `google/pro` through the LiteLLM proxy, falling back to `openai/sol` only if Gemini errors, naming which judged. The rubric: composed as one whole, no void or stranded element, nothing floating over content, no page scroll on a tool page, one right edge per text column, phone thumb reach, and the bar's title; a missing bar title, a missing page frame, a signed-in route without the shell or one that left the app, a tool or panel page that scrolls, sideways scroll, an HTTP error or Vite's error overlay fail without asking, and a gate that never reaches the signed-in app fails outright. It writes `test-results/layout-gate/report.{md,json}` and exits non-zero on any broken page. It needs `LITELLM_URL` and `LITELLM_VIRTUAL_KEY`, a key vended from the broker; `LAYOUT_GATE_JUDGE=off` dry-runs it, `LAYOUT_GATE_ROUTES` names the routes. Proved on the console's three page types: 4 routes, 0 broken, judged by google/pro. Migration: take `tests/layout/` and `playwright.layout.config.ts` from the render and add the script; a layout change does not land until it passes.

### Fixed

- **A stamp of 2026.10.72 builds**: its chat page imported `ShellActions` and `@poodle64/librarian` APIs (the dated list's `oncollapse`, `Chat.clear`, `ask`'s `group`) that no published release of either package carried, against pins of `@poodle64/ui` `^2026.10.26` and `@poodle64/librarian` `2026.10.9`. This release pins `@poodle64/ui` `^2026.10.27` and `@poodle64/librarian` `2026.10.10`, which carry what the page uses, and the backend `agent-common>=2026.10.72` for the listing's `short_title` and `subject`. Migration: an app at 2026.10.72 takes this release.
- **A configured actors file that is missing now raises**: `ActorRegistry(path)` raises `FileNotFoundError` naming the path instead of skipping it, which left only `local-console` registered and refused every HTTP caller as unregistered. `ActorRegistry(None)` is the only way to run with no file. Need: an image that left `<APP>_ACTORS_CONFIG_PATH` unset resolved the default into site-packages and the outage hid; consumer: pebblestone.

## [2026.10.72] - 2026-10-24

Need: Past questions as a column beside the conversation with Clear all at its foot (the operator, 24/10/2026); consumer: caspo.

### Changed

- **The `design-arbitrary-values` hook fails on a NEW colour or size literal only**, through `frontend/scripts/check-arbitrary-values.mjs`, which runs `ds-check-arbitrary-values src` and ratchets its hits against `frontend/.arbitrary-values-baseline.json` (`{"<file> [<value>]": count}`, no line numbers). The bin scans the whole of `src` with no baseline, so an app with literals from before the gate failed every frontend commit on files it never touched. A banked count may fall and never rise; a clean app needs no baseline file; `pnpm lint:arbitrary` runs it. The baseline is app-owned (`_skip_if_exists`). Need: pebblestone could not commit a frontend change against 232 literals in 36 files (pebblestone-51, 24/10/2026); consumer: pebblestone. Migration: after `copier update`, run `node scripts/check-arbitrary-values.mjs --baseline` in `frontend/` once and commit `.arbitrary-values-baseline.json`; with the file present `--baseline` only drops what was fixed.

### Added

- **`app_hooks.agent_turn_settings(persona, effort, thinking) -> (effort, thinking)`**: `chat.agent` calls it at the start of each chat turn with the deployment's chat effort and thinking and runs the turn at what it returns, so an app can let an admin switch thinking on without editing `chat.py`. Absent, or raising (logged), the turn runs as before. Need: an admin toggle for thinking (the operator, 24/10/2026); consumer: caspo (app-factory#49).
- **The scope picker lists each collection by its short title under its subject, and a question narrows to a whole subject** (the library's listing carries `short_title` and `subject: {name, title}`, library 5489b279). `agent-common`'s `Collection` carries `short_title` and `subject` (`Subject`); `CollectionRead` passes both (`SubjectRead`); `AskRequest` takes `group`, never with `collection` (422), which the turn's retrieval expands to the collections the person's own listing puts under it, ending the turn unasked where there are none; `StoredTurn.group` reads it back, and a follow-up keeps earlier citations only within the same scope. The one question box maps the listing with `choiceOf`, the chat page keeps a subject in its address (`?group=`) beside `?collection=`, and Home's box hands one over. Migration: take the `agent-common` and `@poodle64/librarian` releases that carry this together, and regenerate `schema.d.ts`.
- **Past questions is a column beside the conversation from 1024px**, in the page and not the rail, flush against the rail and sized as it is (the shell's `--ds-shell-rail-width` and `-collapsed` tokens), folded to its edge or open as the reader left it: New question at its head, rows dated under Today, Yesterday and Earlier each with its acts, and Clear all at its foot behind an AlertDialog whose action is destructive. Narrower, the bar's own Past questions action (`ShellActions`) opens it in a sheet. The toolbar above the transcript keeps New question only where the column does not show, and the page is unpadded (`padded: false`). Migration: bump `@poodle64/ui` and `@poodle64/librarian` to the releases that carry `ShellActions` and the dated list; an app whose own layout or tests found the toolbar's Past questions button finds the column (`chat-past-column`) or the bar's action (`chat-past-questions`).
- **`DELETE /api/agent/{persona}/conversations` (`clearConversations`)**: forgets every one of the caller's own conversations with the persona as `delete` forgets one, and leaves one still being answered. The stamped `chatTransport` wires it as `clear`. Migration: regenerate the app's `schema.d.ts`.

### Fixed

- **The chat's collection listing is shared across the worker pool**: one file per person (a hash of the library and the person's uid, never shared between persons) under the container's temporary directory, held for `LISTING_SECONDS`, so a page load another worker already listed for needs neither the token exchange nor the library (0.9–1.7 s on a miss, measured in Tempo 24/10/2026). An unwritable directory is logged and every load lists afresh, as before. Need: chat page loads of over a second across five workers; consumer: caspo.
- **The `/mcp` refusal warning names who was refused**: `MCP HTTP tool call rejected: <reason> (client_id=<id>)`. The id is the OIDC `sub`, not a secret; the registered list stays out of the log. Need: an operator could not tell who was refused; consumer: pebblestone.

## [2026.10.71] - 2026-10-24

Need: the operator's rulings of 24/10/2026 on caspo's chat page and chrome ("it needs to look and feel exactly like claude code, where you can actually see that something is going on"; the briefing button, "how many times you're gonna click that"; the scope disclosure, which Home and About already say); consumer: caspo.

### Changed

- **The bar says where you are as "Section › Page"; Settings and feedback each have one home** (`@poodle64/ui` 2026.10.26, which stamped apps now pin; the operator, from a page-by-page map of the UI: "You don't need to have six places to achieve the same thing"). A child page's bar title is "Securities › Trading", a top-level page's its one name, and it shows on a phone, truncated. Settings is the account menu's item only: `AppShell` loses `settingsHref` and `settingsLabel` and the rail has no foot row. Feedback is an icon in the bar's right group from md, before the app's own `actions`, and a row in the phone drawer; the floating button and the room reserved for it are gone. `ReportWidget` keeps its props, POST and test ids. Migration: bump `@poodle64/ui` to `^2026.10.26`; drop `settingsHref` (and `settingsLabel`) from `AppShell`; wire `onAccountSettings` on `AppIdentity`, which now reads "Settings" and shows only when wired; an app's test that clicked the rail's Settings row or the floating report button opens the account menu, or clicks `ds-shell-report` (`ds-shell-drawer-report` on a phone); `activeNavLabel` is `activeNavTitle`; stop reading `--ds-report-reserve` and `--ds-report-beside`.
- **The chat page's turn shows its work as Claude Code does** (`@poodle64/librarian` 2026.10.9, which stamped apps now pin): each step a row as it starts, one turning working line at the foot of the turn with its verb, seconds and Stop, the working-out open as it is written, and a briefing written as a document opened as that document. The page passes `retrieves` (the persona searches its collections first) and `onstop` to `Conversation`.
- **The chat page's composer offers no briefing control.** A briefing is asked from a Home page's box (`AskHome`), which still offers it, and one handed over still reads as its card. `AskBox`'s `onbriefing` is optional.

### Fixed

- **The chat composer's controls are one row at every width** (`@poodle64/librarian` 2026.10.9): Send stays at the right of the box on a phone.

### Added

- **`ChatExtensions.scope`**: what the chat page says a persona answers from, in the app's own words, in place of the page's sentence; an app that says it on its Home or About returns nothing, and the page shows none.

Migration: bump `@poodle64/librarian` to the release that carries this; an app whose own turn (`ChatExtensions.Turn`) drew its own working line renders the package's `Working` with `activityNow` (`@poodle64/librarian/steps`) and `onstop`, and its steps with `ActivityGroup` given `running`; an app whose `copy` overrode `working` with a list passes one string; an app that states its scope elsewhere exports `scope = () => undefined` from `$lib/agent/app`.

## [2026.10.70] - 2026-10-24

Need: two changes to caspo's chrome, the operator's rulings of 24/10/2026; consumer: caspo.

### Changed

- **`AppShell`'s collapse toggle leads the top bar** (`@poodle64/ui` 2026.10.25, which stamped apps now pin): first in the bar, before the page's title, with a thin separator after it, where the shadcn sidebar blocks put `Sidebar.Trigger`. The rail's header holds the brand alone. Same label, `aria-pressed`, `[` shortcut, test id and icons; md and up only. Migration: bump `@poodle64/ui` to `^2026.10.25`; an app's own test that found `ds-rail-collapse` inside `.ds-shell-rail` finds it in `header.ds-shell-bar`.
- **The scope picker's rows are one line, and group** (`@poodle64/librarian` 2026.10.8, which stamped apps now pin). `CollectionChoice` loses `description` and takes optional `shortTitle` and `group: { name, title }`; with groups, headings are rows that pick all of a group. `Composer` takes `group` and `ongroup` beside `collection` and `oncollection`; a pick calls both, one with `undefined`. Migration: bump `@poodle64/librarian` to `2026.10.8`, drop `description` from the choices, pass `shortTitle` and `group` where the host has them, and map a `group` selection onto the ask route's collections.

## [2026.10.69] - 2026-10-23

Need: prose blocks of different font sizes in one column should end at the same right edge; consumer: caspo.

### Changed

- **`.ds-measure` and `--ds-shell-measure-prose` are `40rem`, not `72ch`** (`@poodle64/ui` 2026.10.24, which stamped apps now pin). Migration: bump `@poodle64/ui` to `^2026.10.24` and delete any local prose-measure variant (`--measure-prose`, `.measure-prose`, `max-w-prose`, `max-w-[72ch]`) in favour of `class="ds-measure" data-measure="prose"`. Nothing else changes.

## [2026.10.68] - 2026-10-23

Need: close the gaps in factory-owned code that caspo's self-assessment against the ASD ISM found, before its colleagues arrive: a bearer minted for another app replayed at `/mcp`, uploads never checked by content, the running app holding the database owner role, and no record of privileged actions; consumer: caspo.

### Security

- **`/mcp` takes only a bearer issued for this app.** Authentik's one userinfo endpoint vouches for a token minted for any application on the instance, so the gate now also requires the JWT's `aud` to name `<APP>_OIDC_AUDIENCE` (comma-separated client ids). An opaque token, a missing `aud` or no configured audience is a 401, before userinfo is asked. Tokens this app's own exchange issued are unchanged.
- **Attachments are checked by their bytes** (415): images by signature, a PDF by `%PDF-` and with no `/JavaScript`, `/JS` or `/Launch` name (best effort on the raw bytes), a docx as a zip holding `word/document.xml` with no `vbaProject.bin` and no zip bomb (over 100 MB expanded, or a member of 1 MB or more past 50:1), a txt or md as UTF-8 without NUL. Malware scan: ClamAV is the household scanner (`fleet/content-security.md`), but a container cannot reach the host's clamd socket and this repo provisions no network-reachable one, so it is **off by default**; `<APP>_AGENT_CLAMD_HOST` (and `_PORT` 3310, `_TIMEOUT_SECONDS` 30) turns on a clamd INSTREAM scan that fails closed (422 on a signature, 503 when clamd cannot answer). Set the daemon's `StreamMaxLength` to at least 20 MB.
- **The app can run as a role that only reads and writes its tables.** `POSTGRES_RUNTIME_USER` (empty by default: the owner, as before) names a login role; its password is vended from the broker credential `<project>-db-runtime` field `password` (or `POSTGRES_RUNTIME_PASSWORD_FILE`), asked for only when the user is set. Migrations still run as the owner at start-up and then grant the role `SELECT/INSERT/UPDATE/DELETE` and sequence use on `public`, with default privileges for later tables, `CREATE` on `public` revoked and `alembic_version` closed to it. The role is created on the database host (never by the app). Limits: on Postgres 14 and earlier `PUBLIC` still holds `CREATE` on `public`, so no-DDL holds from 15; and the owner password is still in the container's environment for the migration step, so this bounds a flaw in the app's queries, not code execution in the process.
- **Privileged actions and refusals are security events.** One JSON line each on the `<package>.security` logger, through the telemetry the app already ships (no new store): `entitlement_denied` (module gates, the admin-area gate, a chat persona), `admin_user_updated` (the admin area's only mutation, with the old and new flag), `view_as_used` and `view_as_denied` (once per person and asked set in ten minutes), `mcp_tool_denied` (every refused call; a refused list entry once in ten minutes). Fields: `security_event`, `outcome`, `event_class="security"`, `actor_id`, `actor_uid`, `actor_username`, `actor_type`, `actor_entitlements` (on a denial), `source_ip`, `http_method`, `http_path`, `target`, `reason`. Find them with `{service_name="<app>"} | json | event_class="security"`. Entitlement grants and revocations are made at the identity provider, so its own log is their record.

### Migration

Set `<APP>_OIDC_AUDIENCE` to the app's Authentik client id (or the shared gateway client's) wherever `<APP>_OIDC_USERINFO_URL` is set: until then every machine bearer at `/mcp` is a 401 and startup logs an error naming the variable. A consumer's own `/mcp` bearer tests mint a JWT with `aud` (`tests/support/machine_token.py`). To adopt the runtime role: create a `LOGIN`-only role on the database host, add the `<project>-db-runtime` credential to the broker for the app's consumer, set `POSTGRES_RUNTIME_USER` in the deployment's committed `.env`. Upload tests that post placeholder bytes as a `.png`, `.pdf` or `.docx` post real ones (`tests/support/attachments.py`). Nothing else changes.

## [2026.10.67] - 2026-10-23

Need: a persona's chart should draw on the household charting stack (`stacks/svelte-charting.md`: LayerChart), not Vega-Lite through vega-embed, and weigh nothing on a chat page's first load; a first answer should start within a second of Enter, a colleague's view should be the whole app's, and a stamped app should ship a default-deny CSP and bounded uploads and turns; consumer: caspo, radar-hooves/caspo#196 and caspo-67.

### Added

- **Home's question box is the chat page's own** (`AskHome`/`AskBox`: attach, briefing, scope, send; no model picker). Its send hands question, files, scope and briefing kind to the chat page, which asks at once. Closes a Home box that dropped files and scope on the way to the chat.
- **View as colleague** (admin-only, narrowing-only): the account menu keeps a ticked subset of the admin's entitlements for the tab and sends it as `X-View-As`; `/api/users/me` returns `held` and `viewing_as`. `apiFetch` carries the header for the chat's ask and the kit's settings page, report widget and alert bell (each takes a `fetch`). The library's collection cut is not narrowed. Closes previewing the app by signing in as a dummy account.
- **`@poodle64/ui`**: `AppIdentity` `themeToggle` (default true) hides "Switch theme" for a dark-only app; `SchemaForm` `validate` (default false: no client-side Ajv compile, which the CSP refuses); `fetch` on `SettingsPage`, `ReportWidget`, `AlertBell`.
- **An app's own art in three state surfaces**: `ChatExtensions.Thinking` (`lib/agent/app.ts`) replaces the chat's "working" line (`@poodle64/librarian` `working` snippet on `Conversation`), and the new app-owned `lib/art.ts` exports `ErrorArt` (given `status` and `message`, above the error page's words) and `LoadingArt` (in place of the layout's spinner). All default to none.

### Changed

- **The `vega-lite` visual is the `chart` visual**: `@poodle64/librarian` 2026.10.6 draws `chart` blocks with LayerChart, `{"title", "type": "bar" | "line" | "area", "x", "y": [fields], "data": [rows]}`, up to five series in `--chart-1` to `--chart-5`, 500 rows, numbers only; a block outside that shows its code. The renderer is a dynamic import, fetched when an answer carries a chart. `vega`, `vega-lite` and `vega-embed` leave the package (the kit lockfile loses about 290 lines) and the template's `ssr.external` workaround goes with them. `agent_common.visuals.FRAGMENTS["chart"]` tells the persona the format.
- **The Composer rests at three lines** of 1.125rem text, 44px controls and a 0.875rem scope label. Closes a box too small to write a real question in.
- **Faster first answer**: the exchanged library token is reused per person until 60 s of its life remain by the ask's retrieval and the collections route (the app's turn token and the library token handed into the turn are still minted per turn, in parallel); a person's collection listing is held 300 s and shared by the collections route and the ask, so a change to a person's collections can show up to 5 minutes late. The chat page builds `Chat` once the persona is known and sends a handed question at once; `lib/agent/chat.ts` exports memoised `personasOf`/`collectionsOf`, `handOff` and `warmChat`. Modelled on caspo's trace latencies, in-process and local chromium: repeat collections 3.7 s to 0.1-0.2 s; ask to CLI spawn 4.7-4.9 s to 2.8-2.9 s; Enter to ask POST 4.6 s to about 0.15 s.
- **`@poodle64/librarian` 2026.10.7** (`Chat.ask` takes `files`; the composer's size and scope control) and **`@poodle64/ui` 2026.10.23**. 2026.10.6 was published with the chart renderer, so these ship as the next version.

### Fixed

- **The settings page no longer logs "Error compiling schema" under the CSP**: Ajv compiles with `new Function`, so `SchemaForm`'s `validate` now defaults to false (an app's own form too) and the server's 422 is the toast. No `'unsafe-eval'`.
- **`app_hooks.content_security_sources`** (optional) admits an app's own origins (map tiles, an iframe, a font host) by directive; only `http(s)` origins, so never `'unsafe-eval'` or `'unsafe-inline'`.
- **`Identity.held` defaults to the entitlements**, so an `Identity` built without it no longer reports `held=[]` on `/me`.
- **A route's own `Content-Security-Policy` survives the middleware**: the artefact download's `sandbox` was overwritten by the app's policy.

### Security

- **Uploads are capped**: 10 files, 20 MB each, 50 MB together, `.png .jpg .jpeg .webp .pdf .docx .txt .md`, refused before reading (413, 415, 400). Closes an ask that read any body into memory.
- **Turns are bounded**: `<APP>_AGENT_MAX_CONCURRENT_TURNS` (8, across workers; 503 with `Retry-After`) and a per-person `<APP>_AGENT_ASK_RATE_LIMIT` (6/minute, per worker unless `<APP>_RATE_LIMIT_STORAGE_URI` names a shared store; the ceiling is the host-wide guard). Closes one person starting unlimited CLI processes.
- **A default-deny CSP**: script hashes computed at startup from the built shell, the `dark_first` seed now `static/dark-seed.js`, `/docs` exempt, `style-src 'unsafe-inline'` for mode-watcher and SvelteKit. Closes a page that ran any injected script.
- **`/mcp` holds a person to each tool's declared entitlement** (`meta=requires(...)`, FastMCP `AuthMiddleware`). An undeclared tool is refused to persons: an app with its own tools must declare each. Closes a person reaching a tool whose REST route they could not.

### Migration

A consumer on `vega-lite` changes `visuals: [vega-lite, ...]` to `[chart, ...]` in `chat.yaml` (an unknown language fails the app's start, not a request), pins `@poodle64/librarian` 2026.10.6 and deletes `ssr: { external: ['vega-embed'] }` from `vite.config.ts` (`copier update` moves the pin and the config). A conversation already saved with a `vega-lite` block shows that block's code. An app's own `visuals/vega-lite.md` fragment and renderer, if any, stay its own.

A consumer's own `/mcp` tools each declare `meta=requires(...)` or persons are refused them. A consumer that overrides `copy().allCollections` deletes it to take the factory's "All your collections" (the odd label was its own override; no factory change). Any new bare `fetch` in an app passes `apiFetch`.

## [2026.10.66] - 2026-10-22

Need: the operator's ruling of 17/10/2026 that a person chats with collections, so "room" is no word of the factory's; consumer: eight, via its orchestrator.

### Changed

- **The live surface no longer says "room":** the console chat page's comment, the librarian README's conversation-controls row, the chat page's `app.d.ts` note, a chat test and an e2e test title, the `ui` identity test's sample entitlement (`chat-pacman`), the design doc's prose, and the two conversation migrations' docstrings. No behaviour changes; no kit is republished. What stays is a name of old data: the `room` column in the two migrations, `room-<id>` entitlements and `config/rooms.yaml` in the migration table, and the retirement list's deleted `rooms` paths in `copier.yaml`. The library's `reading_room` tool is its own lane's.

## [2026.10.65] - 2026-10-22

Need: psycopg-binary has no Python 3.15 wheel, so Renovate's 3.14 to 3.15 bump broke the backend install; consumer: eight, radar-hooves/eight#149.

### Changed

- **The template's `renovate.json` holds `python` and `ghcr.io/astral-sh/uv` below 3.15**, so every app takes the hold once. An app that carries the same package rule in its own `renovate.json` (and a `.canonical-exceptions` entry for it) drops both on its next `copier update`. Remove the rule here when psycopg-binary ships cp315 wheels.

### Answered

- **`depth` was removed on purpose** in 2026.10.51 with `@poodle64/librarian` 2026.10.0: the rooms, the library's Milton through `/ask` and its quick and thorough ask went together, and a chat turn now runs one way. It is not restored: an app drops its quick and thorough control and the double quota charge, and a room page ports to the chat page.

## [2026.10.64] - 2026-10-22

Need: the chat page failed `svelte/prefer-svelte-reactivity` under eslint-plugin-svelte 3.23; consumer: casefile, via master-project Sitting 11, radar-hooves/master-project#384.

### Fixed

- **The chat page builds its query strings with `SvelteURLSearchParams`:** `address()` and `narrow()` in `chat/[persona]/+page.svelte` no longer use the bare `URLSearchParams`, so the stamped page lints clean on eslint-plugin-svelte 3.23 with no disable comment. Output is unchanged. An app that carries `eslint-disable` lines for this can drop them.

## [2026.10.63] - 2026-10-22

Need: Sitting 11 of the sunset review (huginn's runner now carries a `macos` label, so no stamped copy names a host); consumer: master-project sunset review, radar-hooves/master-project#384.

### Changed

- **The macOS legs select `[self-hosted, macos]`, not `huginn`:** the desktop CI's macOS matrix leg, the factory self-test's signing proof, and both `actionlint.yaml` files (labels `household`, `macos`). An app that pinned its own labels is unchanged.

### Not changed

- **`.claude/settings.json` is not factory-owned.** The template and skeletons render none, and `.template-parity.json` lists none, so no parity gate grades an app's `allowedMcpServers`. An app's commit that fails on parity fails on the files the manifest does list.

## [2026.10.62] - 2026-10-22

Need: Sitting 11 of the sunset review (the household runners carry a `household` label so public repos name no host; deleted rule files must reach the rules fence); consumer: master-project sunset review, radar-hooves/master-project#384.

### Changed

- **Every self-hosted runner label that named `atlas` is `household`:** the `runner_labels` default in `copier.yaml`, both `actionlint.yaml` files (labels `household`, `huginn`), the desktop skeleton's `release.yaml`, and the factory's own workflows. The macOS `huginn` legs keep their label. An app that pinned `runner_labels` is unchanged.
- **`rules-fence` runs `always_run: true`, keeping `files:`,** in the web template's and the desktop skeleton's pre-commit config. pre-commit's file list omits deletions, so a commit that only deleted or renamed away a `.claude/rules/*.md` never ran the hook; master's fence reads the staged set itself.

## [2026.10.61] - 2026-10-21

Need: Sitting 10's CI cut-over (the operator's rulings of 11/10/2026: one shape for every repo, what the factory stamps follows it); consumer: master-project sunset review, radar-hooves/master-project#377.

### Changed

- **The desktop skeleton stamps master's `change.yaml` caller, copied unchanged, and a `release.yaml` whose `gate` job waits for a green `change` run on the tagged commit** (app-owned after the first stamp, for its build jobs). It no longer stamps `ci.yaml` or `security.yaml`: the weekly scan is master's.
- **The desktop skeleton stamps `.claude/CLAUDE.md`** (app-owned) carrying the rule that a reported fix is committed unbumped and the tag is cut on the operator's word for the batch.

### Removed

- `ci.yaml` and `security.yaml` from the desktop skeleton. `desktop-ci.yaml` stays while bragi calls it.

## [2026.10.60] - 2026-10-20

Need: the operator's ruling of 20/10/2026 that caspo's Outrider is armed like pebblestone's Penny, for up to 50 Defence colleagues, "like the Claude Code VS Code extension in a browser"; consumer: caspo. `agent-common` 2026.10.60 and `@poodle64/librarian` 2026.10.5 carry it. Design: `docs/design/agent-console.md` §An armed persona.

### Added

- **An armed persona.** A persona that allows more than `Read` in its `settings.json` and names servers in its `.mcp.json` looks further when its passages fall short: the library's reader door as the same person (`LIBRARY_URL`, `LIBRARY_TOKEN` in the session), the web through supacrawl's fleet server, the files a person attached, the read-only servers it names, and documents it writes. A plain question keeps the turn it had: retrieval first, one model call when the passages answer it.
- **Documents.** A Markdown or HTML file the persona writes in its folder is kept as a version, announced with an `artefact` frame, recorded on its turn, shown beside the chat with every version, and downloaded as written (`GET /api/agent/conversations/{id}/artefact`), or as Word or PDF in the persona's `documents/` brand where the app installs `agent-common[documents]` (pandoc and typst, about 230 MB).
- **Edit and resend** (`POST ask` with `edit`): an edited question replaces itself and every turn after it, once the agent takes it.
- **The page in Claude.ai's pattern** (the operator's ruling of 20/10/2026, caspo's mock-up B): one fold per turn over its steps, read as a sentence ("Read your attachment, searched the library and the web, and wrote a minute · 6 steps") and opening on a row per step, a web search on the pages it found; thinking folded with its duration; edit on a question; the attachment above its question; a document as a card (title, kind, pages, version) and a Word chip, opening in a wider pane with a version picker, copy, download, "Changed since v1" and a bar beside each changed block, a full-screen sheet on a phone; the sources folded as "N sources · library · web", the web's numbered on from the library's. A reopened turn shows its tool steps, files and documents (`StoredTurn.steps`, `files`, `artefacts`).
- **Visuals in an answer**: a renderer registry keyed on a fenced block's language (`@poodle64/librarian/visuals`) draws `vega-lite` charts in the app's tokens, `timeline` and `card` blocks, and Markdown tables; "Drawing…" while a block streams, its raw text if it will not parse. A `chat.yaml` row's `visuals:` tells the persona the formats (`agent_common.visuals`, or the persona's own `visuals/<language>.md`); `ChatExtensions.visuals` adds a renderer.
- **A document's front matter** (`title`, `kind`, `changes`) and its page count reach the `artefact` frame and the stored turn.
- **An HTTP server whose header a `headersHelper` mints runs through the bridge** (`agent_common.remote`), chat's and a job's alike: the helper runs as the app, never in the session.

### Changed

- **Every chat turn runs `--restricted` under `dontAsk`**: file tools reach only the conversation's folder, no tool runs a command, and only the built-in tools in `CHAT_TOOLS` the persona's allow list names are offered. Its CLAUDE.md reaches it in the system prompt, `@` imports unfollowed; a persona whose CLAUDE.md leans on imports writes them in. A job is unchanged.
- **A chat persona's `.mcp.json` goes through the bridge**, as a job's does; a stdio server runs as the app.
- **`ToolWords.tally` and `repeat` are gone** from `@poodle64/librarian`: an app's `describeTool` returning either no longer type-checks. An app test that mocks `$lib/agent/app` names `visuals: undefined`. `copy.writtenVersion` reads "v{n}", and the library's source heading is `copy.fromTheLibrary`. Librarian 2026.10.4, published with this release's first half and adopted by no app, carried a `fences` prop and `WebList`; `visuals` and the sources fold replace them. vega, vega-lite and vega-embed are dependencies of the package (about 10 MB installed), loaded only when a chart is drawn.

### Fixed

- **A file a person attached now reaches the persona.** The ask route tested each upload against FastAPI's `UploadFile`, which no parsed form yields, and dropped every one. It takes at most 10 files of 20 MB each, and two of one name both arrive.

Take `agent-common>=2026.10.60` (the template's floor) and `@poodle64/librarian` 2026.10.5 together: the stamped slice calls `LocalAgent.artefact` and `ask(keep=)`, which no earlier kit has.

## [2026.10.59] - 2026-10-20

Need: three defects in caspo's Outrider answers on 19-20/10/2026 that every chat over collections shares (radar-hooves/caspo#177); consumer: caspo. `agent-common` 2026.10.59 carries them; every app with a collections persona takes them on re-stamp.

### Fixed

- **A source is a document.** The search's chunks are grouped by document: PACMAN Annex 7.E is one source with Parts 1.1 and 1.2 behind its one number, in the citations frame, the stored turn and the passages block, and the persona cites that number. `agent_common.collections.Passage` is now a chunk (`locator`, `text`) and `Source` the numbered document.
- **A follow-up is searched on its own words.** It is no longer glued to the question before it, which sent "write a summary into a markdown file" after a rent question to rent passages. The documents the previous turn cited are opened beside the search and join the sources only where they carry the follow-up's words; the persona is told its earlier passages are still in the conversation. The answer path stays one model call.
- **A table answer gets its row.** The first three documents are opened: a short one reaches the model whole, a long one as the sections, table rows and paragraphs that carry the question's words (a long table as its header and matching rows), within 20 000 characters. A document that cannot be opened in 5 s is logged and the passages stand alone.

Take `agent-common>=2026.10.59` (the template's floor): the stamped `ask.py` calls `Collections.opened` and reads `Source`, which no earlier kit has.

## [2026.10.58] - 2026-10-19

Need: caspo's operator dropped the visible search control from the top rail ("no one will use it", 19/10/2026), radar-hooves/caspo#177; consumer: caspo. Four of the stamped shell spec's cases failed in caspo because they required it. Every app takes the spec on re-stamp.

### Changed

- **The shell spec proves what an app actually offers.** The palette opens by Ctrl/⌘+K in every app (the smoke case); the visible `ds-shell-search` control is clicked to the same outcome only where the app draws one, and the stamped-route cases no longer require it. A shortcut or control wired to nothing still fails.

## [2026.10.57] - 2026-10-19

Need: caspo's Home asks through navigation state and the answer never appeared (measured on caspo.au and in caspo's E2E, 19/10/2026), radar-hooves/caspo#177; consumer: caspo. Every app with a chat room takes it on re-stamp.

### Fixed

- **A question handed over in navigation state stays on screen.** 2026.10.56 asked it, then threw the conversation away: clearing the entry's state re-ran the address effect, which with no `?c=` yet started a new conversation over the turn in flight. The ask has its own effect now; the turn appears, streams, and the address gains `?c=` as for any asked question. The unit test holds the turn after the state is cleared (it fails on 2026.10.56), and the chat E2E hands a question over through the app's own router, then reloads and goes Back and Forward without a second send.

## [2026.10.56] - 2026-10-19

Need: caspo's Home is one centred composer, and "pressing Enter starts the conversation" as on Claude and ChatGPT (the operator, 19/10/2026), radar-hooves/caspo#177; consumer: caspo. Every app with a chat room takes it on re-stamp.

### Added

- **A page can hand the room a question to ask now.** `goto('/chat/<persona>', { state: { ask: '...' } })` opens a new conversation and sends it on arrival: the composer docks and the answer streams. It is navigation state (`App.PageState.ask`), so a pasted or crafted link cannot make a signed-in person spend an answer; `?ask=` is deliberately not read. The entry is cleared as the question is sent, so Back and reload send nothing. `?q=` still waits in the box unsent, for the palette's and a document's "Ask about it".

## [2026.10.55] - 2026-10-19

Need: four more of caspo's (radar-hooves/caspo#177), measured by caspo's build today; consumer: caspo. Every app on the template takes them on re-stamp.

### Fixed

- **A deploy reaches a signed-in browser at its next load.** The SPA shell went out with no Cache-Control of the app's own and was cached heuristically (caspo, 19/10/2026: a colleague kept the last build's entry after a go-live). Every response that is the shell, the client-route fallback and a 304 included, now says `no-cache, max-age=0, must-revalidate`; only `_app/immutable/` is cached for good.
- **A collapsed rail's peek moves no nav row**, so a click lands on the row aimed at. `@poodle64/ui` 2026.10.22.

### Changed

- **The chat's scope statement is one quiet line**, folded, with no card. `@poodle64/librarian` 2026.10.3.
- **The accent as text has one token**, `--ds-color-primary-ink`, read by `text-primary`, prose links, the primary chip and the chat's links; an app whose accent fails as text sets it once, per mode, in `app.css`.
- **`CommandPalette` takes a `lead`**: an app's own row ("Ask: <query>") above the nav group, first whatever the text matches.

## [2026.10.54] - 2026-10-19

Need: caspo's Outrider chat "so clean and elegant, like what you get when you chat with ChatGPT or Claude" (the operator, 19/10/2026), its round 6 board (radar-hooves/caspo#177); consumer: caspo. Every app with a chat room takes it on re-stamp.

### Changed

- **The room page gives the conversation the whole panel.** Past questions come over the page in a sheet, from a bar above the transcript holding Past questions and, once a conversation is open, New question; the permanent column beside the rail and its viewport breakpoints are gone.
- **Before the first question, the opening and the composer sit together in the middle of the panel**, the examples, the folded scope statement and the app's `Home` under them; the first question docks the composer at the foot with the transcript scrolling above it.
- **The composer's scope is one control**, the choice's title opening a searchable list of every collection the person may read, in place of a chip per collection.
- **An answer reads as prose, not a card**, and its sources list under one hairline. `@poodle64/librarian` 2026.10.2.

## [2026.10.53] - 2026-10-19

Need: caspo's inner pages, rail slim by default and readable on hover (radar-hooves/caspo#177); consumer: caspo.

### Added

- **A collapsed `AppShell` rail peeks labels over the page** on hover or keyboard focus, without reflowing it, and **`CommandPalette` binds the typed `query`**. `@poodle64/ui` 2026.10.21.

## [2026.10.52] - 2026-10-19

Need: a persona turn served when the gateway routes it to a Claude Max seat (radar-hooves/caspo#183), and a chat page that never says "Milton" (radar-hooves/caspo#191, master-project#380); consumer: caspo.

### Added

- **`GraphCanvas` joins the dots**: `path` lights a route of nodes and edges, `GraphEdge.style: 'dashed'` draws a weaker link, and a Nodes disclosure lists every visible node for keyboard and screen reader. `@poodle64/ui` 2026.10.19.
- **`usePageTitle`**: a page titled by fetched data sets the tab title for the root layout, `load`'s title the fallback.

### Changed

- **The scope chip shows a collection's title, with its description as the hover**, never the retrieval summary. `agent_common.Collection` gains `title` and `description` from the library's caller listing; `CollectionRead` and the chat `Collection` follow; `@poodle64/librarian` 2026.10.1 (`CollectionChoice` is `{ name, title?, description? }`, `summary` gone).
- **Past 2560px the root size grows with the screen**, so type and the shell's measures scale on a 4K display.

### Fixed

- **`agent_common.cli.argv` always passes `--append-system-prompt`**, one true line (`You are <persona>, the <service> service's agent.`) before any text the caller adds. Without it the CLI's system prompt opens "You are a Claude agent, built on Anthropic's Claude Agent SDK."; Anthropic's subscription-OAuth path serves Sonnet and Opus 5 only when it opens "You are Claude Code ...", which the flag brings, so every chat turn through a Max seat got `429 rate_limit_error` and hung at "reading". Measured by the consumer against a local sink: the CLI's system block with and without the flag, Sonnet 5 refused and then 200 through the same gateway; Haiku was never gated. A caller passing `append_system_prompt` gets the line joined ahead of its own. Take `agent-common>=2026.10.52`.

## [2026.10.51] - 2026-10-18

Need: the operator's rulings of 17 and 18/10/2026 on radar-hooves/master-project#380 (consumer: master for caspo, godswood, eight and pebblestone): chat leaves the library, there is no room vocabulary, a person chats with collections, and it is fast. Design: `docs/design/agent-console.md`.

Need: colleagues meet the app's own name, and a change to the element origins reaches browsers at once (master-project#380; consumer: caspo).

Need: caspo's pages read as a fleet app's, sidebar to section heading (radar-hooves/master-project#380; consumer: caspo, from its fleet-shell survey at caspo `03ab580a`). Takes `@poodle64/ui` at the release that carries its Unreleased page kit (`Breadcrumbs`, `PageContainer`, `PageSection`, `ContentSkeleton`, `Sheet`, `DocumentReader`); the template's floor moves to it with that release.

### Changed

- **A person chats with the app's persona over the collections they may read.** `config/chat.yaml` offers a persona (a directory under `config/personas/`) by its display name; `chat-<persona>` lets a person in. With `collections: true`, each question retrieves passages from the library's `/api/caller` as the person, through the token exchange, and the persona answers from them in one model call, streaming. The library decides which collections a person reads; a question may narrow to one of them. The page shows the passages as citations the moment they arrive.
- **The persona's CLI starts while the passages are retrieved** and takes its question on stdin (`agent_common.cli.ask` with an awaitable question), and a chat turn runs at `<APP>_AGENT_CHAT_EFFORT`, default `low`.
- **Routes:** `GET /api/agent/personas` (listPersonas), and `/api/agent/{persona}/collections` (listCollections), `/ask` (askPersona), `/conversations` (listConversations), `/documents/{id}` (getDocument) and `/answers/{conversation}/{n}` (readSharedAnswer). Pages: `/chat`, `/chat/{persona}`, `/chat/{persona}/answers/{conversation}/{n}`. The `/conversations/{id}` routes keep their paths; an answer mark is kept on the app's own turn record, for any persona.
- **`agent_conversations.room` is `persona`**: migration `d943d70b8845`, the first on the factory branch (`docs/development/migrations.md`).
- **`@poodle64/librarian` 2026.10.0**: `ChatTransport` (was `RoomTransport`), `ChatCopy` (was `LibrarianCopy`), `ask({collection})`, a collection picker in `Composer`. Its npm name stays until a trusted publisher exists for a new one.
- **`agent-common`**: `collections.Collections` (list, search, document as one person) on the `library` client 2026.10.18124341 (`query_as_caller`); the transport's failure frame is `agent_error`.
- **The stamped frame declares the app's `nav` and passes it to the rail and the palette**, so a fresh stamp has a phone drawer and palette results on day one. The declaration sits in `app-frame.svelte`, the app's own file, with the grouping convention beside it. A separate stamped `lib/config/navigation.ts` would be owed byte-identical until the sanctioned per-app list names it, so a nav that outgrows the frame moves to the app's own `$lib/config/navigation.ts` and is imported.
- **`measure` comes from route data**: the frame renders `measure={page.data.measure ?? 'wide'}` beside `padded`, and `app.d.ts` types `PageData` (`title`, `measure`, `padded`). Settings and members declare `page`. Each app's table of path regexes in its frame retires.
- **`DESIGN.md` says what the shell is.** It names one composition with no `variant` or `content` prop, gives the page parts table and the type scale by role, and states body type as Avenir Next, else Hanken Grotesk.
- **The drift gate counts `sheet` a primitive**, so a surface brief need not name it, and an app's vendored `components/ui/sheet/` now fails `vendored-copy`.
- **The feedback dialog names the app's own team.** `ReportWidget` takes `team` (default `support`) and says "the <team> team will take a look"; "household" is gone. New copier question `team_name`, defaulting to `project_title`; the stamped `(protected)/+layout.svelte` passes it. An app sets it in `.copier-answers.yml` (caspo: `CASPO`), then `copier update`. The layout is now `+layout.svelte.jinja`.
- **`/elements/placed.js` is revalidated on every load.** `Cache-Control: no-cache, max-age=0, must-revalidate` plus an `ETag` of the body, with `304` on a match. The factory already sent a bare `no-cache`, and the app's origin serves it so; the measured `max-age=14400` is not from the factory or the shared nginx (neither sets it) but, most likely, Cloudflare's default 4h Browser Cache TTL on a `.js` path. An app on Cloudflare that still sees it needs a Cache Rule on `/elements/placed.js` set to respect origin headers (zone setting, not code).

Measured on atlas against the live library, caspo's six questions over `defence-personnel` and `acp-ghost-bat`: whole answers in a median of 9.2-10.2 s (all 48 under 20 s), the first word at a median of 5.5-7.1 s with the host at load 72-93 on 20 cores, of which the CLI's own start-up was 4.3-4.9 s. Before, through the library's Milton: first words at 27-114 s, whole answers at 34-160 s. The exchange was not driven live (no test user in production); `agent-console.md` §Measured says what stood in for it.

### Fixed

- **A name the identity provider repeats is held once.** Authentik holds one entitlement object per name per application binding, so the forwarded header repeats a name for every binding that grants it (caspo's operator: 15 names, five repeats). `_parse_entitlements` keeps the first of each, in order, so `/api/users/me` and every module gate see each name once.
- **`/settings` lands on the first settings page even when its redirect is dropped.** A navigation or invalidation that takes SvelteKit's token while the redirect loads aborts it, and the page stayed on `/settings` (caspo's E2E, two runs in three). While the index is still shown at its own path and nothing else is navigating, it asks again, up to three times; a link the reader followed meanwhile wins, and a cancelled redirect stays cancelled.

### Removed

- Rooms: `config/rooms.yaml`, `room-<id>`, `api/agent/rooms.py`, the `/api/agent/rooms*` routes and the `/rooms` pages.
- `agent_common.library_agent.LibraryAgent` (the library's Milton through `/ask`), the quick and thorough `depth` and its double charge, the `queued` and `suggestions` frames, `@poodle64/librarian/history`, and the `library_error` frame name.

### Every app

1. `copier update` to this release; in the app's own `backend/pyproject.toml` raise `library>=2026.10.18124341` and `agent-common` to this release, and in `frontend/package.json` take `@poodle64/librarian` 2026.10.0; `uv lock`, `pnpm install`, regenerate `src/lib/api/schema.d.ts` and `.template-parity.json`.
2. In its own code: `$lib/agent/rooms` is `$lib/agent/chat`, `RoomExtensions` is `ChatExtensions` (in `src/lib/agent/app.ts`: `oncite(persona, …)`, `copy(persona)`, `Home({persona})`, `briefing(persona)`), `RoomTransport` is `ChatTransport`, `LibrarianCopy` is `ChatCopy`; `depth` is gone; `app_hooks.agent_turn_settled(persona, conversation, turn)`; `entitlements.CHAT_PREFIX` replaces `ROOM_PREFIX`; a frame of type `library_error` is `agent_error`.
3. `alembic upgrade heads` takes the migration. Code of its own reading `get_current_head()` or `get_current_revision()` moves to `get_heads()` / `get_current_heads()` first.
4. To offer chat: `config/chat.yaml` and the persona's directory. A persona with `collections: true` also needs the exchange (`docs/design/exchange.md` §Adopting it), `<APP>_AGENT_LIBRARY_URL`, and the app enrolled as a caller at the library. A person reads the collection groups their entitlements on the library's application name, and a new grant reaches them after they sign in again.
5. The feedback dialog's team: `copier update` asks `team_name` (default the project title); set it in `.copier-answers.yml` first if it should differ (caspo: `CASPO`).
6. Take `@poodle64/ui` 2026.10.18 (the page kit) alongside `@poodle64/librarian` 2026.10.0, and `agent-common>=2026.10.51` (the template's floor).

**caspo** deletes its old conversation rows in a migration of its own (their answers are Milton's, at the library, which Outrider can neither read nor continue), writes Outrider's `config/chat.yaml` row and persona directory, and at Authentik adds `chat-outrider` to its application, binds it to every user and group bound to a `room-*` entitlement, deletes the `room-*` entitlements, and grants each colleague the library collection groups they should read. **godswood, eight and casefile** have no rooms, so no rows and no grants to move. **pebblestone** writes `config/chat.yaml` when it takes the slice.

### The page kit, for an app taking it

- **Nav:** pass `{nav}` to `AppShell` and `CommandPalette` in `app-frame.svelte` (eight, godswood and caspo already do).
- **Measure:** delete the frame's regex table, render `measure={page.data.measure ?? 'wide'}`, and return `{ measure }` from each route group's `+layout.ts` (or a route's `+page.ts`) that differed. Take `app.d.ts` with the release.
- **Breadcrumbs:** replace a hand-written trail with `breadcrumbs={[…]}` on PageHeader. godswood's `PageHeader` wrapper and `PageBreadcrumbs` go.
- **PageContainer:** godswood's local `lib/components/PageContainer.svelte` becomes a `vendored-copy` finding on the bump, so import `@poodle64/ui/page-container`.
- **Sections:** each hand-styled section heading becomes `PageSection`.
- **Reader:** a hand-built markdown page becomes `DocumentReader` with the app's sanitised HTML. caspo's `MarkdownDocumentPage` (four routes) and its library document's body box go; the back row becomes the trail.
- **Sheet:** caspo's vendored `components/ui/sheet/` becomes a `vendored-copy` finding, so import `@poodle64/ui/sheet`. Its vendored `sidebar/` serves a second navigation column the shell has no slot for. The strategy chapter's contents become DocumentReader's, and the working-papers and ID26 trees become the papers index page and the rail's `children`.
- **Loading:** a hand-sized Skeleton region becomes `ContentSkeleton`.
- **Entitlements and the settings redirect:** both files are factory-owned (`api/users/dependencies.py`, `routes/(protected)/settings/+page.svelte`); take them with the release. caspo's local guard and test on its `foreman/wt-84b163ad` branch come out once it has.

## [2026.10.50] - 2026-10-18

Need: a lesson born of a person's correction carries evidence the judge can read (radar-hooves/godswood#876, master-project#233; consumer: godswood).

### Added

- **`report_outcome(evidence=)` and `lessons.describe_change`.** `evidence` (at most 2000 characters) is stored with each kept correction and delivered to `lesson report` as `corrections[i]["evidence"]`; core-memory 2026.10.6+ lapses a proposed lesson whose evidence its judge cannot read. `describe_change(read, filed, same)` builds that text from the changed leaf fields, as read and as filed, each value clipped, bounded to 1500 characters; None when nothing differs. No migration: corrections are JSON. An app wires its own `same` and passes the text.

## [2026.10.49] - 2026-10-18

Need: an app that takes a release carrying a migration gets a chain that applies, whatever its own migrations are (radar-hooves/master-project#380; consumer: caspo). caspo, godswood, eight and the library each repointed `agent_lesson_reports_revision` by hand on taking 2026.10.48.

### Changed

- **Factory migrations are a branch, not a link in the app's chain.** From the next factory migration, the first sets `down_revision = None`, `branch_labels = ("factory",)` and `depends_on = "e1f7a3b4c5d6"` (the last revision chained by hand); later ones chain onto the factory branch only. No factory migration names an app revision, so `copier update` needs no repointing. `docs/development/migrations.md`; `tests/migrations/test_migration_branch.py` holds the rule. Proved on a scratch app at 2026.10.48 with its own migration, updated to a release carrying a factory-branch migration: no conflict, `alembic upgrade heads` applied both on the existing and a fresh database.
- **Everything that migrates runs `alembic upgrade heads`** (`entrypoint.sh`, `conftest.py`, the rooms e2e server, README), and `conftest.py` checks the database against `get_heads()`. A second head is normal once a factory-branch migration arrives; `upgrade head` refuses it.

### Apps already on 2026.10.48

Nothing to repoint: no factory-branch migration exists yet, so the chain is unchanged. Take the release for the `heads` change. An app with its own `upgrade head` (godswood's `run-from-source/run.sh`) or `get_current_head()` (godswood's admin config router, custom e2e servers) moves them to `heads` / `get_heads()` before the first factory-branch migration. New app migrations use `alembic revision --head <its head>`.

## [2026.10.48] - 2026-10-18

Need: a placed element always loads, and the elements build survives Vite 8 (radar-hooves/master-project#380; consumer: core-memory).

### Fixed

- **`/elements.js` and `/elements.d.ts` always send `Vary: Origin`.** The CORS middleware varied only a request that named an `Origin` (live on the library: none without one), so a browser that fetched the script for the app's own page cached a copy with no CORS header and replayed it to another app's page, whose module import then failed and the element never loaded. Measured on the library's live `/elements.js` 18/10/2026. An app takes this release to stop it; `<library-catalogue>` on eight and `<casefile-matters>` on godswood were exposed.
- **The elements build's stylesheet stub is CSS, not JS.** Vite 8 minifies a `.css` module as CSS and failed the build on the stub's JS body; it is now an empty comment, which Vite 7 and 8 both export as an empty string. Built and checked on a scratch stamp under Vite 7.3 and 8.3; the old stub fails the build on 8.

## [2026.10.47] - 2026-10-18

Need: a stamp passes its own commit gates without an exception (radar-hooves/master-project#380; consumer: casefile).

### Fixed

- **A fresh stamp passes its own stylelint.** `frontend/src/lib/elements/elements.css` lacked the blank line `comment-empty-line-before` requires between two comments, so every app's parity gate failed on commit after taking 2026.10.46 and casefile carried a temporary `.canonical-exceptions` entry. An app that took .46 takes this release and deletes any such entry.

## [2026.10.46] - 2026-10-18

Need: the library's provisioning on atlas, titan and mimir found the broker refuses `<app>-exchange` as a catalogue name (radar-hooves/master-project#380).

### Fixed

- **The exchange client secret is vended under the catalogue name `<app>-api-exchange`,** field `value`; the broker's `<vendor>-<surface>` rule refuses `<app>-exchange`. The vault item stays `<app>-exchange`. An app that took 2026.10.44 or .45 mints the catalogue entry and takes this release; `docs/design/exchange.md` §Adopting it says how, and that the provisioning identity (`front-door` on atlas, `atlas-claude` on titan and mimir) is the one granted the item, and that the sign-in slug differs per estate.

## [2026.10.45] - 2026-10-18

Need: the first three services' gaps in the element capability (radar-hooves/master-project#380; consumers: library, casefile, core-memory).

### Added

- **`<Overlays>` (from `$lib/elements`) is the root of an element's markup.** The kit's dialogue, popover, select and tooltip now open inside the shadow root, with the kit's stylesheet and the page's tokens, in place of `<body>`, where they had neither.

### Fixed

- **The kit's control sizes and shadcn aliases reach the shadow root.** They were declared at `:root`, which a shadow root does not match, so a button on a page that did not declare them was 22px tall. The runtime registers each plain value on the page as an inherited property with the kit's default, so a page's own density still wins, and declares the ones that read another token on the host, unless the page declares them itself.
- **The display font loads.** The template's floor on `@poodle64/design-tokens` is `^2026.10.1`. A lockfile on 2026.9.0 (the library, casefile) names only `'Fraunces'`, which matches no `@font-face`; 2026.9.1 on names `'Fraunces Variable'` too.
- **The elements build no longer warns `Unexpected token Ident("…")` on `max-width: var(…)`.** The cause was a comment in `@poodle64/ui`'s AppShell that Tailwind scanned; the template takes `@poodle64/ui` `^2026.10.16`, which words it differently.
- **`elements.js` is smaller.** Tailwind compiled utilities for every component in `@poodle64/ui/dist`. It now scans only the component directories the elements import. The library's bundle goes from 582,704 to 547,477 bytes (gzip 160.5 to 155.3 kB), and a bare card, button and badge from 356 to 291 kB with a popover. What remains is what the elements use: bits-ui's menu, tooltip and popper layers about 150 kB in the library, and its own markdown and sanitiser about 72 kB.

### Upgrading

`copier update`, then `pnpm up @poodle64/ui @poodle64/design-tokens`. A service deletes its own `BitsConfig` and layer `<div>` and wraps its markup in `<Overlays>`, and any `:root` copy of the control sizes it made for an element. `tests/elements/proof.sh` now places a pop-over, reads the display face and measures a bare page.

## [2026.10.44] - 2026-10-17

Need: the operator's ruling of 17/10/2026 on radar-hooves/master-project#380, through master-project's design session.

### Added

- **An app carries the signed-in person to a household service, and a persona to its own `/mcp`, through an Authentik token exchange.** `exchange.py`'s `Asking.token(audience)` (dependency `CurrentAsking`) trades the person's `X-authentik-jwt` for a ten-minute token naming them and this app, for the service or for the app itself. A persona's turn carries one as `ASKER_TOKEN`, which its `.mcp.json` presents as `Bearer ${ASKER_TOKEN}`.
- **A service verifies who is asking itself.** `CurrentAsker` on a route, and the `/mcp` gate for a bearer from the app's own issuer, check RS256 against the app's own JWKS, `iss`, `aud`, `exp` and `client_id`. They hand the handler the `Asker`: the person, the app that asked, and their groups and entitlements on this app. Those are the entitlements its pages gate on. `/mcp`'s tools read the person through `mcp.auth.current_asker()`, with no `actors.yaml` row. A person admitted to the app's rooms alone reaches none of its tools.
- **`authentik/exchange.py` provisions an app's exchange provider and the estate's one `asker` mapping,** run by Authentik's own `ak shell` with the client secret vended into its environment. Every estate runs the same program, and a second run changes nothing.

### Changed

- **A library room asks Milton as the person.** Each library call carries a token minted for the library (`<APP>_AGENT_LIBRARY_AUDIENCE`, default `library`). The app's library caller credential is gone: `<APP>_AGENT_LIBRARY_TOKEN`, `<APP>_AGENT_LIBRARY_TOKEN_CREDENTIAL` and the `<app>-library` vend.

### Upgrading

`docs/design/exchange.md` §Adopting it. In short: mint `<app>-exchange` in the broker, run the program, set `<APP>_EXCHANGE_ISSUER`, and forward `X-authentik-jwt` on `/api/agent/` in the vhost. Then `copier update` and add `"pyjwt>=2.13.0"` to `backend/pyproject.toml`. Until the issuer is set, personas run as before and a library room answers 503. An app with a library room takes this release only once the library verifies these tokens at `/api/caller`.

## [2026.10.43] - 2026-10-17

Need: the library for eight (#43); the operator's ruling of 17/10/2026 on master-project#380, through master-project.

### Added

- **An app serves its views to other apps' pages as custom elements, drawn from the kit.** A component in `frontend/src/elements/` that names its tag and `extend: element` (from `$lib/elements`) builds into `/elements.js` with `pnpm build`. Each element adopts the kit's compiled stylesheet into its shadow root and takes the `--ds-*` tokens of whichever page placed it, so `@poodle64/ui` components render in that page's palette, faces and mode. It reads its own app's API as the viewer through `api`, an openapi-fetch client over the app's schema. A signed-out read makes one top-level sign-in hop through `/elements/session`, which returns only to an origin in `CORS_ORIGINS`; a second within a minute is final. `docs/design/elements.md` has the shape and the adoption steps.
- **An app places another app's elements with one declaration.** `ELEMENT_ORIGINS` loads each origin's elements on every page, through `/elements/placed.js` in `app.html`. The app's own elements load the same way, so a service's home page places them unscoped. `pnpm generate:elements` types their attributes from each origin's `/elements.d.ts`. Every app gets `settings.element_origins_list` for its own CSP.
- **`tests/elements/proof.sh` in the factory self-test** stamps a service and a placing app in another palette, and drives both pages in Chromium, light and dark.

### Upgrading

`copier update`. Nothing loads until an app has an element or sets `ELEMENT_ORIGINS`. `frontend/package.json` is the app's own, so take two scripts by hand: `"build": "vite build && vite build --config vite.elements.config.ts"` and `"generate:elements": "node scripts/generate-elements.mjs"`. A service also needs its front door to pass `/elements.js` and `/elements.d.ts` without forward-auth.

## [2026.10.42] - 2026-10-17

Need: pebblestone (DiegoSeagull/pebblestone, RevoGrid Pro from `https://npm.rv-grid.com`), #39.

### Added

- **The frontend image build accepts an optional `npmrc` BuildKit secret, so an app can install from a private token-authenticated npm scope without editing a factory-owned file.** The frontend `pnpm install` mounts it at `/root/.npmrc` (`required=false`); pnpm merges that user-level file with `frontend/.npmrc`. The credential exists only for that RUN, never in a layer, build arg or committed file, and an app that passes no secret builds exactly as before. The factory ships no consumer's scope or registry.

### Upgrading

Nothing to do unless the app has a private scope. To use one, the app's own build workflow writes a user-level `.npmrc` (the scope's registry line and its auth token line) from its repo secret to a temp file, passes `--secret id=npmrc,src=<that file>` to `docker buildx build`, then deletes the file.

## [2026.10.41] - 2026-10-16

Need: godswood (dispatched by godswood-0f), 16/10/2026.

### Changed

- **A job's lesson report is one per `(job_id, revision)`, so a reopened job's later accept or correction teaches.** `lessons.report_outcome(..., revision=0)`: an app that sends a settled job back for correction (godswood's `reopen`) passes its own count on the next confirm, and that report is filed and delivered beside the first instead of being dropped. First write still wins within one revision, so a retried confirm counts once. core-memory's `run_ref` stays the job id for revision 0 and is `<job id>#<revision>` after, so existing deliveries are untouched. `claim_lesson_report` and `settle_lesson_report` take `revision` (default 0). Migration `e1f7a3b4c5d6` adds `agent_job_lesson_reports.revision` and makes the primary key `(job_id, revision)`; an app repoints its `down_revision`. Every app takes the migration and repoints its `down_revision`; `db.get(AgentJobLessonReport, job_id)` now raises, so read it as `db.get(AgentJobLessonReport, (job_id, revision))`. An app that never reopens files only revision 0 and its deliveries are unchanged.

## [2026.10.40] - 2026-10-16

Need: eight (radar-hooves/eight), 16/10/2026.

### Fixed

- **A stamped app's comments no longer point at documents the app does not hold.** Its code cited `docs/design/{agent-console,agent-jobs,agent-lessons,alerts,settings}.md` and `docs/research/2026-10-11-estate-ci-design.md`, which live in this repo and in master-project, never in the stamp. Each citation now names its repo (`app-factory docs/design/...`, `master-project docs/research/...`). The kits' own comments follow. Comments only: no behaviour changes, and the documents are not copied into apps, where they would drift.

### Upgrading

`copier update`. Touches comments and docstrings in owned files only.

## [2026.10.39] - 2026-10-15

Need: bragi (radar-hooves/bragi-archive#243), 15/10/2026.

### Fixed

- **`sweep.py` waits on `localhost`, as the browser does.** It probed `127.0.0.1`, so a dev server bound only to `[::1]` (Vite on NixOS) never answered and `--serve "pnpm exec vite dev --port {port} --strictPort"` timed out. The probe now resolves both families; the documented command works unchanged.

### Upgrading

`copier update`. An app that added `--host 127.0.0.1` to its serve command may drop it.

## [2026.10.38] - 2026-10-15

The desktop layout harness sweeps every view for overlap, overflow and clipping. Need: bragi (radar-hooves/bragi-archive#243), 15/10/2026, whose own sweep found 282 real layout faults by hand-built detection; `@poodle64/ui` 2026.10.15 ships with it.

### Added

- **`skeletons/desktop/scripts/webkit-layout/sweep.py` + `detect.js`.** One run drives every view of a Tauri app at every window size and UI zoom, and reports `overlap` (two in-flow siblings' text, buttons or pictures intersect), `overflow` (a leaf leaves its container or the window with nothing scrolling it) and `clipping` (an `overflow: hidden` ancestor cuts a leaf without an ellipsis or line clamp). A view with findings is screenshotted with the offenders outlined; a view whose action raises is `unreachable`. Zoom-aware: `detect.js` divides the window by the root's CSS zoom. The app supplies a Python file (`--app`): `views(variant)`, and optionally `VARIANTS`, `SIZES`, `IGNORE` (CSS selectors of deliberate overlays), `INVOKE`, `init_script`, `ready`, `set_zoom`. Taken from bragi's sweep; nothing of bragi's stays. Documented in `docs/design/desktop-pitfalls.md`.

### Upgrading

`copier update`. Nothing runs until an app writes its `--app` file.

## [2026.10.37] - 2026-10-15

Bragi's hard-won desktop lessons land in the factory. Need: bragi (radar-hooves/bragi-archive#243), 15/10/2026, before its history is dropped.

### Changed

- **`desktop-shell` 0.2.0: the traffic lights are AppKit's to place.** `traffic_lights::setup(&window)` gives the window an empty unified `NSToolbar` (a 52-point title bar, buttons centred by AppKit on every frame, native fullscreen handled) instead of repositioning the buttons on `Resized` and `Focused`, which made them jump to the top during a live resize and snap back on mouse-up. The `x` and `header_height` arguments and `position` go; the app's header is 52 points. Checked with clippy for `aarch64-apple-darwin` from atlas; not run on a Mac.
- **`lint:css:fix` and the web template's stylelint hook fix `*.css` only.** `--fix` over a `.svelte` file appended a bare property after the terminated declaration of an inline `style="...{x}"`; `.svelte` files are checked, never fixed.
- **`desktop-ci.yaml` runs for an app that does not package pnpm dependencies in its flake** (no `scripts/update-pnpm-deps-hash.sh`), so a public app without one can call it on push and pull request. Its fork test fails closed: a pull request whose head repo is not this repository, or is gone, runs on GitHub-hosted runners.

### Added

- **A Renovate group `tauri`** (`@tauri-apps/api`, `@tauri-apps/cli`, `tauri`, `tauri-build`) in the desktop skeleton, since `tauri build` refuses mismatched minors.
- **`actionlint` in the desktop skeleton's and web template's pre-commit**, for the empty `env:` key GitHub rejects without a log, with `.github/actionlint.yaml` declaring the `atlas` and `huginn` runner labels.
- **`minimumSystemVersion: "11.0"`** in the desktop skeleton's macOS bundle config, which the toolbar title bar's selectors need.
- **`docs/design/desktop-pitfalls.md`** and **`skeletons/desktop/scripts/webkit-layout/`**, a headless WebKit layout harness with a mocked Tauri runtime.

### Upgrading

`copier update`. An app calling `desktop_shell::traffic_lights::setup(&window, x, height)` or `position` calls `setup(&window)`, keeps `"titleBarStyle": "Overlay"`, makes its header 52 points, refreshes the `"desktop-shell-0.2.0"` `outputHashes` entry, and drops any copy of `traffic_lights.rs`.

## [2026.10.36] - 2026-10-15

The feedback slice reads a host-supplied GitHub token before it vends. Need: caspo (radar-hooves/app-factory#40), 15/10/2026: a deployed app's own broker identity is not always granted `github-feedback`, so a live vend fails there; the host's secrets unit pre-vends the token into the container instead.

### Added

- `FeedbackSettings.github_token` (env `<APP>_GITHUB_TOKEN`, e.g. `CASPO_GITHUB_TOKEN`): when set, `file_issue` uses it and never calls `vend()`; when empty it vends `github_token_credential` as before.

### Upgrading

`copier update`. Nothing changes for an app that leaves `<APP>_GITHUB_TOKEN` unset. An app carrying its own env read in `api/feedback/service.py` drops it. The feedback report's commit-before-filing fix needs no change here: `SessionDep`'s `scope="function"` (2026.9.x) already commits before the response, covered by `test_db_session_commit_ordering`.

## [2026.10.35] - 2026-10-14

A job's own stdio MCP server starts under confinement again. Need: godswood (radar-hooves/godswood#877), 14/10/2026: since this confinement went live there (2026.10.22), every Fat Controller session reported its godswood server `failed` (995 session starts from 11/10 20:15 AEST), because the server could not read the identity key it vends with.

### Fixed

- **A job's stdio MCP servers run as the app, outside the session's Landlock confinement, reached through a relay (`agent_common.bridge`).** One Landlock domain covers the CLI and everything it starts, so admitting the server's key file and the broker's and database's ports would admit them to the session's own `Read` too, and godswood's key vends every credential the app holds. Instead `cli.spawn(..., mcp=<the job's config>)` listens on a loopback port, writes the session's `.mcp.json` with a stdlib relay in each stdio server's place, and starts the server itself for each relay presenting that server's token, as the app starts its own processes: in the app's working directory, under the app's environment and the run's own variables, with the server's own `env` over them and `${VAR}` expanded, as Claude Code 2.1.296 expands it. Never in the session's folder, home or scratch, which the session writes. The port is admitted to that session alone, the token sits in the relay's environment, which another session cannot read, and a token starts one server at a time. The session gains the server's tools and never its key, its `env` or its ports. Measured with the real `claude` 2.1.296 under the sandbox: the same stdio server reports `failed` started inside and `connected` through the bridge.
- `jobs._run` hands the job's `mcp_config` from its row to `spawn` on every run, a resume included, and no longer writes `.mcp.json` itself. `spawn` writes it into the job's folder by staging and renaming, so a link the session left at that name is replaced rather than written through as the app (the old write followed it), and never reads it back. A persona's own `.mcp.json` (a chat or a room) is unchanged.

### Upgrading

Take both halves together: `copier update` for the job slice, and `agent-common>=2026.10.35` in `backend/pyproject.toml` with `uv lock --upgrade-package agent-common`, since the stamped `jobs.py` now calls `spawn(mcp=)`, which no earlier kit has. Nothing in an app's own code changes: a job's stdio server is declared as before, with non-secret coordinates and a `_FILE` path in its `env`.

## [2026.10.34] - 2026-10-13

### Fixed

- **`lessons.py` renders already in ruff-format's shape.** 2026.10.33 left the closing brace of the report `arguments` dict over-indented, so every stamped app's own `ruff format` rewrote the factory-owned file and showed drift at pre-commit. The `d9e6f2a3b4c5` migration's `add_column` is wrapped the same way.

## [2026.10.33] - 2026-10-13

### Added

- **`lessons.report_outcome(..., contradicts=[ids])` names which cited lessons a correction showed wrong, and the sweep delivers them as `lesson report`'s `contradicts`.** core-memory 8e6921f blames only those ids: a corrected report without them moves no posterior (before, it contradicted every cited lesson and auto-quarantined 38 good ones in godswood). Refused at the call what core-memory refuses at delivery: `contradicts` on an accepted report, or an id the job did not cite. Omitted from the delivery when empty; kept under `propose=False`. Migration `d9e6f2a3b4c5` adds `agent_job_lesson_reports.contradicts`; an app repoints its `down_revision`. Need: godswood (radar-hooves/godswood#876).

## [2026.10.32] - 2026-10-13

### Added

- **A job bounds its lesson load: `Lessons(focus=, limit=, max_chars=)`.** Passed to core-memory's `lesson load` (its commit 93a3ddb) only when set, so unset loads every lesson as before. `agent_jobs.lessons` also records core-memory's `total` and `omitted` beside the loaded ids (JSON, no migration; left out when the server reports neither). `lessons.load` now returns `Loaded(brief, ids, total, omitted)` instead of a tuple. A core-memory that refuses the bound arguments is retried once unbounded with a warning. Measured need: godswood's readings load 75 lessons, ~41,000 characters, per prompt. Need: godswood (radar-hooves/godswood#876).

## [2026.10.31] - 2026-10-13

### Fixed

- **`lessons.load`'s fail-open warning names the exception type as its own token** (`failed (KeyError); ... without them: 'brief'`), and its test asserts the type, the key and the marker separately. 2026.10.30 logged `%r` and asserted `KeyError('brief')`, which fails in a stamped app whose logging setup stringifies the exception before the record is built. Need: godswood (radar-hooves/godswood#876).

## [2026.10.30] - 2026-10-13

A job's lessons actually load against the real core-memory. Need: godswood (radar-hooves/godswood#876), 13/10/2026.

### Fixed

- **`lessons.load` unwraps the `result` key the live server wraps every `lesson` response under.** Measured in godswood's production container 13/10/2026: `structured_content == {"result": {situation, lessons, brief}}`, so `answer["brief"]` raised `KeyError`, load failed open, and 10 of 10 readings started with no lessons while the loop looked healthy. `_call` now unwraps a sole `result` key for every action; a flat payload still passes. The test fake returns the wrapped shape, and the fail-open warning logs the exception's `repr` (`KeyError('brief')`, not a bare `'brief'`). Not bounded here: core-memory's `lesson load` takes no limit (godswood's 75 lessons are a ~41k-char brief, ~10k tokens a turn), so a cap is core-memory's to offer, not a client-side rebuild of its brief.

## [2026.10.29] - 2026-10-13

A stamped app's dev server gets the operator's dev identity wherever the fleet declares one, with no per-app step. Need: eight (session eight-round6) and master-project-71, 13/10/2026.

### Changed

- **`frontend/dev-identity.ts` no longer vends the dev uid from the broker; `vite.config.ts` reads `<APP>_DEV_UID`, else the host's `HOUSEHOLD_DEV_UID`.** The vend ran `portcullis vend-to-file --identity <slug> dev-identity` with no `--key`, so it looked for `~/.config/portcullis/<slug>.key` while atlas enrols `<slug>-dev.key`; with that key the broker answered 403 out of scope, because yggdrasil holds no `dev-identity` catalogue entry or grant. It never worked for any stamped app. A uid is an identifier, not a secret, so one per-host declaration in the fleet config replaces a catalogue entry plus a grant per app. `vendDevUid`, its `portcullis` shell-out and the `portcullis_url` dependency of the frontend are gone; the refusal names both variables. The fleet config must set `HOUSEHOLD_DEV_UID` on each host that runs dev servers (yggdrasil, not done here). An app takes this at its next converge.

## [2026.10.28] - 2026-10-13

Take this, not 2026.10.27: that tag's test file was one `ruff format` away from clean, so a scratch render failed the factory self-test's format check. No other difference.

## [2026.10.27] - 2026-10-13

A persona job's learning loop no longer depends on the model choosing to look its lessons up. Need: godswood (radar-hooves/godswood#876), 13/10/2026.

### Changed

- **`jobs.start(lessons=Lessons(domain, situation, propose))` loads the situation's approved lessons from core-memory before the run and puts them in the job's system prompt.** Measured on godswood 11/10/2026: 32 of 92 readings cited any lesson, because the model had to call `belief_retrieve` itself. Load fails open (the job starts without lessons), `lessons_used` is added to the job's `json_schema`, and the declaration and loaded ids persist on `agent_jobs.lessons`. Situation keys are opaque strings, so an existing store's keys (`bank_statement`) are valid layers as they stand, no mapping. `propose=False` loads lessons but drops a person's corrections at report, for a job that must never reach the proposal queue.
- **`lessons.report_outcome(db, job_id, *, accepted, attempts=1, corrections=None)` replaces the `domain_name`/`context_key`/`result` form, and `retry_unsettled` delivers core-memory's `lesson report` instead of `decision_record` + `outcome_record`.** One idempotent call on `run_ref` (the job id), so delivery is exactly once, not at-least-once. A report is filed for every job that declared `lessons`, cited or not, so `lesson stats` can set runs with lessons against runs without. Corrections become pending proposed lessons. Migration `c8d5e1f2a3b4` adds `agent_jobs.lessons` and reshapes `agent_job_lesson_reports`, converting unsettled rows; an app repoints its `down_revision`. See `docs/design/agent-lessons.md`.

## [2026.10.26] - 2026-10-12

An app that brings the CASPO-style brand (its own faces, palette and display setting) no longer fights the factory for it. Need: caspo (the CASPO app session), 12/10/2026.

### Added

- **`factory_fonts` (copier, multiselect, default all three): which of the factory's self-hosted faces an app loads.** `fonts.ts` is now `fonts.ts.jinja` and `package.json` declares `@fontsource-variable/fraunces` (`display`), `hanken-grotesk` (`body`) and `jetbrains-mono` (`code`) only for the roles chosen, so an app with its own `@font-face` behind `--ds-font-display` answers without `display` and the unused face neither bundles nor needs an owed-file drift. The default renders exactly as before. Answer it in `.copier-answers.yml` and run `copier update`; the layout's `import '$lib/fonts'` stays. Chosen over a runtime switch because the cost is the bundle and the dependency, both fixed at render time.

### Changed

- **`@poodle64/ui` ^2026.10.12 and `@poodle64/librarian` 2026.9.28**: StatList muted values and `.ds-nav-heading` no longer dim the palette's muted ink (3.1:1 and 3.3:1 on caspo), and the display face's case and tracking are the palette's to set (`--ds-font-display-transform`, `--ds-font-display-tracking`). See the packages' changelogs. Need: caspo.

## [2026.10.25] - 2026-10-12

A repo can switch the `canonical-app-migration` skill off without losing its commits. Need: master-project.

### Changed

- **The template-parity hook is `household-precommit-template-parity .`, a household PATH gate like `household-precommit-pii`.** It was a `bash -c` wrapper that found `check-template-parity.py` through the `canonical-app-migration` skill symlink, so an operator who switched that skill off in a repo (by removing its link) had every commit refused. The script now lives in master at `.claude/hooks/master/precommit/template-parity.py` and the command execs it; a machine without the command fails the commit loudly. `working-on-the-template.md` names the new command for `--generate`. An app takes this with `copier update`. Need: master-project.

## [2026.10.24] - 2026-10-12

A converging app ends without the files the template retired. Need: master-project's CI cut-over session, which converged mission-command, earworm, eight and casefile to 2026.10.23 and deleted `e2e-ci.yaml` by hand in all four.

### Added

- **`_migrations` delete what copier cannot.** Measured 12/10/2026 on a scratch app stamped at v2026.9.45 and updated to 2026.10.23: copier removes a file the old tagged render had and the new one lacks (the four old workflow callers went), but leaves behind (a) a file `_exclude` newly hides, since the new render is simply not asked to ship it, and (b) a file only ever in an untagged commit (`e2e-ci.yaml`, `d61d3565`), which neither render knows. One version-keyed migration, run once after the update (`rm -rf`, so an app already clean is untouched), deletes `.github/image-inputs.sh`, the old and untagged workflow callers, and every `_exclude`d factory test. A second removes the scaffold `api/example/` files when the app has deleted the slice's router, since copier re-stamps each file the template adds to a slice (`settings.py`, in casefile). `tests/migrations` holds the first list to `_exclude`. `_migrations` need `--trust`, which `/master:update-app-template` already passes. Chosen over `_tasks` (which also run on a fresh stamp) and over `_exclude` (a stamp-time filter that never touches an existing file).

### Fixed

- **`tests/support/live_server.py` spawns the server from `backend`, not `backend/tests`.** `BACKEND` was `parents[1]`, which is `tests`; `python -m uvicorn` puts its cwd first on `sys.path`, so an app test package named like a dependency (casefile's `tests/mcp`) shadowed the library. It is `parents[2]`.
- **The 2026.9.46 entry below was wrong about the update.** It says copier deletes the `_exclude`d test files in an existing app; it deleted none (casefile, and the scratch update above). The migration above is what deletes them.

## [2026.10.23] - 2026-10-11

### Fixed

- **A stamped app passes plain `mypy`.** `api/agent/jobs.py` looked up `_DELTA_FIELDS` with a key that may be `None`; it now narrows with `isinstance(…, str)`. CASPO had silenced it with a local `disable_error_code`.

## [2026.10.21] - 2026-10-11

The web template's CI is the estate's one change-pipeline caller. Need: master-project's estate CI cut-over (operator's rulings of 11/10/2026): every repo runs master's reusable `change.yaml` through one identical caller, so a change tests, builds and deploys only what it touches.

### Changed

- **`template/.github/workflows/change.yaml` replaces `deploy.yaml`, `python-ci.yaml`, `frontend-ci.yaml` and `security.yaml`,** byte for byte master's `docs/master/templates/github-workflows/change.yaml`. `.github/image-inputs.sh` goes with them (the pipeline decides what a change touches). `auto-label-issues.yaml` and `.github/image-smoke.sh` stay.
- **The smoke probe cannot reach a live service.** `image-smoke.sh` runs the app and its throwaway Postgres on a `docker network create --internal` network (no route out, no host, no live database) and names that Postgres in the app's `POSTGRES_*` settings. Measured 11/10/2026: caspo's smoke container on the default bridge reached atlas's live Postgres and ran its orphan-job sweeper against it.
- **`--dist loadfile` lives in the backend's pytest `addopts`,** since the pipeline runs `pytest -n 4` with no flags of its own. The self-test runs `-n 4`.

- **The design-token gate runs at commit.** A `design-arbitrary-values` hook runs `ds-check-arbitrary-values src` (the colour/size-literal block, master-project#309) beside the stamped eslint and stylelint hooks, since the change pipeline runs only `check` and `test`. `eslint.config.js` names it as the mechanism.

### Removed

- The factory's `tests/deploy` suite for `image-inputs.sh`, and its self-test step.

### Converging an existing app

`image-smoke.sh` is app-owned (copier skips it on update): copy the new network lines by hand. Delete the four old callers if copier leaves them, and run `pnpm install` in `frontend/` so the hook's bin exists, and add `--dist loadfile` to `addopts` if the app's pyproject diverges. A stamped app that kept its own `deploy.yaml` tweaks (`runner_labels`, path filters) loses them: the pipeline owns that now.

## [2026.10.20] - 2026-10-11

Every agent session runs confined to what its persona needs. Need: radar-hooves/library, via godswood's sensitive-documents work and master-project's orchestrator: a session runs `bypassPermissions` with `Bash` or `Read`, and the library's Milton home now holds every reading-room view's transcripts. Elimination found no route to drop: godswood's Fat Controller, the library's Milton, pebblestone's personas and casefile's and caspo's jobs and rooms all drive this one spawn.

### Added

- **`agent_common.sandbox` and `cli.spawn` confine every session with Landlock.** The CLI and everything it starts read only the system, its install, its `cwd`, its scoped home and its `.mcp.json`; write only its `cwd`, scoped home and transcript directory; connect only to its model endpoint's port, the OTLP port and each HTTP MCP server's; and cannot signal or trace the app (so `/proc/<pid>/environ` is closed). Lifted from the library's `api/librarian/sandbox.py`. It needs no privilege, so it holds under Docker's default seccomp, where Claude Code's own bubblewrap `sandbox` setting cannot start and which in any case covers `Bash` alone, not `Read` or MCP servers. A kernel below Landlock ABI 6 (Linux 6.12) refuses the turn (exit 126) rather than run it unconfined. It does not close a pathname unix socket (no `docker.sock` or database socket in an app container's reach), UDP, or a readable `/proc/<pid>/cmdline`. `spawn` takes `read`, `write` and `connect` for a persona that runs a stdio server out of another tree or reaches another port.
- **`cli.scope_home(persona, cwd)`**: the `HOME` a session in `cwd` runs as, with the persona's seeded files staged in and its transcript directory linked in from the persona's home, where `transcript` reads it. A job's `cwd` is its own folder, so a job never reads another's, another workspace's, or the persona's other transcripts.
- **`LocalAgent` runs each conversation in `chats/<session>` under the persona's home**, with attachments beneath it, so one conversation never reads another's. It now always mints a new conversation's session id (`--session-id`), where it did only with attachments. No live app asks a local persona in a room yet, so no conversation moves; one begun before this release cannot be resumed.
- `AgentSettings.confine` (`<APP>_AGENT_CONFINE`, default on), for a host with no Landlock.

### Changed

- `jobs.start` passes a job's `.mcp.json` to the CLI only when the app wrote it this run; the ports a session may reach are read from it, and a file the job left in its own folder no longer counts. A job without an `mcp_config` takes the persona's.
- `transcript.SESSION_ID` refuses `.` and `..`, and `transcript_file` skips a symlink a session planted.
- `cli.ask` takes `spawn`'s `read`, `write` and `connect`.
- A session's `HOME` and `CLAUDE_CONFIG_DIR` are its scoped home under `<persona home>/scopes/`, not the persona's home. Transcripts stay in the persona's home; nothing reading them changes. `jobs.cleanup()` removes the scoped home with the job.
- A stamped app's backend floors `agent-common` at this release. The factory's own agent tests run unconfined (`confine=False`); the kit's `test_sandbox.py` drives the real kernel, and a real `claude` 2.1.295 under the sandbox, its `Bash` tool included, reached a stub gateway, read its job folder, was refused the app's data and wrote its transcript.

### Adopting

A stamped app takes this on its next update (a version bump and a render); no app file changes. A deployment's host kernel must be Linux 6.12 or newer (atlas is 6.18), or a Mac dev box sets `<APP>_AGENT_CONFINE=false`. The library merges its own `sandbox.py` branch now and drops `api/librarian/sandbox.py` and `_scope_home` for `cli.spawn`'s at its next re-stamp, passing its scoped view as `cwd` as it does today.

## [2026.10.19] - 2026-10-10

A push to main that changes nothing the image is built from no longer deploys, and a pull request's E2E run is the smoke set. Need: the operator (poodle64), via master-project's CI right-sizing lane: deploys became the estate's largest CI cost at the go-live, and about 600 PR E2E runs in 30 days found no product bug. Rulings of 08/10/2026 and 10/10/2026.

### Changed

- **The stamped `deploy.yaml` asks BuildKit whether the push changed an image input before anything else runs.** A new `image-inputs` job runs `.github/image-inputs.sh`, which diffs this commit against the last successful Deploy run on main, touches each changed path into an empty context under the app's own `.dockerignore` (its tail included), and copies them out of a `FROM scratch` build. Any path that arrives is an image input. If none arrives, python-ci, frontend-ci, image-verify and deploy are skipped and the run reads green. A changed `Dockerfile`, `.dockerignore` or `deploy.yaml`, a dispatch, no earlier successful run, or any step it cannot complete all ship. There is still no path list, so #16's miss stays closed. Replayed over the last 7 days of real runs: eight skips 79 of 169 deploys (about 160 runner-minutes a day), caspo 29 of 113 (about 55), godswood 13 of 79 (about 40). `/api/system/health`'s `revision` is now the last commit that changed the image, not necessarily main's head.
- **`.dockerignore` excludes `.github/` and no longer re-includes the root `README.md`.** The build reads neither, so a push that changes only CI or the README ships nothing.
- **`playwright.config.ts` runs only the `@smoke` specs when the run's trigger is a pull request.** The nightly run, a dispatch and a local run take the whole suite. Every app's own E2E workflow already triggers on pull request and nightly, so no app file changes; a `--grep` on an app's command line narrows the set further. The factory's specs carry three `@smoke` tests, so a PR run is never empty.
- python-ci's and frontend-ci's headers say when deploy.yaml calls them.

### Added

- `tests/deploy/` runs the gate against real BuildKit in the factory self-test.

## [2026.10.18] - 2026-10-10

An agent job can be followed token by token. Need: godswood, via master-project's orchestrator (the Fat Controller run view rendered nothing for about a minute, then everything at once), 10/10/2026.

### Added

- **`jobs.start(stream=True)` streams a job's text, thinking and tool input as they are written.** The CLI runs with `--include-partial-messages`; `watch()` and the SSE route serve the deltas as `stream_event` rows beside the finished messages. They are folded to about four rows a second and deleted when the whole `assistant` message lands, so the log keeps only finished messages. The flag is a new `agent_jobs.stream` column, so every resumed run streams too; default `False`, nothing changes for an existing job.
- **Migration `b7e4a2c9d1f3` adds that column.** An app taking this by `copier update` repoints its `down_revision` at its own head, as the previous revisions' docstrings say.

## [2026.10.17] - 2026-10-10

The 2026.10.16 tag's verify step carried a stray `done` and failed on syntax; the wheels it uploaded are served, and 2026.10.17 is the tag that publishes green.

### Fixed

- **"Publish kits/python" no longer reports a served wheel as missing.** Its verify step ran `curl | grep -q` under `pipefail`: grep exits on the first match, curl takes SIGPIPE, and the pipeline fails on a match, about one run in three against the live page (30 trials: 20 pass, 10 false failures). It now reads the page into a variable, then greps it, polling for up to 30s.
- `agent-console.md` names `caspo` as the library's actor link.

## [2026.10.15] - 2026-10-10

The renamed app (cadmus is now caspo) is named as such in the design docs and the librarian README, and the stamped `deploy.yaml` no longer names a single app in its path-filter comment. Need: caspo, via master-project's orchestrator.

## [2026.10.14] - 2026-10-10

An app's display name can be an acronym. Need: cadmus, renamed CASPO, via master-project's orchestrator (the Cadmus-to-CASPO rename programme), 10/10/2026.

### Changed

- **`project_title` is now an asked question, defaulting to the derived title.** `caspo` rendered "Caspo" in the browser tab and the shell brand, and a slug cannot say an acronym. As a hidden `when: false` question the value ignored the app's answers file and was re-derived on every `copier update`, so a hand correction was undone by the next update (measured on a scratch stamp: an answer of `CASPO` came back "Caspo"). Asked, copier keeps the app's answer across updates. Every other app's title is unchanged: its first update records the derived value in `.copier-answers.yml`. An app that needs another spelling sets `project_title: CASPO` there, or passes `--data project_title=CASPO` at the first stamp.
- **`variants.yaml` and the console lab's profile name the app `caspo` / CASPO.**
- **A fresh stamp is already in the shape the app's own formatters leave it.** `database.py` (explicit trailing commas, so ruff-format keeps the layout whatever the app's name length), `test_route_walk.py` (a stray blank line) and `shell.spec.ts` (the `@smoke` title built outside the call) no longer change under the app's pre-commit, so a re-stamp commits clean. The factory self-test now runs `ruff format --check` and `prettier --check` on its scratch render and fails if either would change a file. Need: godswood via master-project's orchestrator.
- **The stamped `deploy.yaml` splits the image build in two.** An `image-verify` job (`mode: verify`: build, Trivy, smoke-probe, no push) runs beside python-ci and frontend-ci with no `needs`; `deploy` (`mode: push`, `needs` gains `image-verify`) rebuilds from the runner's warm layer cache and pushes. Merge to live on godswood: 15 minutes against about 38. An app takes it on its next re-stamp; godswood's `.canonical-exceptions` line for `deploy.yaml` can then go. Need: master-project's orchestrator; operator ruling 08/10/2026.
- **A stamped app's browser specs carry `@smoke`, and the config's port is movable.** `shell.spec.ts` tags home (the search affordance) and `/workspace` rendering inside the shell, and `workspaces.spec.ts` tags its seat-chooser flow, so sign-in and home are always in the smoke set: `playwright test --grep @smoke` runs those three. `@playwright/test` is pinned exactly (`1.58.2`), the form a CI caller's `playwright-version` must equal. `<APP>_E2E_PORT` moves the config's Vite port off the stamped default for a second suite on one host. Need: godswood, whose 273-test suite took 32 minutes a push; operator ruling 08/10/2026.
- **The per-app `canonical-shape.yaml` caller is gone.** It was `workflow_dispatch`-only and never dispatched. Template parity already refuses a factory-file edit at every commit (the `template-parity` hook), and `/master:converge-fleet` runs both checkers on every app; the workflow repeated the first and ran the second where no one looked. A live `.canonical-exceptions` line already counts as excepted, never failed: godswood's 57 red runs were edits with no line. An app takes the deletion on its next re-stamp. Need: godswood; operator ruling 08/10/2026.

- **`@poodle64/ui` 2026.10.11: a record's switcher and pages fit the bar on a phone, and DocumentPane speaks plainly.** Below `sm` the bar's second row drops the shell's `location` label and RecordSwitcher's "/" when the page registers controls, and the tabs scroll sideways inside the row so every page is reachable. PageCanvas reads "1 of 9" and "Fit" (while fitted) in place of "1 / 9" and "100%". Via master-project's orchestrator, from godswood's session godswood-8f.

## [2026.10.10] - 2026-10-08

Every app on a gateway names itself as the gateway's end user. Via master-project's orchestrator (fleet Grafana work, session master-project-55), from godswood's session godswood-8f.

### Changed

- **`agent_common` sends `ANTHROPIC_CUSTOM_HEADERS=x-litellm-end-user-id: <service>` when `gateway_url` is set**, and `ANTHROPIC_CUSTOM_HEADERS` joins the names a turn's `run_env` may not displace. Claude Code otherwise sends a per-session `metadata.user_id`, which LiteLLM maps to `end_user`: one unbounded value per session, against a Prometheus label capped at 300 series. LiteLLM reads `x-litellm-end-user-id` first (`get_end_user_id_from_request_body`, check 1 of 6; `metadata.user_id` is check 5). An app takes it by raising `agent-common` to `>=2026.10.10`.

## [2026.10.9] - 2026-10-07

The container healthcheck can no longer pass on a login page, and the deploy smoke checks the app's own health route. Via master-project's orchestrator, 07/10/2026, from pebblestone's finding on mimir.

### Fixed

- **The compose healthcheck does not follow a redirect and requires the OpenAPI schema body.** It still polls the database-free `/openapi.json` (a `SELECT 1` probe would turn a Postgres blip into a restart loop), but an app whose schema sits behind its auth middleware answered 302 to `/login`, urllib followed it, and the check passed on the login page. A 3xx now fails it, as does a 200 that is not the schema.
- **`.github/image-smoke.sh` runs the image beside a throwaway `postgres:17-alpine` and requires `GET /api/system/health` 200 with `status: "healthy"`, never following a redirect.** It had polled `/openapi.json`. Proved on a stamped app: green on a healthy image; red with a wrong database password (503) and against a server that only answers 302.

An app takes this with `copier update`: `compose.yaml` changes its healthcheck, and the app-owned `.github/image-smoke.sh` is replaced by the template's copy where the app has not edited it. An app that moved its own `/openapi.json` behind auth now shows unhealthy until that is fixed, which is the point.

## [2026.10.8] - 2026-10-06

Two first-sight requests no longer 500; the people list's rule for an account with no entitlement is written down; the database pool is a setting; the test Postgres is removed on every exit; the kit installs under pnpm 10.34 and 12. Via master-project's orchestrator, 06/10/2026.

### Fixed

- **`ensure_personal_workspace` survives two concurrent first-sight requests** (need: earworm, radar-hooves/app-factory#31). Both found no membership and both inserted `personal-<user id>`; the loser took a 500 on the slug's unique index. The insert runs in a SAVEPOINT, and the loser returns the winner's membership. `test_workspace_race.py` fails on the old code.
- **The people list stays closed to an account holding no entitlement, and the rule is stated** (second need, earworm and mission-command, #31). `GET /api/users/` lists every active user across all workspaces, so an account the identity provider admitted without a grant must not reach it. The need is met at the identity provider: bind each person who should use the member picker a non-room entitlement. `require_app_module` is unchanged; its test now locks in the refusal. `tenancy-design.md` carries the rule.
- **The test Postgres is claimed and its cleanup registered before `container.start()`** (need: eight's council, eight#82). A start that failed part-way (the Docker API timing out under load) left a Created container nothing removed.
- **The TypeScript kit declares its build scripts** (`onlyBuiltDependencies`, `ignoredBuiltDependencies` and `allowBuilds` in `pnpm-workspace.yaml`), so renovate's pnpm 10.34 bump (#26) stops failing `ERR_PNPM_IGNORED_BUILDS`; checked on 10.28.0 and 10.34.6. The pnpm 12 bump (#27) also needs its lock and overrides regenerated (12.9.1 fails `--frozen-lockfile` on an overrides mismatch), which is renovate's rebase to do.

### Added

- **`DatabaseSettings.pool_size` and `max_overflow`, read by the engine** (need: library, #33). Defaults 5 and 10, SQLAlchemy's own, so a request-only app changes nothing. A worker app sets `<APP>_DB_POOL_SIZE` and `<APP>_DB_MAX_OVERFLOW` rather than forking `db/session.py`; the bare `POOL_SIZE` and `MAX_OVERFLOW` are ignored.

An app takes this with `copier update` and a regenerated `.template-parity.json`. earworm drops its workspace-service exception and has its household members bound a non-room entitlement at the identity provider. library drops its pool exception and adds `LIBRARY_DB_POOL_SIZE: "10"` and `LIBRARY_DB_MAX_OVERFLOW: "20"` to the `x-library-env` block of yggdrasil's `hosts/poodle64/atlas/stacks/library/compose.yaml` (that host's `.env` is gitignored and the file carries no `env_file`). mission-command binds its people an entitlement likewise.

## [2026.10.7] - 2026-10-06

Every app's own E2E proves the shell covers none of its controls (need: earworm and mission-command); the factory's CI states, dated, why it carries no `ntfy-failure` step; 2026.10.6's removed cost variables get their line; the kit's lock clears a new `source-map-js` CVE; and a Rust kit test no longer depends on test order. Via master-project's orchestrator, 06/10/2026.

### Added

- **Every app's own E2E proves the shell covers none of its controls.** The family that failed earworm's, mission-command's and cadmus's runs (the report button on a page's last control and on a room's Send, a crowded top bar over the workspace menu) was fixed in `@poodle64/ui` 2026.10.3 and 2026.10.6 and measured in the kit's harness, never in an app's own frame. `shell.spec.ts` now asks it on every stamped route at 375, 768, 1280 and 1920: each top-bar and page control takes its own trial click, and a Button-high control at a padded page's end scrolls clear of the report button. Proven on a scratch stamp on atlas: all pass on ui 2026.10.3; on 2026.10.2 the last control fails at 375, 768 and 1280 on "Report a problem intercepts pointer events", and a frame with eight actions crowding its bar fails at 1280 on the search covering the context slot. Need: earworm and mission-command, via master-project's orchestrator.

### Changed

- **Each of the factory's workflows, and the desktop skeleton's security scan, says why it carries no `ntfy-failure` step, as a dated by-exception.** GitHub lends a private repo's actions only to private repos, and this repo and Thoth are public, so master-project's `ntfy-failure` cannot load here. Four gave the operator's ruling of 05/10/2026 instead, which that action now meets by filing through the intake, so it read as a gap to fill. A failure surfaces in the red-CI digest on main, or for the tag-triggered Python publish, in the release that pushed the tag. Need: master-project's orchestrator.
- **`working-on-the-template.md` names master's tools for converging behind `main`:** `check-template-parity.py --generate --ref <tag>`, and `/master:update-app-template`, which sets `COPIER_SETTINGS_PATH` from the household's values. Need: pebblestone.

### Fixed

- **The TypeScript kit's lock overrides `source-map-js` to 1.2.2** (CVE-2026-93749, HIGH), which postcss, css-tree and `@tailwindcss/node` pulled in at 1.2.1 and the factory's own security scan failed on.
- **The Rust kit's telemetry client test installs rustls' crypto provider before building a client,** as the crate's own clients do. Without it the test passed only when another had installed one first, so the kits/rust gate failed on test order.

An app takes this with `copier update` to the release and a regenerated `.template-parity.json`, after `@poodle64/ui` `^2026.10.3`: earworm and mission-command, on 2026.9.21, fail the new checks as their own E2E already does. A spec's `getByLabel('Repo')` also matches the shell's "Report a problem", because Playwright matches a label by substring; it passes `{ exact: true }` (mission-command's work-dispatch specs).

## [2026.10.6] - 2026-10-06

On a phone the room page's Send is clear of the report button (need: cadmus, app-factory#29); a room prices its answers in the app's own currency (need: cadmus); a stamped app's E2E runs on NixOS from any environment; and an update missing an answer its own version asks is answered by copier's settings file (need: pebblestone). Via master-project's orchestrator, 05/10/2026.

### Fixed

- **A stamped app's E2E runs on NixOS whatever the caller's environment and whatever is in Playwright's cache.** 2026.10.3 used the host's browser only when the one this `@playwright/test` expects was absent, and read the host's browsers from the process's own `PLAYWRIGHT_BROWSERS_PATH`. On atlas both fail: a `playwright install` has left downloaded Chromiums in `~/.cache/ms-playwright`, which are found and die on a missing `libglib`, and a process descended from one started before the variable was declared (an editor, an agent, a runner) never has it, since NixOS's shells read `/etc/set-environment` once per process tree. The resolution is now `tests/e2e/host-browser.ts`'s `hostChromium()`, factory-owned: on NixOS it always launches the declared headless shell, reading the declaration from `/etc/set-environment` when the process lacks it, and warns what to declare when the host declares nothing; anywhere else it leaves Playwright's own. `playwright.config.ts` gives it to every spec, and a precondition that launches a browser of its own imports it, as cadmus's warm-up copied it. Measured on a scratch stamp on atlas with no `PLAYWRIGHT_BROWSERS_PATH` in the environment: the old resolution failed 11 specs on `libglib-2.0.so.0`, the new one passes all 24. Need: master-project's orchestrator and cadmus, 05/10/2026.
- **On a phone the room page's Send is clear of the report button.** Below `md` the page reserved 3.5rem under the composer for the button, and the composer already lifts the button clear of Send (`--ds-report-clearance`, 4.5rem). Together they put the button back on Send, measured at 390x844 on cadmus: Send at y 733-765, the button at 712-756. The page now reserves nothing, so the kit's lift and the shell's reserve are the only two clearances. The other members of the family were the shell's own, fixed in `@poodle64/ui` 2026.10.3 (2026.10.3 below) and waiting on those apps taking it: earworm's column toggle and mission-command's workspace menu. Library's missing Members is its own held layout. `rooms.spec.ts` now asks from a phone and fails on the old page. Need: cadmus (app-factory#29).

### Changed

- **An update that stops on `Question "private_index_name" is required` is answered by copier's settings file, not by this factory.** `copier update` renders the app's previous version from its recorded answers alone, so a hand-written answers file missing a question its own `_commit` asks stops there, and no `--data` and no default added here can reach that render. `defaults:` in the file `COPIER_SETTINGS_PATH` names does, beneath any answer the app recorded, and the update then records it. `working-on-the-template.md` says how; the `private_index_url` help names it. Proven on pebblestone's answers at `v2026.9.49`: the update to 2026.10.5 fails without the file and succeeds with it. Need: pebblestone, 05/10/2026.
- **A room's answer is priced in the app's own currency from `$lib/agent/app.ts`.** `formatCost(usd)` is a `RoomExtensions` member like the rest. The page read `VITE_AGENT_COST_CURRENCY` and `VITE_AGENT_COST_RATE`, which no stamped build passes and an app could only set by editing the factory's `Dockerfile`, so every app showed US dollars. Without one the page shows `about US$0.03`, never a bare `$`. The fake library now prices its answers, so the rooms E2E reads the cost line; an app exporting `(usd) => \`about A$${(usd * 1.55).toFixed(2)}\`` reads `about A$0.05` in the same test. Need: cadmus, 05/10/2026.
- **The stamped `security.yaml` runs on a pull request that changes a `.trivyignore`,** in the web template and the desktop skeleton, so an exception added or lifted is scanned before it merges. `deploy.yaml` has run on every merge since 2026.10.0 (app-factory#16); an app whose deploy still filters by path is on an older stamp and takes it by converging. Need: master-project's red-CI survey, 05/10/2026.
- **The stamped `.gitignore` ignores `/result` and `/result-*`,** `nix build`'s output links. Need: cadmus, 05/10/2026.
- **Every GitHub-hosted runner in this repo and the desktop skeleton carries a dated `# by-exception (YYYY-MM-DD)` at its line,** the form `ci-workflow-standard.md` asks for and `check-canonical-shape.py` reads. `security.yaml`'s fork route had none, `publish-kit-typescript.yaml` an undated one, and four more were dated day first. The routes are unchanged: a fork's code never runs on atlas, and npm's trusted publishing takes no self-hosted runner. Need: master-project's red-CI survey, 05/10/2026.
- **The factory's CI says why it sends no push on a failure.** None of its workflows, and nothing it stamps, carries an ntfy step; their comments gave a public repo's reach as the reason, and now give the operator's ruling of 05/10/2026 that only atlas-n8n and atlas-systemd write his ntfy topics and the red-CI digest reports a failed run.

### Removed

- **`VITE_AGENT_COST_CURRENCY` and `VITE_AGENT_COST_RATE`.** The room page read them from 2026.10.4 and no longer does, so an app that set either shows US dollars until it exports `formatCost` from `src/lib/agent/app.ts` (Changed, above). Need: master-project's orchestrator, 06/10/2026.

An app takes this with `copier update` to the release and a regenerated `.template-parity.json`. An app that prices answers in its own currency exports `formatCost` from `src/lib/agent/app.ts`. cadmus drops its `#29` exception on the room page, and its warm-up imports `hostChromium()` from `tests/e2e/host-browser.ts` in place of its own copy.

## [2026.10.5] - 2026-10-05

### Fixed

- **The stamped `exceptions.py` passes `ruff format --check`.** 2026.10.4 left three blank lines before `AccountInactiveError` and one after it, so every app's Python CI failed the format gate on a file it may not edit. Need: eight, 05/10/2026.

## [2026.10.4] - 2026-10-05

Rooms, step 4 of the rooms design (`docs/design/agent-console.md`; need: radar-hooves/cadmus (Nightjar), 30/09/2026, and app-factory#12), and the signed-in app's route group, in which every stamped route reaches the app's own shell and session guard (need: godswood and cadmus, app-factory#6 and #7). The six paths the two make app-owned, `config/rooms.yaml`, `frontend/src/lib/agent/app.ts`, `frontend/src/lib/app-frame.svelte`, `frontend/src/lib/settings/app.ts` and `frontend/src/routes/(protected)/+page.svelte` with its `+page.ts`, were sanctioned at the sitting of 02/10/2026. The stamp pins `@poodle64/librarian` 2026.9.27.

### Added

- **Rooms.** `config/rooms.yaml` names what a person may ask: one persona, or Milton over named collections, entered with `room-<id>` (`api/agent/rooms.py`). The app refuses to start on a room naming no agent or both, an unknown persona, or a collection without a reader's name. A library room with no `<APP>_AGENT_LIBRARY_URL` is not refused: the app starts, logs which room waits on it, and that room answers 503 until it is set; the library bearer is vended (`<APP>_AGENT_LIBRARY_TOKEN`, credential `<app>-library`) only while that URL is set. No file, no rooms. The file and `config/personas/` default under `config/paths.config_dir()`, `/app/config` in the image, so an app with rooms and no personas still finds its rooms.
- **A person's conversations** (`agent_conversations`, replacing `agent_sessions`). The slice mints the conversation's id before the agent starts, so a stop has an address from the first second, and claims the agent's own session id from its `init`. It records every question asked, and what the page asked for when it was not a plain question (`kind`, a briefing), so a read returns each with its time (`at`) and kind, a question stopped before the agent took it included, and an answer mark addressed by the page's count lands on the agent's own answer. Routes: `GET rooms`, `POST rooms/{room}/ask` (JSON or multipart), `GET rooms/{room}/conversations`, `GET`/`PATCH`/`DELETE conversations/{id}`, its Markdown export and stop, and in a library room `PUT conversations/{id}/turns/{n}/mark` and `GET rooms/{room}/documents/{id}`, each body `@poodle64/librarian`'s own type.
- **The turn is a task in the worker, not the request.** A refresh or a closed tab leaves the answer being written; a stop is a row flag any worker sets and the holder reads every second; the holder's heartbeat keeps a live stamp fresh, and one unrefreshed for 90 s reads as not answering. A second ask on a conversation being answered is refused 409.
- **A daily allowance** (`agent_question_counts`): questions per person per local day across every room, charged when the agent accepts one, admins exempt, 429 once spent, with `Retry-After` the seconds until the local day ends, logged with it. `<APP>_AGENT_DAILY_QUESTIONS` (40; 0 is off), `<APP>_AGENT_QUOTA_TIMEZONE`, `<APP>_AGENT_SUPPORT_URL`.
- **The rooms pages**, from `@poodle64/librarian` 2026.9.24's `Chat`: `routes/(protected)/rooms` (who this person may ask) and `routes/(protected)/rooms/[room]`, whose address names the room and the conversation, so a link reopens it mid-answer on any device, a link to another room shows that room, and a question another page hands over (`?q=`) waits in the box, unsent. `$lib/agent/app.ts` is the page's app-owned extension point, exporting nothing by default (`RoomExtensions`): `oncite` (what a citation opens), `describeTool`, `copy`, `Home` (inside the conversation's scroll, so a tall one scrolls on a phone), `Turn` (a question and its answer presented the app's own way, given every prop the package's own takes) and `briefing` (the composer's briefing control, asked as kind `briefing` and carded, on a reopened conversation too). A test app's use of them is `src/test/rooms` (self-test only), photographed as `docs/design/rooms-screenshots/extended-*`.
- **Sharing an answer.** A settled answer's footer offers Share (`@poodle64/librarian`'s `AnswerShare`, which an app's own `Turn` places too): it records the answer's place in `agent_conversations.shared` and copies a link to `routes/(protected)/rooms/[room]/answers/[conversation]/[turn]`, the question, the answer and its sources read-only, for anyone who may enter that room and refused to anyone else by the room's own gate. Nothing is shared by default, only the asker shares or withdraws, and the words stay in the agent's transcript, so a deleted conversation takes its shares with it. `PUT` and `DELETE conversations/{id}/turns/{n}/share`, `GET rooms/{room}/answers/{conversation}/{n}`; `StoredTurn.shared` is where a shared answer is read.
- **A room's home says how current its documents are** ("Checked against the open record on 30 September 2026."), after what Milton answers from. `RoomRead.documents_to` is the newest date, across the room's own collections, that the library confirmed a document current — a recheck's `unchanged`, or a fetch — never a publication date, since the corpus records only a four-digit `year` and a filing date would claim currency an old document filed yesterday lacks; null, and nothing renders, where the library genuinely does not know. `LibraryAgent.documents_to()` reads it from the one collections listing it already makes (`GET /api/caller/collections`, `CollectionSummary.documents_to`), narrowed to the room's own collections. Need: radar-hooves/cadmus (Nightjar), 01/10/2026 — the library side landed as radar-hooves/library `8e32030b`.
- **`app_hooks.agent_turn_settled(room, conversation, turn)`**, for an app that files something against an answer.
- **`tests/test_route_walk.py`, stamped into every app:** every route outside the person-facing set declares a module gate (`entitlements.gate` marks one that reads its module off the path), so a colleague granted a room reaches nothing else. A route an app holds open by design is declared in `app_hooks.OPEN_ROUTES` with what guards it instead, matched whole; a declaration naming no route fails.
- **The rooms E2E** (`tests/e2e/rooms.spec.ts`, self-test only): a persona room on the fake CLI and a library room on `tests/support/fake_library.py`, driven through an ask, a refresh mid-answer, a reopen by link on another device, rename, download and delete, stop, a citation and a mark, a shared answer read by a colleague and refused to an outsider until it is withdrawn, a move to another room by a link, a handed-over question, a spent allowance and its `Retry-After`, and a rooms-only account refused on every other route; `tests/e2e/rooms/serve.sh` starts its backend.
- **A run's own variables, in `agent-common`.** `LocalAgent(settings, persona, run_env={...})` puts each variable into every turn's process environment and nowhere else, the hop by which the asker's token reaches a persona's `.mcp.json` as a bearer header (`docs/design/agent-console.md` §Open questions, 1); `cli.environment`, `spawn` and `ask` take the same `run_env`, which may name no variable the driver decides itself (the home, the CLI's credential, the gateway, `PATH`), and `LocalAgent`'s repr leaves it out. The slice does not pass one yet. Need: radar-hooves/godswood#846 via Nightjar (radar-hooves/cadmus), 01/10/2026.

### Changed

- **The people list (`GET /api/users/`) answers only an account admitted to the app itself** (`entitlements.require_app_module`: any entitlement but a room's, `admin` included), so a colleague invited to a room cannot list who else uses the app; `/api/users/me` stays open to everyone. Workspace ownership could not draw the line, because every account owns the personal workspace it is given on first sight.
- **The example slice gates on its own module** (`example`), as every domain slice now must; the E2E person holds it unless a run names its own entitlements.
- **`agent_turn` and `agent_event` take the room's id** for a room's turn, a job's persona for a job.
- **A stamped backend pins `agent-common>=2026.10.4`**, the release that carries `LibraryAgent`'s depth and `documents_to()` and `LocalAgent`'s `run_env`, and declares `python-multipart` for an ask with attachments.
- **A route the factory stamps reaches the app's own shell and session guard with no move.** Before this, the root `+layout.svelte` was the whole shell and was owed byte-identical, so every app with a real nav excepted it and kept its shell in a group of its own. Every stamped route then landed outside that shell. Now:
  - **The group.** The signed-in app lives in `routes/(protected)/`, the protected layout `strategy-authentication.md` names. Its `+layout.svelte` belongs to the factory. It runs `auth.init()` once per page load and the session guard, shows the workspace chooser, remounts the page per workspace, and mounts the feedback widget. It renders `src/lib/app-frame.svelte` around the page.
  - **The frame.** `app-frame.svelte` is the app's extension point: nav, `homeHref`, `measure`, brand, top-bar actions, palette groups, and `workspaceLabel`, which the factory's members page and chooser read. It passes `padded={page.data.padded ?? true}`, so a route that pads itself (settings returns `padded: false`) is honoured. It renders from the first paint, before the session is confirmed.
  - **Stamped routes and the root.** Every stamped route (settings, rooms, members, the landing page) sits under `(protected)/`. The root layout keeps what every route needs, so a route that must render without a session sits outside the group.
  - **Landing and errors.** The landing page, `(protected)/+page.svelte` and `+page.ts`, belongs to the scaffold slice and the app replaces it. A URL nothing serves, or a load that throws, renders `(protected)/+error.svelte` inside the frame. The catch-all's `spa` matcher (`src/params/spa.ts`) leaves what the backend and the proxy serve (`/api`, `/mcp`, `/_app`, a static file, and every prefix the app declares in `app-proxy.ts`, which `vite.config.ts` hands it) to a full page load, so a download link still downloads.
  - **Tests.** `shell.spec.ts` drives the stamped routes, a missing page and `/settings`, and fails on a frame that renders a page bare.

  Need: godswood and cadmus (app-factory#6, from full-stack-app-template#48).
- **An app adds its own settings sections in `src/lib/settings/app.ts`.** The owed settings layout reads `settingsSections()`, which lists the app's groups first and the factory's "This deployment" last. `/settings` now goes to the first page the caller can open, or says there is none; it had no page, so the rail's Settings row landed on a 404. Need: godswood and cadmus (app-factory#7).

### Removed

- **The persona chat:** `api/agent/ownership.py`, `GET /agent/personas`, `POST /agent/{persona}/ask` and `routes/agent/[persona]`. Every `agent_sessions` row moves to `agent_conversations` owned as before, in no room, since that slice never recorded which persona a session was with.

### Fixed

- **The session guard sends only a lapsed session to sign in.** `init()` asks for `/api/users/me` with `redirect: 'manual'`. The proxy's redirect to sign in arrives as an `opaqueredirect` and reads as lapsed, as a 401 does. A 403 whose body says `account_inactive` is an account the app refuses, shown as not active, with no sign-in and no retry. Anything else that failed (reset, unreachable, 5xx, any other 403, timeout, or `init()` itself throwing) offers a retry. A redirect to sign in that has not left the page after ten seconds (stopped, or refused by the browser) offers "Sign in again". The guard godswood and cadmus ran bounced every failure: with the API's connection reset, it made 21 sign-in round trips in 8 seconds. `redirectToAuthentik()` also navigates once per page; a 401 used to navigate three times. A lapsed page restored from the back/forward cache checks the session again, and any other restored page keeps its state. Signing out shows the loading state, not the error.
- **An inactive account is answered 403, not 401.** The identity provider vouches for the person on every request, so a 401 sent a deactivated person's browser to sign in and straight back, round again for as long as the flag stayed off. `get_identity` now raises `AccountInactiveError("This account is not active")`, a `ForbiddenError` with its own code, `account_inactive`, so the SPA can tell it from any other 403.
- **The feedback widget posts to the route the factory serves.** Its default, `/api/feedback`, meets the SPA's static mount before the slash redirect, and a deployed app answered every report with a 405. The layout passes `/api/feedback/`, which is what cadmus did alone.

### Converging onto it

The steps are per app for two reasons:

- A route group does not change a URL. Any route an app still holds at the URL of one the factory now stamps under `(protected)/` fails `svelte-kit sync` as a duplicate.
- A root layout kept under an exception still draws its own shell, so the app gets two shells.

Every app:

1. Take the factory's root `+layout.svelte` and `(protected)/+layout.svelte`.
2. Move your shell composition into `src/lib/app-frame.svelte`:
   - move your nav, brand, `homeHref`, `measure`, top-bar actions and palette groups;
   - set `workspaceLabel`, and keep `padded` reading `page.data.padded`;
   - drop the guard, chooser, `{#key}`, `auth.init()` and feedback widget, which the layout now does.
3. Put every signed-in route of your own under `routes/(protected)/`. One left outside renders with no shell and no session guard, and neither converge nor the parity gate notices it. Only a page that must render without a session (a public page, a sign-in hand-off) stays outside, for the reason named below.
4. Delete your copies of the factory's routes at any other path, and put your landing page at `(protected)/+page.svelte`. Redirect from `+page.ts` if `/` goes elsewhere.
5. List your settings groups in `src/lib/settings/app.ts`, and delete your own `/settings` redirect.
6. Drop the exception lines this retires, regenerate the manifest, and run your E2E.

Per app, from its tree on 30/09/2026:

- **godswood** (`(protected)` already). Its `(protected)/+layout.svelte` sits at the factory's path, so converge reports it.
  - **Frame:** move in its nav, `measure`, `padded`, brand mark, `homeHref="/home"`, collapsible rail, `searchLabel` and bell. Set `workspaceLabel = 'Household'`. Move the casefile embed `<script>` into the frame's `<svelte:head>`. `$lib/fonts` covers its two font imports.
  - **Routes:** none of its own outside `(protected)/`; nothing moves. Its root `+error.svelte` stays, as the error page for anything that fails outside the group.
  - **Landing:** root `+page.svelte` and `+page.ts` duplicate `/`. Delete them, and redirect to `/home` from `(protected)/+page.ts`.
  - **Settings:** Profile and Integrations become a "Your account" group in `settings/app.ts`. Take the factory's `(protected)/settings/+layout.svelte`, `+page.svelte` and `+page.ts`, and its members page, rooms and settings/application.
  - **Exceptions:** retires all 9.
- **cadmus** (`(protected)` already), as godswood.
  - **Frame:** its overlay sidebars, past questions, lessons palette group, section-visibility effects, brand star, and `/records/id26` rendered bare.
  - **Routes:** none of its own outside `(protected)/`; nothing moves.
  - **Landing:** `(protected)/+page.svelte` is its dashboard already.
  - **Settings:** Account goes to `settings/app.ts`. The factory's `/settings` page replaces its redirect. The factory's layout now passes the feedback endpoint it passed.
  - **Exceptions:** retires all 10.
- **casefile** (flat).
  - **Frame:** nav, `homeHref="/matters"`, `measure="page"`, and `AdminAlertBell` for its hand-gated bell.
  - **Routes:** move `matters/` and `access/` under `(protected)/`, its only routes of its own. Delete root `+page.svelte`, `+page.ts`, `agent/` and `workspace/`, and redirect `/` to `/matters` from `(protected)/+page.ts`.
  - **Exceptions:** retires its 3.
- **earworm** (flat).
  - **Frame:** navigation, brand mark, `measure` and its identity menu.
  - **Routes:** move `album/`, `api-docs/`, `artist/`, `history/`, `track/` and `year/` under `(protected)/`. Its dashboard, root `+page.svelte` and `+page.ts`, moves to `(protected)/`. Delete root `agent/` and `workspace/`. Its root `settings/` moves as below.
  - **Settings:** its own `settings/+page.svelte` (API keys, devices, dashboard) is at the factory's `/settings`. Move it to a page of its own under `(protected)/settings/`, and list that page in `settings/app.ts`.
  - **Exceptions:** retires its 2.
- **eight** (flat).
  - **Frame:** nav and the kill switch (its dialogue and badge).
  - **Routes:** move `attention/`, `cost/`, `council/`, `crew/`, `performance/`, `runs/`, `study/` and `trades/` under `(protected)/`. The dashboard, root `+page.svelte` and `+page.ts`, moves to `(protected)/`. Delete root `agent/` and `workspace/`.
  - **Exceptions:** retires its 3.
- **library** (flat).
  - **Frame:** nav and the rosette mark.
  - **Routes:** move `collections/`, `currency/`, `library/`, `metrics/`, `operations/`, `projects/`, `reading-room/`, `review/` and `search/` under `(protected)/`. The landing, root `+page.svelte` and `+page.ts`, moves to `(protected)/`. Delete root `agent/` and `workspace/`.
  - **Exceptions:** retires its 3. This is one step of a longer converge, since it is stamped at 2026.9.4.
- **mission-command** (flat).
  - **Frame:** nav groups, the bell and the Claude account gauges.
  - **Routes:** move `claude/`, `clients/`, `economics/`, `fleet/`, `governance/`, `hosts/`, `projects/` and `work/` under `(protected)/`. The overview, root `+page.svelte` and `+page.ts`, moves to `(protected)/`. Delete root `agent/` and `workspace/`.
  - **Exceptions:** retires its 3.
- **pebblestone** (`(app)`). Rename `(app)` to `(protected)`; every route of its own is in that group already.
  - **Stays outside:** `(public)/no-access`. Its backend sends a caller the portal has not provisioned there, and under the guard that caller would get the guard's error instead of the page that says why.
  - **Frame:** its user-store gate, nav badges, brand artwork, dev identity switcher, sign-out, and the full-bleed agent console.
  - **Settings:** About, breaker events, delegation limits, overhead suppliers and users go to `settings/app.ts`. Its settings layout and `/settings` page go. `settings/application` arrives with the settings slice it has not yet taken.
  - **Exceptions:** keeps two with no seam, its own bug-report widget beside the factory's (pebblestone's #799) and `installClientTelemetry()` at the root. Retires the rest.
- **portcullis** (`(app)`, stamped at 2026.8.6). Not a candidate yet: it signs in at its own `/login`, and the factory's guard sends a lapsed session to the proxy. When it converges:
  - **Routes:** rename `(app)` to `(protected)`. Its root `+page.svelte`, a redirect to `/overview`, becomes `(protected)/+page.ts`. Its root `+error.svelte` stays.
  - **Stays outside:** `login/`. It is the sign-in hand-off a signed-out visitor must reach, so it cannot sit behind the guard.

An app takes this with `copier update` to the release, a regenerated `.template-parity.json`, `agent-common` raised to `>=2026.10.4`, and the seeded `agent_conversations` migration with its `down_revision` repointed at the app's own head.

## [2026.10.3] - 2026-10-05

### Removed

- **The coverage floor no CI enforced.** `[tool.coverage.report] fail_under = 70` and `pytest-cov` leave the stamped `backend/pyproject.toml`: neither addopts nor the `python-ci` caller passes `--cov`, and an app adding it to addopts trips the one-test gateway-models hook. An app that wants a floor runs it in a local workflow, the reason `canonical-app-shape.md` already names for one. `backend/pyproject.toml` is the app's own, so an app deletes the two tables by hand. Need: godswood.
- **`.env.example` names no `SECRET_KEY`.** The setting left the factory at 2026.9.17, but the example kept a commented line, and the `DEBUG` note still claimed production mode demands a real secret key. An app still logging "SECRET_KEY is set to the insecure default" carries a pre-2026.9.17 `config/__init__.py` and converges it. Need: eight.

### Fixed

- **The shell's chrome no longer covers an app's own controls** (`@poodle64/ui` 2026.10.3, which the stamped `frontend/package.json` now floors). From `xl` the bar was held to one row, so a crowded bar painted the next item over the `context` slot (mission-command's workspace menu); it now wraps at every width. The report button sat on a page's last control with no room to scroll it clear (earworm's column toggle in a 180px-tall window); the widget declares its footprint and padded content ends with that room, so while it is mounted a page that exactly filled the content area now scrolls by up to 4.5rem (nothing changes where a page lifts the button with `--ds-report-clearance`). Both are driven in the ui harness and fail against 2026.10.2. Library's missing Members is its own: its held layout never passes `onManageMembers`. Need: mission-command, earworm.
- **The live server's start budget stretches with the host's load.** `tests/support/live_server.py` gave a booting server a flat 60s, and godswood's `test_db_session_commit_ordering` saw one take longer at load 58 on 20 cores. The budget is now 60s times the run queue per core when that exceeds one, so a hang on a quiet host still fails at sixty seconds. Need: godswood.
- **A stamped app's E2E suite runs on atlas with no config of its own.** atlas exports nixpkgs' Playwright browsers as `PLAYWRIGHT_BROWSERS_PATH`, at nixpkgs' revision rather than the app's; when the expected browser is absent there, `playwright.config.ts` launches the headless shell that is present. CI's image is untouched, and pixel baselines remain CI's. Proven on a scratch stamp on atlas: all four of its specs pass on Chromium 141 under `@playwright/test` 1.62.1. Need: godswood.
- **The scaffold E2E spec reads the home page's count in its Detail view,** the only view that shows it since 2026.9.8; a fresh stamp's suite failed one of four specs.
- **The security scans run on atlas, the factory's own and the desktop skeleton's;** only a fork's pull request takes a hosted runner. On atlas gitleaks is the runner's own and Trivy keeps its database on local disk, as master's `security-checks.yaml` does.
- **The kit's lock overrides `devalue` to 5.9.4 and `fast-uri` to 3.1.8,** and the stamped `.gitignore` drops the retired worktree-shim lines.

An app takes this with `copier update` to the release, a regenerated `.template-parity.json`, and `@poodle64/ui` raised to `^2026.10.3`.

## [2026.10.2] - 2026-10-05

### Added

- **A stamped app reaches a model only through the household gateway, by alias.** `backend/tests/test_gateway_models.py` reads the app's Python under `backend/src`, `scripts/` and `tools/` and refuses, outside the one module the new `model_module` answer names (default `llm`): a provider SDK import, a provider model id (`claude-…`, `gpt-…`, `gemini-…`, `o3-…`), a provider key name or endpoint, and a model setting (a name ending `model`, `alias`, `model_id` or `model_name`) defaulted to an alias that is not a household box (`<box>/<workload>`). Pre-commit runs it without the suite's conftest, in under a second. Cadmus, saul, pebblestone, eight and the library each carried this as prose, and pebblestone as a test of its own. Measured against the fleet's main on 03/10/2026: pebblestone names `gpt-4` three times for tiktoken, eight defaults three settings to `goku/*` in `config/sections/llm.py`, and godswood names `gpt-5-*` four times; an app answers `model_module` with `copier update --data model_module=<module>`.
- **The drift gate counts viewport variants, and the count only falls.** A route renders inside the shell's content panel, far narrower than the window beside a sidebar or a second column, so a viewport breakpoint (`hidden lg:table-cell`) judges it against the wrong box. `check-ui-drift.mjs` counts every viewport variant in the app's Svelte (a container variant such as `@lg:` is not counted), banks the count as `viewport-variants:<n>` in `.ui-drift-baseline.json` on its first run, then fails a rise, and fails a fall until `--baseline` banks it. Cadmus banks 95, the count its own check carries; pebblestone 128.

- **The desktop skeleton corrects `flake.nix`'s `pnpmDeps` hash in CI.** A fixed-output hash no lockfile change can update by itself, so every dependency bump arrived with a stale one. `skeletons/desktop/scripts/update-pnpm-deps-hash.sh`, Thoth's script made general (`.#default.pnpmDeps`, inert on a devShell-only flake), forces a real fetch against a wrong hash and reads back the true one; `desktop-ci.yaml`'s new `pnpm-deps-hash` job runs the base branch's copy on a pull request that touches the flake or the pnpm dependencies and pushes the correction to its branch, or verifies when run by hand; the token reaches only the push, never the step that builds the pull request's flake. The stamped `ci.yaml` grants that one job `contents: write`. Proven 03/10/2026 on clones of Thoth and Bragi: both hashes read correct, and a corrupted Thoth hash was reported stale and then restored.

### Changed

- **The drift baseline only shrinks.** `--baseline` drops fixed entries and banks a fall in the viewport count, but no longer banks a fresh finding or a rise: a finding an app must keep is added to the file by hand, where a reviewer sees it. An app with no baseline file banks its backlog with `--baseline` once. Pebblestone held this with a hook of its own, which this replaces.

### Fixed

- **The apt layer reruns when Debian publishes, not only when the base image moves.** Its cache key was its own text and the base digest, so the shared builder served it as built before a Debian fix for as long as upstream left the base unrepublished: godswood's deploy of 05/10/2026 failed Trivy on CVE-2026-103111 (`libpcre2-8-0`, fixed in bookworm-security's `deb12u2`) until the builder was pruned by hand, the third such failure recorded. A `debian-archive` stage ADDs the `InRelease` of bookworm, bookworm-updates and bookworm-security, which BuildKit fetches every build and keys on the bytes; the apt RUN mounts it, so its key moves whenever Debian republishes a suite the base reads, and only then. The RUN compares apt's own fetch with the mounted files and refuses a layer built from an archive other than its key names, which a publish landing mid-build would give; run the build again. `system-packages.txt` installs in the same RUN from the same fetch. Proven 05/10/2026 on atlas, on a scratch render and BuildKit v0.32.2 as the shared builder runs, the base digest unchanged throughout: a warm rebuild re-fetched the three files and hit cache on every layer; with the archive stage re-keyed, the apt layer reran while every frontend, builder and package layer stayed cached (the runtime layers below apt rerun with it, as on any base change); with bytes apt had not fetched, the RUN refused. An app takes it with `copier update` to the release and a regenerated `.template-parity.json`. Need: godswood, via master-orchestrator.
- **`pytest` from an app's root is refused instead of running under the wrong config.** There it finds no config beside it and takes whichever lies above the checkout (master-project's own, for every app under `repos/`), or none, so the suite ran without its asyncio and import modes and its markers. `backend/tests/conftest.py` now raises a usage error naming `backend/pyproject.toml` and saying to run from `backend/`. Godswood, cadmus, mission-command and the library each carried "cd backend first" as prose. A root config that found the backend's would have been a new root entry in every app for a one-line instruction the error now carries.
- **The SPA mount declines every API path, so the router's slash redirect and JSON 404 answer it.** An unmatched `/api/…` already got a JSON 404 rather than the index page; what the mount at `/` still swallowed was Starlette's redirect between a path's two trailing-slash forms, which the router tries only once no route matches. A client calling `/api/items/` against a route declared `/api/items` got a 404 in the browser and a 200 in a test that omitted the slash; `/api` and `/mcp` themselves got the index page. `main.py` mounts the SPA through `_SPAMount`, which matches nothing under the API prefix or `/mcp`. Mission-command carried this as a pitfall.

## [2026.10.1] - 2026-10-01

### Added

- **The desktop skeleton, `skeletons/desktop/`: Thoth and Bragi stamp from one source.** `copier copy --data skeleton=desktop gh:radar-hooves/app-factory <path>` stamps a Tauri 2 + SvelteKit app. `copier.yaml` stays the one config (copier reads a git source's config from its root alone): the new `skeleton` question, asked first and defaulting to `web`, renders `_subdirectory`, and gates the web-only questions. A web app's answers file predates the question, so it renders exactly as before: casefile's answers render 212 files byte-identical to main, and its answers file gains `skeleton: web`. The skeleton owns 23 files and converges them: the frontend's svelte, vite (port from `frontend_port`, HMR on the next), vitest, TypeScript, shadcn and stylelint configs, `app.html`, `+layout.ts`, `utils.ts`, the jsdom harness and its test, the drift and craft lints, `main.rs`, pre-commit, the CI caller, the security scan, ignores, direnv and Renovate. Fourteen of them are the web skeleton's own files through a symlink copier follows, so one fix reaches web and desktop alike; the craft lint's live viewports are the one line that differs by skeleton. A first stamp adds what the app then owns (`package.json`, `Cargo.toml`, `tauri.conf.json`, capabilities, `lib.rs`, a devShell flake, palette, pages); a converge never touches those. `template/` stays where it is: master's parity, converge and fleet tools read that path by name, so it becomes `skeletons/web/` in one move once they read `_subdirectory`. Design and the kit, skeleton and app split: `docs/design/desktop-skeleton.md`. Ruling: the operator, 01/10/2026 (app-factory#1, over handoff 224's "no desktop template until a third desktop app"); need: master-project.
- **`desktop-shell` in `kits/rust`: the traffic lights and the tray guard, which Thoth and Bragi each carried.** `traffic_lights::setup(window, x, header_height)` centres the macOS window buttons in the app's header (a copy in both apps; the kit's returns rather than panicking when there is no `NSWindow`, and takes objc2-foundation's own `NSRect`), and `guard_tray(|| setup_tray(..))` keeps an `Err` or a libappindicator panic from taking the app down. Tested on Linux; the macOS path passes `cargo check` and clippy for `aarch64-apple-darwin` from atlas, and has not run on a Mac. Need: master-project, 01/10/2026.
- **`.github/workflows/desktop-ci.yaml`, the desktop CI as versioned code.** A stamped app's `ci.yaml` calls it `@main`, as every first-party reusable is called, so a change here reaches every desktop app's CI when it merges: fmt, clippy `-D warnings` and the full Rust suite on atlas and huginn inside the app's own devShell (`linux_cargo_args` answers an app whose default features build only on macOS), and the frontend's gates on atlas. A fork PR runs on a GitHub-hosted runner. Need: master-project, 01/10/2026.

### Migrating Thoth to the desktop skeleton

Proven on a scratch copy of Thoth's main, 01/10/2026, on Linux: the frontend's gates, vitest (4 files, 14 tests), the build, and with the kit Rust fmt, clippy `-D warnings` and the suite (676 passed) under `--no-default-features --features vulkan`. Nothing pushed to Thoth; its macOS build is unproven.

- **Stamp at the release tag** with `skeleton=desktop`, `project_name=thoth`, `frontend_port=1422`, `bundle_identifier=com.poodle64.thoth`, `linux_cargo_args=--no-default-features --features vulkan`, `dark_first=true`. It takes 22 owned files, 690 lines out and 540 in; its 224-line CI becomes a 22-line caller, and its `security.yaml` is already the skeleton's.
- **CI moves onto atlas and huginn, inside Thoth's flake,** from GitHub's `ubuntu-22.04` with apt and `macos-15`. `test-linux-build-scripts.sh` and `desktop-file-validate` move into a workflow file of Thoth's own; if huginn's whisper.cpp build wants `GGML_NATIVE=OFF` and `-march=armv8-a` as the hosted runner did, Thoth's darwin devShell sets them.
- **The shared `tsconfig.json` turns on `noUncheckedIndexedAccess`:** svelte-check reports 34 errors, each an index read to guard. The shared stylelint config: `stylelint --fix` clears 63 of 69, leaving 3 class names, 2 deprecated keywords and 1 keyframes name.
- **Thoth-only ignores move out of the owned `.gitignore`** into a `.gitignore` inside each directory (`models/`, `docs/product/`, `docs/research/`, `docs/deployment/`, the private `docs/branding/` notes).
- **Rust takes `desktop-shell` at the release tag** (and a `"desktop-shell-0.1.0"` entry in `flake.nix`'s `outputHashes`): `traffic_lights.rs` goes, and the tray `catch_unwind` becomes `desktop_shell::guard_tray(|| tray::setup_tray(app))`.

### Migrating Bragi to the desktop skeleton

Proven on a scratch copy of Bragi's main, 01/10/2026, on Linux: svelte-check, the drift and craft lints, vitest, the build, and with the kit Rust fmt, clippy `-D warnings` and the suite (384 passed). Nothing pushed to Bragi; its macOS build is unproven.

- **Stamp at the release tag** with `skeleton=desktop`, `project_name=bragi`, `frontend_port=1420`, `bundle_identifier` its current identifier, `dark_first=true`. It takes 23 owned files, 552 lines out and 604 in; `security.yaml` becomes the inline gitleaks and Trivy scan, since a skeleton file cannot call master-project's private reusable.
- **Delete `vite.config.js`:** Vite prefers it over the skeleton's `vite.config.ts`, which would otherwise never load. The E2E bridge import leaves `+layout.ts` for a new `src/hooks.client.ts` of Bragi's own.
- **The shared jsdom harness fixes Bragi's own test run:** at four workers its main exits 1 on three unhandled `document is not defined` errors (the bits-ui scroll-lock timer); converged, 51 files and 486 tests pass clean.
- **The shared stylelint config:** `stylelint --fix` clears 284 of 360, leaving 54 multi-declaration single-line blocks, 19 `no-invalid-position-declaration`, 2 class names and 1 keyframes name. `tsconfig.json` changes nothing Bragi's already enforced.
- **The owned `.gitignore` ignores the master governance symlinks** Bragi tracks (`.claude/commands/master`, `.claude/skills`, `docs/master`), as Thoth already does: `git rm --cached` them.
- **Rust takes `desktop-shell` at the release tag** (and its `outputHashes` entry): `traffic_lights.rs` goes, the main window and the MiniPlayer call `desktop_shell::traffic_lights::setup`, and the tray block becomes `desktop_shell::guard_tray(|| tray::setup_tray(app.handle()))`.

## [2026.10.0] - 2026-10-01

### Added

- **`kits/typescript`, the TypeScript kit: radar-hooves/design-system folded in with its history.** `@poodle64/design-tokens`, `@poodle64/ui`, `@poodle64/librarian` and the private console, as their own pnpm workspace with its own lock. The npm names are unchanged, so every consumer's install still works. `kit-typescript.yaml` runs the kit's CI on a pull request touching it, and `publish-kit-typescript.yaml` publishes each package whose version on main npm does not have yet, by npm trusted publishing, now with provenance; each package's `repository` names this repo. A package release is a version bump, never a tag: copier stamps an app's `_commit` with `git describe --tags`, so the per-package tags design-system brought in made a render record `ui-v2026.9.22-…` where a factory release belongs. They are gone from this repo and stay in design-system's archive; `npm view <package>@<version> gitHead` names a version's commit. Need: master-project, 30/09/2026. The per-repo tooling the old root carried (its `.claude/`, workflows, pre-commit, Renovate and direnv files) is gone, covered by this repo's own. Ruling: the operator, 28/09/2026 (master-project#233); need: master-project, app-factory#1.

- **`app-slices`, a Python kit at `kits/python/app-slices`, and `@poodle64/ui/settings`: the first shared slice an app mounts rather than stamps (kits programme step 1).** The runtime settings slice moves in whole. `app_slices.settings` holds the declarations, the two tables, the service and a router factory; `app_slices.db` holds the one MetaData a kit's tables and the app's share, so a foreign key between them resolves and Alembic's autogenerate sees both. `@poodle64/ui/settings` holds the page (`SettingsPage`) and its dot-path helpers. An app uses the three hooks the operator ruled and no fourth: it MOUNTS the slice (`api/main.py` includes `settings.router(...)`, `db/registry.py` imports its models, the settings route renders `<SettingsPage />`), CONFIGURES it through that router's arguments (`session`, `actor`, the `read` and `write` gates, and `domains`, the package whose `<domain>/settings.py` it imports), and ADDS its own settings in `api/<domain>/settings.py`. A refused request answers in the household body, `{"error", "message"}`, with 404 or 422. Two concurrent changes to one key take turns on a transaction-scoped advisory lock, so the append-only trail records the value each change actually replaced; before, both could record the same old value. The kit's suite runs on a throwaway Postgres; the app-level test of the mount renders for the self-test only, and `test_workspace_scoping.py` classifies a kit's models beside the app's, since they map through their own registry. Every stamped app owes 11 fewer files: measured on a scratch copy of cadmus, its parity manifest goes from 164 owed files to 153, with `db/base.py` and the settings route changed and nothing newly owed. Ruling: the operator, 28/09/2026 (app-factory#1); need: master-project, 01/10/2026.

### Changed

- **The settings slice is mounted from `app-slices` rather than stamped; `db/base.py`'s `Base` adopts the kit's MetaData.** An app on 2026.9.51 or later migrates like this (done on a scratch copy of cadmus, 01/10/2026):
  1. Converge onto this release (`converge-to-template.py --apply`). It takes `db/base.py` and the one-line settings route, and leaves the retired files for step 4.
  2. In `backend/pyproject.toml`, declare `"app-slices>=2026.10.0"` and pin it to the household index under `[tool.uv.sources]`, beside `agent-common`; then `uv lock`.
  3. Merge the two shape-gated files by hand. In `api/main.py`, drop the `settings_router` import and include; import `settings` from `app_slices`, `api` from the app's package, `get_current_user` from `api/users/dependencies.py` and `get_session` from `db/session.py`; include `settings.router(domains=api, session=get_session, actor=get_current_user, read=module_dependency("admin"), write=module_dependency("admin", write=True))` at prefix `/settings`. In `db/registry.py`, import `SettingChange` and `SettingOverride` from `app_slices.settings.models`; their `WORKSPACE_EXEMPT` entries stay.
  4. Delete `backend/src/<package>/api/settings/`, `backend/tests/test_settings_api.py` and `frontend/src/lib/settings/`.
  5. Repoint the app's own imports. `declare_setting`, `SettingType` and `list_gateway_models` come from `app_slices.settings`; `from <package>.api.settings import service as settings_service` becomes `from app_slices.settings import service as settings_service`, so every call site stays as it is. Code that caught `NotFoundError` or `ValidationError` from the service catches `UndeclaredSetting` or `RefusedValue`. Then `ruff check --fix` for the import order.
  6. In the frontend, raise `@poodle64/ui` to `^2026.10.0`. An app whose settings page lives at another path (a route group) makes that page the factory's route: `<SettingsPage />` from `@poodle64/ui/settings`, handed the app's own `redirectToAuthentik` as `onunauthorized`.
  7. Nothing else changes in the database. The tables and their seeded migration are unchanged, and `alembic check` finds nothing to add for them.

  An app that has not taken the settings slice yet takes it from the kit directly: steps 1 to 3 and 6, plus the seeded `add_settings_tables` migration with its `down_revision` repointed at the app's own head, as for any seeded migration.
- **The factory self-test proves every Python kit and `@poodle64/ui` from the checkout.** Each kit's own lint, types and suite run; the scratch render takes every Python kit editable and `@poodle64/ui` packed from this checkout, then runs svelte-check, so a stamp pinning an unreleased kit version is proven before it merges. A change under `kits/typescript/packages/ui` now triggers it.
- **A stamped `DESIGN.md` names the token package's source as `kits/typescript` in this repo, on public npm,** not GitHub Packages and design-system.

## [2026.9.58] - 2026-09-30

### Added

- **`LibraryAgent` in `agent-common`: the library's Milton behind the one `Agent` interface.** `library_agent.LibraryAgent(url, collections, token, preamble, timeout_seconds)` goes through api-clients' typed `library` client, `AskStreamClient` for the stream and `CallerApi` for the rest, never raw HTTP. `ask` yields every frame the library sends as it arrives, unaltered: Claude Code's stream-json events plus `citations`, `suggestions`, `library_error` and `queued`. A refused request, a lost connection or silence past the idle timeout ends the turn with one `library_error` frame, as a local persona's failed spawn does, and closing the iterator closes the stream, which is how a turn stops. `read` returns turns with their citations and `forget` deletes at the library, idempotently. A room's preamble rides in the question as `{preamble}\n\n{question}`, and `read` takes it back off by exact prefix. A library room's answer mark (`mark`) and cited document (`document`, absent outside the room's collections) sit on `LibraryAgent` alone; their routes are the slice's, in step 4. The kit takes a token provider, awaited per call, and never vends or reads a credential. Tested over recorded bytes: the real CLI's stream between the library's own frames, and a conversation body captured from the library's route. Need: radar-hooves/cadmus (Nightjar), 30/09/2026.

### Changed

- **A stamped backend declares `library>=2026.9.62` and pins it to the household index,** because `agent-common` now depends on it and under the explicit index a transitive-only private name resolves nowhere. The root uv workspace gains the same explicit index and pins for the kit's own lock. Proven by the self-test's scratch render: a stamp resolves `agent-common` and `library` off the household index, and with the kit repointed at the checkout its suites pass. Need: radar-hooves/cadmus (Nightjar), 30/09/2026.
- **`Agent.ask` is typed as the async generator both agents already are,** so a worker stops a turn by closing it: the local CLI is killed, the library's stream closed. Need: radar-hooves/cadmus (Nightjar), 30/09/2026.

## [2026.9.57] - 2026-09-30

### Added

- **`agent-common`, a Python kit at `kits/python/agent-common`: the household's Claude Code agent, imported rather than stamped.** `cli` is the one driver (argv, the scratch-built environment, a spawn in its own process group, the idle-timeout read loop, the concurrent stderr tail and its scrub, the process-group kill, stream-json stdin frames), `persona` loads a persona directory and seeds its writable home, `transcript` reads a session back as turns and forgets it (the library's `api/librarian/conversation.py`, less its citations and attachments), `agent` is the `Agent` interface a chat asks through (`ask`, `read`, `forget`) with `LocalAgent` its first implementation, and `sse` the frame. Standard library only, typed, with its own suite. A uv workspace at the repo root holds it; `.github/workflows/publish-kit-python.yaml` publishes it to the household index at each release tag's version through the shared `publish-wheels` reusable, and the factory self-test runs its lint, types and suite, then resolves it from the checkout for the scratch render. `LibraryAgent`, the library's Milton behind the same interface, is the next step and is not built (`docs/design/agent-console.md` §Convergence, step 2). Need: radar-hooves/cadmus (Nightjar), 30/09/2026.

### Changed

- **The agent slice drives Claude Code through `agent-common`; a stamped app depends on `agent-common>=2026.9.57` off the household index.** `api/agent/session.py` is gone; the chat asks a `LocalAgent`, the jobs slice spawns, reads, frames and kills through the kit's `cli`, `api/agent/persona.py` is only the kit's loader bound to `config/personas/`, `data/agent-homes/` and `NotFoundError`, and `AgentSettings.driver()` hands the kit this deployment's knobs: 460 fewer stamped lines in every app. Behaviour is unchanged but for what the job path already had: a chat's CLI now runs in its own process group, so a closed stream also ends whatever it spawned, its stderr is drained beside stdout, so a chatty CLI cannot stall a turn, and a CLI that cannot start is an error frame rather than a broken stream. The persona seeding race test moves into the kit with the code. Need: radar-hooves/cadmus (Nightjar), 30/09/2026.

### Fixed

- **`test_a_second_worker_process_watches_messages_stops_and_resumes_a_job` no longer races its own hanging job's idle timeout.** It starts a hanging job under the shared fixture's 10s wall-clock timeout, then boots a real second `uvicorn` subprocess (`_second_worker` allows up to 60s) before posting the stop that's meant to end the hang; on a loaded runner the boot alone can eat past 10s, so the hang's own timeout fires first and settles it `failed` before the stop ever reaches the row -- `request_stop`'s `status == RUNNING` filter correctly finds nothing to flag at that point, since the run genuinely ended on its own account, not by being stopped. The hanging job's own timeout is now widened to 120s for this one test, well past any plausible boot time, so the test only ever exercises the any-worker stop/message/resume behaviour it names. A new, deterministic test forces the same row-lock ordering directly (no CLI, subprocess or timing involved) and pins the correct behaviour either side of it: a stop that loses that race to the run's own settle -- completion or timeout alike -- is a no-op, exactly as it already is for a job the caller knows has finished (`test_a_stop_that_loses_the_row_lock_race_to_the_runs_own_settle_is_a_no_op`). Need: radar-hooves/cadmus (Nightjar), 30/09/2026.

## [2026.9.56] - 2026-09-30

### Fixed

- **`api/agent/lessons.py` type-checks against the fleet's SQLAlchemy.** `_pending()`'s `list(rows)` failed `mypy` under SQLAlchemy 2.0.50: `Session.execute(...).all()` returns `Sequence[Row[tuple[...]]]`, and mypy does not accept a `Row[T]` where a plain `T` is expected. `.tuples().all()` asks SQLAlchemy's own `Result` for the untyped-`Row`-free view its stubs already model correctly, so the `list()` call now matches the declared return type with no `type: ignore` or `Any` cast. Both apps that hit this (godswood, converging onto 2026.9.54; cadmus, converging onto 2026.9.55) banked it in their own `mypy-baseline.txt` and can drop the entry once they converge past this release. Need: app-factory#8.

## [2026.9.55] - 2026-09-30

### Fixed

- **The settings page shows every setting's value.** `<SchemaForm>` reads a `.` in a property name as a path, and settings keys are dotted, so every field rendered blank or off while the API held the right values. The page nests the flat document by dot path and gives the form a layout of one group per domain (`$lib/settings/nest`), so each change still reports its dotted key as `change.path`; the API stays flat for its machine readers. `nest.svelte.test.ts` mounts the real `<SchemaForm>` and checks a nested switch and number show their values. Found converging cadmus (radar-hooves/design-system#1), 30/09/2026.

## [2026.9.54] - 2026-09-30

### Added

- **The agent-jobs slice gains a standard report of a job's cited lessons to core-memory.** A persona names the belief ids it followed under the reserved `lessons_used` answer key (its own `json_schema` must declare the property, or `additionalProperties: False` refuses it silently — `lessons.declare_lessons_used()`), snapshotted at filing time; once a person accepts or corrects a job's result, the app makes one call, `lessons.report_outcome(db, job_id, ..., result="confirm" | "contradict")` — a plain insert, atomic with the app's own commit, never a network call. `retry_unsettled`, run from `jobs.supervise()`'s existing sweep, is the only thing that ever calls core-memory, one lease per row so two callers never both tell it the same thing, and one fixed-key alert (`agent-lessons:failing`) so a refusal, an unrecognised fault or a misconfigured credential reaches the operator rather than a log line. `AgentSettings.core_memory_url`/`core_memory_credential`, both empty by default, opt a deployment in. Raised from godswood#840. Design: `docs/design/agent-lessons.md`.
- **`make_user`, a conftest fixture that makes a real `users` row and returns its id, which an app can replace.** It goes through the users slice's own `upsert_from_identity`, and it is defined before conftest adopts `tests/app_fixtures.py`, so an app whose users differ from the factory's defines its own `make_user` there and that one wins. The settings tests take their users from it, and the fanned-out first-write test signs its user in first, so that race is the setting's alone. Need: godswood, whose users have not yet taken the factory's reshape, 30/09/2026.

## [2026.9.53] - 2026-09-30

### Changed

- **An app's CI runs on the runners it deploys from.** `runner_labels` reached only the deploy job, so an app answering another host's runners still had its python, frontend, security and canonical-shape checks asked of atlas's. All four callers now pass it; an app that answers nothing runs where it did. For pebblestone, which answers titan's runners.

### Fixed

- **The settings slice stands on its own: an app that deleted the scaffold's `api/example/` converges green.** `api/settings/registry.py` imported the example domain by name; it now imports every `api/<domain>/settings.py` it finds, so adding or deleting a domain never edits it. `tests/test_settings_api.py` asserted on the example's two declarations; each test now runs against a fresh registry holding two settings of its own. Need: godswood (app-factory#5), 30/09/2026.

## [2026.9.52] - 2026-09-30

### Fixed

- **A fresh stamp's settings slice type-checks clean, and listing a gateway's models needs no `openai` package.** 2026.9.51 failed an app's `mypy src` with 9 errors: the override and history columns were typed `object`, three dicts were bare, and `api/settings/gateway_models.py` imported `openai`, which no stamp ships. The columns carry the value union, and the model list is the OpenAI-compatible `GET {base_url}/models` over httpx. Reported by godswood.

## [2026.9.51] - 2026-09-29

### Added

- **The `settings` slice: an app declares a runtime setting where the code that uses it already lives, and its operator sees and changes it on a page with no per-app frontend code.** `declare_setting` (`api/settings/declare.py`) takes a typed default, bounds or a closed choice set, and — for the commonest kind, a `model_alias` — a zero-arg callable the app wires to its own gateway's `GET /v1/models`; the closed `SettingType` enum and a small denylist (`secret`, `token`, `credential`, `mailbox`, `recipient`, `email`, `phone`, …) refuse a forbidden shape at declaration, not by convention. `api/settings/registry.py` imports every module that declares one, exactly `db/registry.py`'s own shape. The operator's override lives in `setting_overrides` (one row per overridden key), read fresh on every call with no cache — five gunicorn workers and an in-worker scheduler see a write with no restart — and every change is appended to `setting_changes`, never rewritten, for pebblestone's ISO 9001 7.5.3 need. Gated by the identical `module_dependency("admin")` the admin router already uses. `GET /api/settings/` returns a JSON Schema, the effective values and their defaults, with no UI Schema and no separately-carried "overridden" set alongside them — `@poodle64/ui/schema-form`'s own dispatch table (`boolean → switch`, bounded `integer`/`number` → `number`, a closed string set → `select`) renders the whole page from the schema alone, and the frontend derives which keys are overridden from `value`/`defaults`. A `model_alias` setting degrades rather than refuses when its gateway is unreachable, its own `list_gateway_models` call cached for five seconds (success or failure) so the several settings on one gateway a page load or a write checks cost at most one real round trip rather than one per setting, and an app's `narrow` rule (a data-tier or privacy filter) governs what the page OFFERS as well as what it accepts, so a narrowed setting never displays a choice it would then refuse. Two concurrent first writes to the same key both succeed — `set_value` upserts with `INSERT … ON CONFLICT`, `api/alerts/service.py`'s own idiom, rather than crashing the loser with an uncaught `IntegrityError`. The example domain declares two (a toggle, a bounds-checked integer) as a copyable shape and this slice's own test fixture; `AppShell`'s `settingsHref` and `AppIdentity`'s `onAccountSettings`, unset since 2026.9.10 for lack of a destination, now point at it. Design: `docs/design/settings.md`.

## [2026.9.50] - 2026-09-29

### Fixed

- **A write route's database session now commits before its response is sent, instead of after.** `db/session.py`'s `get_session` yields and commits after `yield` — an ordinary FastAPI dependency with `yield` — but FastAPI's default scope for one ("request") runs that commit code AFTER the response has already gone out, so a client's very next request could miss a row its own previous response had just returned as created, and a failed commit had nobody left to hand the error to (it could no longer become the response). Every `Depends(get_session)` call site (`deps.py`, `api/users/dependencies.py`, `api/workspaces/dependencies.py`) now declares `scope="function"`, which FastAPI runs before the response is built instead, inside the same exception handling that turns a raised commit into the error response. Proven with a real second `uvicorn` process — an in-process test client cannot show the defect, because it awaits the whole ASGI call, exit stacks included, before it ever builds a response (`test_db_session_commit_ordering.py`). Surfaced by cadmus's Graph slice e2e seed, which hit 404s on rows its own previous response had just returned and worked around it with a retry loop.

## [2026.9.49] - 2026-09-29

### Added

- **`runner_labels` (JSON array of GitHub Actions runner labels, default `["self-hosted", "atlas"]`) decides where the deploy job's build/push/smoke/watchtower step runs**, reaching `docker-image-simple.yaml`'s own `runner` input — previously unset, so every app built on atlas regardless. Default matches what every existing app already gets, so answering nothing changes no app's rendered `deploy.yaml` (pebblestone, which builds on titan's runner). The `python-ci`/`frontend-ci` check jobs are unaffected: they call master's own reusables, and `frontend-ci.yaml` there has no runner input to pass one to yet.
- **An app that owns its root layout still gets the alert bell and the design system's display face, without hand-editing that layout.** `frontend/src/lib/alerts/admin-alert-bell.svelte` (the admin gate around `@poodle64/ui/alerts`' `AlertBell`) and `frontend/src/lib/fonts.ts` (the three `@fontsource-variable` faces `@poodle64/design-tokens` names) are new factory-owned files the stock `+layout.svelte` now imports instead of inlining; an app with its own root layout (cadmus, earworm, pebblestone) imports either with one line instead of reimplementing the gate or guessing which faces to load (`docs/design/alerts.md` §Adoption).

### Fixed

- `config/sections/agent.py`, `config/sections/database.py` and `config/vend.py` now ship ruff-format clean at the app's 120-character line for any project name, not only a short one — each carried one call that only fit on one line at some lengths; a magic trailing comma forces the same wrapping regardless. Cadmus's and earworm's re-stamp caught `agent.py`; the other two were latent until this change's own verification render (a longer throwaway name) caught them too.
- Migration `6278d62d47c2` (agent jobs) is ruff-format clean at 120 characters (pebblestone).
- `template/frontend/package.json.jinja` no longer declares `eslint-plugin-tailwindcss` (removed from `eslint.config.js` itself, master-project#309), `isomorphic-dompurify`, `marked` or `shiki` — no factory-owned file imports any of the four, so every app carried a dead dependency master's parity check would never flag (pebblestone). The three `@fontsource-variable` packages stay declared: they are genuinely imported, now via `fonts.ts`.
- The re-stamp documentation now says what `copier update --data key=value` is for: hand-editing an answer in `.copier-answers.yml` first leaves both the old and new render on the same value, so a file whose only change is that answer keeps its old text while the answers file claims the new one (casefile's first Deploy called a dead port this way).

### Changed

- `deploy.yaml`'s `checked` dedup job (skip a check that already passed on identical content elsewhere) is dropped. `python-ci.yaml`/`frontend-ci.yaml` trigger on neither a push nor a PR — only `workflow_dispatch` or the deploy call itself — so "already passed on a branch" needs a deliberate manual run first and rarely holds; the job cost a composite action, a git fetch and a regex glob match on every single deploy for a saving that mostly never fires. `python-ci` and `frontend-ci` now always run.
- Trimmed `deploy.yaml`'s header and `image-smoke.sh`'s header to what they do now; both carried a ruling citation and issue numbers restating why, which git history already holds.

## [2026.9.48] - 2026-09-29

### Fixed

- A job's stdio MCP server may be told where its identity key lives: a `_FILE`/`_PATH` env variable whose value is an absolute path is a location, not a credential, so `PORTCULLIS_KEY_FILE` no longer refuses the job. A literal value under such a name is still refused (godswood#839).

## [2026.9.47] - 2026-09-29

### Fixed

- **The factory's own self-test workflow (`factory-selftest.yaml`, added in 2026.9.46) now runs green on GitHub Actions rather than only in local simulation.** Two bugs, both same-day and both confined to this repo's own CI — `template/` is unchanged, so nothing here reaches a stamped app. `UV_FROZEN=1` and `pnpm install --frozen-lockfile` both assumed a committed lockfile; `template/` ships neither (every app generates its own on first setup), so a fresh scratch render had nothing to freeze against and failed before a single test ran. Rendering into an absolute sibling path also broke `pnpm/action-setup`'s `package_json_file` resolution ("no pnpm version specified" against a file that had one); the scratch app now renders into a workspace-relative subdirectory, matching how `frontend-ci.yaml`'s reusable already passes that input. Verified on a real run (`gh run watch`, not assumed from a green checkmark): 225 backend tests and 8 frontend files / 76 tests, both passing.

## [2026.9.46] - 2026-09-29

### Added

- **An app never carries a test of code it does not own, and a commit editing a file the factory owns is refused.** Raised from godswood (#839): the factory stamps ~40 of its own test files into every app, apps' own commits had touched 16-31 of them each, and a godswood lane spent 20+ minutes rewriting the stamped `tests/test_agent_jobs_api.py` for a boot-time assumption a copier update would have erased anyway.

  `copier.yaml` gains a hidden `factory_selftest` flag (`when: false`, `default: false` — never asked, never persisted to a real app's `.copier-answers.yml`, exactly like `package_name`/`project_title`) gating a new `_exclude` block on the ~20 `backend/tests/test_*.py` and `frontend/**/*.test.ts` files whose sole subject is a factory-owned module (auth, rate limiting, the admin/agent/feedback APIs, vend, the mcp mount). A real stamp never receives them; `.github/workflows/factory-selftest.yaml`, this repo's own CI, renders a scratch app with the flag set on every `template/`, `copier.yaml` or `variants.yaml` change and runs the rendered app's own backend and frontend suites there — proven on this commit: 225 backend tests passing against the scratch render (180 of them the excluded factory tests) versus 28 in an ordinary render. Left untouched: test infrastructure every app's own tests still need to run (`conftest.py`, `app_fixtures.py`, `support/`, `vitest.config.ts`, the e2e `global-setup`/`api.ts` helpers), the two already-sanctioned scaffold tests (`test_example.py`, `example.spec.ts`), the tenancy tests (`test_workspaces_api.py`, sanctioned; `test_workspace_scoping.py`, a security-relevant core invariant), and the two jsdom-harness self-tests (`setup.test.ts`, `app-forms.test.ts`) — none of them are a test of one specific factory module, and excluding any would strip the app of a check its own tests, or its own local diagnosis, still depends on.

  `template/.pre-commit-config.yaml.jinja` gains a `template-parity` hook running `check-template-parity.py check .` (reached through the `.claude/skills` symlink `/master:setup-symlinks` gives every repo under master-project, exactly as `check-canonical-shape.py` already is) on every commit — a mechanical fence for every remaining factory-owned file, tests included, derived every run from the factory's own file list (`stamped_files()`'s `git ls-files template/`) rather than a list hand-kept in this repo. Proven on a scratch render: editing a stamped factory module reports `TEMPLATE PARITY FAILED` naming the file and exits 1; an unedited render reports `212/212` and exits 0. The gate passes through a genuine copier update because that operation re-renders the owed files and regenerates `.template-parity.json` in the same motion (`converge-to-template.py --apply`, or a plain `copier update` followed by `check-template-parity.py --generate .`); a plain `copier update` that skips the regenerate step is the one case that can still show stale drift, unchanged from before this change.

  An existing app's next `copier update` does NOT delete the now-excluded test files: `_exclude` stops the new render shipping them but removes nothing already in the app (corrected 12/10/2026; the first version of this paragraph claimed a delete that never happened, in casefile or a scratch update). Since 2026.10.24 a migration deletes them, edits and all.

  Audited NEED 3 (a factory test's assumption — boot time, ports — should be app config, never an app edit to the factory's own test): no current hardcode was found. `AgentSettings.timeout_seconds` is already a Settings field apps override by env, and `.github/image-smoke.sh`'s 60 s total boot wait is already `_skip_if_exists`, sanctioned per-app. The specific `test_agent_jobs_api.py` assumption godswood hit is not reproducible against this commit's factory copy; whatever godswood tuned locally is erased by its next update regardless, per the deletion above.

## [2026.9.45] - 2026-09-29

### Fixed

- **A job answers its prompt and ends.** Under `--input-format stream-json` the real CLI (2.1.283) ignores a prompt on the command line and stays alive after a `result` for as long as stdin is open, so every job since 2026.9.37 answered nothing and was failed by its idle timeout. The prompt and every message are now frames on stdin, `--replay-user-messages` echoes each as the turn that consumes it starts, and stdin closes once every frame written has been answered. The echo also puts both sides of the conversation in the log, in order, for a watcher opening the job later.
- **A worker boots with no database.** `main.py`'s lifespan no longer awaits the orphan sweep: every worker runs `jobs.supervise()` as a background task, which logs and retries a failed sweep. The image smoke gate, which boots gunicorn with no database, passes again (casefile Deploy run 36518487370).
- **A sweep fails only a job whose process is gone.** It previously failed every `running` job at each worker's boot, a sibling worker's live one included, whenever gunicorn recycled a worker. The running process now keeps a heartbeat on the row, and a sweep, at boot and every 60 s, fails only a job whose heartbeat is stale.
- **A run settles truthfully whatever its CLI or the database does.** A CLI that exits without answering every frame it was given fails, naming how many it answered; a message the running process took as its CLI died is put back and resumed; a database blip under the control loop is retried; the heartbeat is its own task, so a slow stdin write never makes a live run look dead. Found by two fresh-context reviews before release.
- **A stdio MCP server's credential is refused too.** `start(mcp_config=...)` refuses a credential-shaped `env` name as it refuses a credential-shaped header; the server vends its own.
- **Test prose states what each test proves.** `test_agent_jobs_api.py` no longer narrates earlier forms of the slice, which the estate's history gate refuses on an app's re-stamp (mission-command).

### Added

- **Agent jobs work from any worker process.** Watching, messaging and stopping all act through the job row, so a request lands correctly on whichever of a deployment's workers the proxy picks: `watch` reads the event log forward until no live process runs the job, `message` queues for the running process (or resumes the job where it lands), `stop` flags the row. Proven by a test that boots a real second uvicorn worker beside the suite's own. Migration `082172624b6d` adds `run_id`, `heartbeat_at`, `stop_requested`, `pending_messages` and `model` to `agent_jobs`. `jobs.stop()` takes the session factory and workspace.
- **The starter names a job's model.** `jobs.start(model=...)` is `--model` on every run, a resume from any worker included.
- **`app_hooks.agent_event(persona, event)`** rewrites or drops each event before a job keeps it or a chat forwards it; `job.error` and `job.structured_output` are read off what it returns, and the CLI's stderr tail is stripped of bearer tokens and URL query strings first.
- **`app_hooks.agent_job_settled(outcome)`** is called with each settled run's `JobOutcome`, a resumed one included, in whichever worker settled it — how an app takes a job's answer back without polling the row.
- **Bounded job storage.** Jobs ask for no token deltas; an image's or document's bytes are emptied from the log, keeping the `tool_use` naming its file and its dimensions; `jobs.cleanup()` also removes the CLI's own transcript and per-session artefacts for that job from the persona's shared home.
- **`jobs.new_job_id()` and `jobs.job_dir()`** let a starter name a seeded file by absolute path in the job's prompt before the job exists; `start(job_id=...)` takes the id.
- **The gateway key is vended.** `AgentSettings.gateway_key` resolves from the broker (`<app>-gateway`, field `value`, or the name in `gateway_key_credential`) while `gateway_url` is set; with a URL set, the child reaches the gateway only, never the direct OAuth path.

Consumer: godswood's Fat Controller reader (radar-hooves/godswood#839). Adopting it: take the `api/agent/` slice, `main.py`, `config/vend.py`, `config/sections/agent.py`, the tests and the migration (repoint `down_revision` at the app's own head), and regenerate `.template-parity.json`. An app that starts long jobs sets `GUNICORN_MAX_REQUESTS=0`.

## [2026.9.44] - 2026-09-29

### Added

- **Alerts: a machine tells the operator something, and he sees it in a bell in the app's top bar rather than on his phone.** A producer raises an alert under a stable `key` through the new `alerts` tool on `/mcp`, which uses the Authentik bearer and `config/actors.yaml` allow-list every machine caller already uses. A single stateless `tools/call` is the whole contract, so n8n needs no handshake. The app's own jobs call `api/alerts/service.raise_alert` in-process instead. Raising a key again updates that alert in place and makes it unread, so a recurring condition never stacks. `clear` withdraws an alert once its condition has passed. The bell is `@poodle64/ui/alerts` (`AlertBell`, new in 2026.9.21, now the `@poodle64/ui` floor), the same kind of layout-mounted machinery as `ReportWidget`. The layout mounts it in the `actions` slot for callers holding `admin`, and it shows the unread count. Opening an alert marks it read and follows its `link`, an app path or http(s) URL validated at the raise. Dismissing an alert deletes it. The bell renders nothing while no alert is open, so an app with no producer shows nothing. `/api/alerts` has three routes, gated `admin` to read and `admin:write` to act. It is backed by one `alerts` table (migration `64bff75fdf44`), exempt from workspace scoping because a producer names no workspace. `docs/design/alerts.md` carries the shape and what was rejected, an ntfy subscriber among them. `schema.d.ts` is regenerated, which also picks up the agent-jobs routes 2026.9.37 never added to it. Consumer: radar-hooves/cadmus (Nightjar), for its OSINT scan's per-run report, per the operator's 29/09/2026 ask that alerts live in the app and ntfy be kept for what must interrupt.

## [2026.9.43] - 2026-09-29

### Fixed

- **A verification review of v2026.9.38/.39 confirmed five of the earlier fixes and found three genuine gaps, all closed here.** `jobs.authorize()` checked `workspace_id` only; the URL's own `{persona}` segment was never checked against the job's own `persona` column, so a member holding just `agent-milton` could reach a `fat_controller` job in the SAME workspace by naming `milton` in the URL and the job's own id. All three job routes now pass `persona` through, and `jobs.cleanup()` takes it too.
- **`_is_partial()`'s persistence gate was keyed on a guess (`message.stop_reason`) rather than the real CLI.** Driving the actual, installed `claude` 2.1.283 with this slice's own `build_argv` flags showed token deltas arrive as their own top-level `type: "stream_event"` (wrapping the raw Anthropic streaming sub-events), and that EVERY `assistant` frame carries `stop_reason: null`, settled or not — so the old gate persisted every delta (storage stayed unbounded) AND dropped every assistant frame from a finished job's own replay, breaking the one thing a caller opens a finished job to read. `_is_partial()` now keys on `type == "stream_event"` alone; `fake_agent_cli.py`'s fixtures now match what was actually measured.
- **`start(mcp_config=...)` wrote a literal bearer to `job_dir/.mcp.json` and to `AgentJob.mcp_config`, unencrypted, for as long as the job existed.** `_refuse_literal_mcp_credentials()` now refuses a credential-shaped header (`Authorization`, `X-Api-Key`, ...) set directly, requiring a `headersHelper` command instead — the same contract a persona's own `.mcp.json` already holds its `headersHelper` to: a command is a recipe, never a secret, so it is fine to persist and rewrite on every resume.
- The stderr-drain task's own exception handling let an unrelated read error (not a timeout, not this run's own cancellation) propagate straight out of `_run()`'s finally block, skipping `_finish()`/`_bus.close()` entirely and stranding the job at `running` forever. It now re-raises only this run's own cancellation and treats every other exception as an empty tail, never skipping the finish.
- **Two committed syntax errors** (`except A, B:`, missing the parentheses Python 3 requires around a multi-exception tuple) are fixed. One was this session's own mistake; the other was `ruff format` 0.16.9's own measured bug — reproduced in total isolation — which strips required parens from a bare `except (A, B):` with no `as` binding. Every stamped app running `ruff format` (not just `--check`) on this file was at risk of the same silent corruption; `except (BrokenPipeError, ConnectionResetError) as _exc:` (an unused, underscore-prefixed binding) is what stops the formatter reaching for that transform.
- Confirmed via `git log` that neither library (`v2026.9.4`) nor pebblestone (`v2026.9.32`) has taken a copier update past `v2026.9.36`, so amending migration `6278d62d47c2` in place remains sound — moot this round regardless, since none of the above needed a schema change.

## [2026.9.42] - 2026-09-29

### Fixed

- **The nightly browser suite's workspace test passes on a clean run.** Its body retracts the seat it granted, and `retractStraySeats()` in `afterEach` then asked to retract the same seat again; the backend's 404, fatal since `ok()` began checking every response, failed the test in every app every night. The helper now retracts only a seat the suite identity still holds. Found by master-project's attended session from casefile's nightly run (handoff 230).

## [2026.9.41] - 2026-09-29

### Fixed

- **Deploy started at all.** `docker-image-simple.yaml` asks for `packages: write`, and 2026.9.40's deploy job granted `packages: read`, so GitHub refused every Deploy run at startup (casefile's first, 29/09/2026). The job grants write, as library's and portcullis's callers already do.

## [2026.9.40] - 2026-09-29

### Changed

- **Deploy is the golden image build again: CI builds and pushes, Watchtower pulls.** `deploy.yaml`'s go-live runs the checks once, then master-project's `docker-image-simple.yaml`: Trivy, `.github/image-smoke.sh`, a push of `<registry>/<owner>/<app>:<commit>` and `:latest`, then a call asking Watchtower to pull it now. No host build, no `<app>:live`, no `app-deploy`. Three new copier questions with no factory default, like `private_index_name`: `registry_host`, `registry_credential_file`, `watchtower_url`. `security.yaml` drops its weekly `<app>:live` scan; every push is Trivy-gated. Per the operator's 29/09/2026 ruling that every app deploys the one ordinary way (master-project#233); asked for by master-project's attended session.

## [2026.9.39] - 2026-09-29

### Fixed

- **A `ruff format` nit in router.py's `send_message` call, caught by a clean re-stamp-and-verify of 2026.9.38 rather than trusting the incrementally-patched scratch copy its own edit cycle had used.** No behaviour change.

## [2026.9.38] - 2026-09-29

### Fixed

- **A fresh-context review of the agent-jobs slice (2026.9.37) found four critical gaps before godswood had adopted it, and they are closed here.** `AgentJob`/`AgentJobEvent` are now `WorkspaceScoped` rather than exempt: the three job routes previously gated on the persona entitlement alone, so any caller holding it could read or steer another workspace's job — `jobs.authorize()` now checks the job's own `workspace_id` against the caller's `CurrentWorkspace` first, one 404 for "no such job" and "not yours" alike. `jobs.send_message()`'s check-then-spawn now runs under a per-job `asyncio.Lock`, closing a race where two concurrent messages to a just-finished job could both spawn a `--resume` process for the same Claude Code session. `jobs.stop()` now sets a per-run `asyncio.Event` registered synchronously at spawn time, so a stop issued the instant a resume is scheduled is honoured once its process exists instead of no-opping silently. `app_hooks.agent_turn`'s redaction hook, previously wired only into the chat `ask()` flow, now runs on a job's own prompt and every `send_message()` text too, via a new shared `api/agent/redact.py`.
- **Three related gaps, same review.** A process restart used to leave any `running` job permanently unresumable (`send_message` refuses a `running` row, and nothing ever moved it out of that state); `main.py`'s lifespan now calls `jobs.reconcile_orphaned_jobs()` once at startup. `agent_job_events` grew one row per token under `--include-partial-messages`; `_is_partial()` (keyed on the Anthropic Messages API's own `stop_reason` field, populated only once a message is complete) now skips persisting a still-growing chunk, broadcasting it live regardless. Stderr was read only after stdout closed, so a child writing enough to fill its pipe before anything drained it could deadlock the whole turn; it is now drained concurrently.
- **Two more, from godswood's own adoption need.** A job's working folder was never cleaned up; `jobs.cleanup(job_id, workspace_id=...)` removes it once the job is no longer resumable (refusing while still `running`). A job's own `/mcp` calls need to act as the job's own user and workspace, which a persona's static `.mcp.json` cannot express — `start()` gains an explicit `mcp_config` parameter (a parsed `.mcp.json` object), persisted on the job row and rewritten to disk on every run including a resume, replacing the earlier undocumented "write a `.mcp.json` into `files`" convention.

## [2026.9.37] - 2026-09-29

### Added

- **Agent jobs: a persona session the app itself starts, beside the existing chat slice.** `api/agent/jobs.py` and `jobs_models.py`, plus three routes on the existing `/api/agent/{persona}` router (`GET .../jobs/{job_id}/watch`, `POST .../jobs/{job_id}/message`, `POST .../jobs/{job_id}/stop`). `jobs.start()` is a plain function, not a route: an app spawns a job with a per-run working folder of files and an optional `--json-schema`, gets `job_id` back before the CLI has even run, and the run keeps going as an `asyncio.Task` independent of the request that started it. Any caller entitled to the persona can then watch it — from the start if it already finished, caught up and live if it is still going, on the exact SSE frame shape `ask()` already produces — message it while it is working (written straight onto its open stdin, `--input-format stream-json`) or after it has finished (a resumed run under the same job id), and stop it. `agent_jobs`/`agent_job_events` (migration `6278d62d47c2`) persist every event verbatim, replayed to a caller who opens the job late. `docs/design/agent-jobs.md` carries the decision, the ~620-line cost against godswood's 931-line private runner it replaces, and why the CLI's own `--bg` was measured and rejected (it refuses `--print` outright — a different feature, the interactive coding-agent dispatcher, not a headless structured turn). Consumer: godswood's Fat Controller document pipeline (radar-hooves/godswood#839), per the operator's 29/09/2026 ruling that every persona runs on the same agent code.

## [2026.9.36] - 2026-09-29

### Changed

- **A commit that ships nothing into the image no longer goes live.** `deploy.yaml` fires on a push to main only when it touches what the Dockerfile copies in (`backend/`, `frontend/`, `config/`, the Dockerfile, `.dockerignore`); a docs, handoff, workflow or copier-answers commit no longer rebuilds, re-tests and swaps the app. Consumer: master-project's attended session.

## [2026.9.35] - 2026-09-29

### Changed

- **CI runs once per go-live, never per push.** `python-ci`, `frontend-ci` and `canonical-shape` lose their branch-push triggers: `deploy.yaml` runs the checks when no passing run exists for the commit, so they run exactly once, at the merge that goes live. `security` scans weekly and on a dependency pull request. Pushes had been 70% of the org's CI hours (27 hours to 29/09); the operator asked for CI proportionate to a small shop. Consumer: master-project's attended session.

## [2026.9.34] - 2026-09-28

### Added

- **kits/rust: `traced_sync_value` for a command that cannot fail.** The body returns `T` directly and the span is `traced_sync`'s own, with outcome always `ok`: no `Ok::<_, Infallible>` wrapper and no `unwrap()` at the call site. Consumer: Thoth (47 commands), relayed by master-project's bragi2 session through the attended session on atlas.

## [2026.9.33] - 2026-09-28

### Added

- **`tauri-plugin-telemetry` gives a synchronous Tauri command the same span `traced` gives an async one.** `traced_sync`/`traced_with_span_sync` (`kits/rust/tauri-plugin-telemetry/src/span.rs`) open the identical span as their async counterparts — same `tauri_plugin_telemetry::commands` target, same `command`/`outcome` fields, same duration from the span's own start/close timestamps — over a plain closure instead of a future, via `tracing::Span::in_scope` rather than `.instrument()`. The existing rule holds: neither function is ever handed a command's arguments, so there is structurally nothing here that could carry one into a span. Need from Thoth's move onto the kit (radar-hooves/thoth#178): 87 of its 156 commands lost the `#[tracing::instrument]` timing they carried before the kit because they are plain sync functions called from contexts that cannot be async — `get_config` (57 call sites, including Tauri's own setup hook and the tray-menu builder), `set_config`, the dictionary and canonical-term CRUD, `transcribe_file`, `register_shortcut`. Relayed by master-project's bragi2 session through the attended master-project session on atlas, 28/09/2026.

## [2026.9.32] - 2026-09-28

### Changed

- **The factory tree no longer names the household's own domain or its two internal addresses, ahead of this repo going public as `radar-hooves/app-factory`.** `portcullis_url` drops its hardcoded household default, and the private-package-index name and URL — previously hardcoded in `template/backend/pyproject.toml.jinja` — become two new copier questions, `private_index_name`/`private_index_url`, also with no factory default. Every mention of the household's app, hostnames or the two addresses in prose (`CHANGELOG.md`, `docs/development/tenancy-design.md`, `renovate.json`, a handful of template comments) is now generic. None of this is a behaviour change for an app that already answered these questions: an app's own `.copier-answers.yml` still wins.
- **A brand-new question with no factory default still reaches the whole fleet with no per-app hand edit.** `canonical_common.load_answers()` (master-project's own `.claude/skills/canonical-app-migration/`, which every fleet-sweep script shares) now layers a household declaration under an app's own recorded answers: `operators/<operator>/registries/factory-household-values.yaml`, read by hostname via `operators/registry.json`, supplies whatever an app has not yet recorded. `/master:converge-fleet`'s `converge-to-template.py` is what actually carries a household value into an app's committed files (an app's own `.copier-answers.yml` is never written by it) — proven on a throwaway copy of a real stamped app: `backend/pyproject.toml` converges byte-identical, no change to its broker URL or its private-index lines. A fresh `copier copy` with the household's declaration resolves for real too — `uv lock` against the rendered app pulled `api-common`, `redactyl-core` and `nextcloud` from the household's live private index.
- **This repo's own CI no longer runs fork-PR code on the household's self-hosted runner, mirroring `radar-hooves/thoth`.** `kit-rust.yaml`'s `rust` job picks `ubuntu-latest` for a fork's pull request and `self-hosted, atlas` otherwise (installing Nix only on the hosted path — atlas is NixOS and already has it); `security.yaml` no longer calls master-project's `security-checks.yaml` reusable at all, since a public caller cannot reach a reusable workflow in a private repo — gitleaks and Trivy filesystem scan are inlined instead, unconditionally on `ubuntu-latest`, exactly as thoth's own `security.yaml` does. Neither change touches `template/.github/workflows/`, which stamps into apps unaffected.

## [2026.9.31] - 2026-09-28

### Added

- **The factory's first kit: `kits/rust`.** telemetry-rs moves in with its full history as `kits/rust/telemetry` (behaviour unchanged from its v0.5.0), and `kits/rust/tauri-plugin-telemetry` switches the whole telemetry contract on in a Tauri 2 app with one `.plugin(...)` call: `init` off the async runtime, the Guard dropped on exit, one span per command with no argument capture, the Settings-pane get/set/probe commands, and the process sampler. A reqwest URL never reaches an error report. Apps depend on it by this repo's tag as a Cargo git dependency (`kits/rust/README.md`). Nothing under `kits/` is stamped into an app. On the operator's ruling that this repo is the one home for shared app code in every language (#55).
- **Unchanged for web apps:** a docstring in `exceptions.py` now quotes today's vend error.

## [2026.9.30] - 2026-09-27

### Fixed

- **Parallel tests migrate once, not once per worker.** Under xdist, `backend/tests/conftest.py` runs `alembic upgrade head` once, in the controller, before any worker starts, and each worker's database is a copy of it (`CREATE DATABASE … TEMPLATE`). Workers migrating at the same moment shared one Postgres lock table, 7,808 slots on postgres:17's defaults, and a migration that alters many tables in one transaction holds thousands: the flagship app's CI at `-n 8` lost 7 of 8 workers to "out of shared memory" before a test ran (run 36308955436), and on atlas 16 and 20 concurrent runs of its tenancy migration lost 12 and 14. Twenty concurrent copies held 111 locks. Setup also got cheaper: one migration and eight copies took 13-16 s where eight concurrent migrations took 18-22 s, most of them failing. the flagship app's full suite on this conftest: 5,877 passed, 22 skipped at `-n 8 --dist loadfile`, and its setup passed at `-n 16` and `-n 20`. On an explicit `<APP>_TEST_POSTGRES_*` server a worker's database is now dropped and re-copied each run rather than reused and upgraded. Asked for by the flagship app.
- **A form test has 20 seconds, not 5.** The backend suite now runs across eight workers on the same host as the frontend check, and the 5s vitest default failed five of the flagship app's form tests on its first parallel run.

Adopting it: take `backend/tests/conftest.py` and `frontend/vitest.config.ts`, and regenerate `.template-parity.json` in the same commit. No app-owned file changes.

## [2026.9.29] - 2026-09-27

### Changed

- A merge to main is the go-live (the operator's ruling of 27/09/2026, lodged on master-project#233; the rule text follows at the next sitting). `.github/workflows/docker-image.yaml` is gone: no tag, no version, no registry, no Watchtower. The new `deploy.yaml` runs on push to main, builds `<app>:<commit>` in the atlas daemon (master-project's `image-deploy.yaml`), boots it with `.github/image-smoke.sh`, and hands it to the host's `app-deploy <app> <commit>` (yggdrasil `87b01e18`): the new image migrates while the old container serves, the swap waits on the container's own healthcheck, and a failure puts the old image back. The same command rolls back by commit.
- python-ci, frontend-ci and canonical-shape run on feature-branch pushes, never on main. `deploy.yaml` re-runs python-ci or frontend-ci only for a commit whose checked paths never passed on a branch (master-project's `workflow-passed` action), so a fast-forward merge of a green branch goes straight to the build.
- security runs weekly and on a dependency change pushed to a branch, never on main, and no longer gates any build; the weekly run also Trivy-scans `<app>:live`, the image actually serving.
- `Dockerfile`: dependencies install from `pyproject.toml` and `uv.lock` alone, and the app's own package installs in its own stage and layer, so a code-only change reinstalls nothing; the Claude Code install moved above the app code; `ARG GIT_SHA` moved to the end, because at the top it rebuilt every layer on every commit. Measured on a fresh stamp on atlas's daemon: a code-only rebuild 14 s against 57-74 s before, the dependency and Claude layers cached.
- `backend/entrypoint.sh migrate` runs the migration and the environment stamp and exits, for the deploy's pre-flight; a database at a revision the image does not carry (a rollback) starts without migrating instead of refusing to start.
- `pytest-xdist` joins the dev group and python-ci runs `-n 8 --dist loadfile`. Whole files per worker: the factory's own `test_agent_api.py` fails under per-test distribution (3 of its tests, on a fresh stamp). the flagship app's suite on atlas under a load average of 33-55: 691 s serial, 343 s and 389 s at `-n 8 --dist loadfile`; `-n 12` was slower (478 s) and tripped one of the flagship app's own timing-sensitive tests.

### Fixed

- `.dockerignore`'s Python and env patterns match at any depth. A pattern is anchored at the context root, so `.venv/` let a developer's `backend/.venv` into the build, where the new package stage failed "No interpreter found"; `backend/.env` rode in the same way.

Adopting it (the flagship app first, from its own session): take this version on a feature branch and `uv lock`; delete `docker-image.yaml` and any registry-cleanup workflow; push and let the checks go green. Then cut the stack over in yggdrasil `hosts/poodle64/atlas/stacks/<app>/`: the app service gets `image: <app>:live` and `pull_policy: never` and loses its Watchtower label, `deploy.sh` becomes `exec app-deploy <app> "$@"`, and `docker tag "$(docker inspect -f '{{.Image}}' <app>)" <app>:live` seeds the tag from what is running. Fast-forward the branch onto main; the Deploy run is the first go-live. `app-deploy` refuses a stack that has not been cut over.

## [2026.9.28] - 2026-09-27

### Fixed

- `frontend/eslint.config.js` ignores `coverage/`, `playwright-report/` and `test-results/`, the run artefacts `.prettierignore` already lists. ESLint does not read `.gitignore`, so a local `pnpm test:e2e` or coverage run left bundled report JS that `eslint .` walked: 3,966 findings on a fresh stamp with a real Playwright trace-viewer bundle planted, 0 after. Reported from earworm's local E2E run against v2026.9.27; asked for as `frontend/.gitignore` lines, but the template ships no such file and its root `.gitignore` already ignores all three, so git was never the gap.

## [2026.9.27] - 2026-09-27

### Fixed

- `config/vend.py.jinja` and its test render ruff-format-clean, so an app stamped from them no longer reformats both on its first commit and reads as drift (`full-stack-app-template#49`).

## [2026.9.26] - 2026-09-27

### Fixed

- `config/vend.py.jinja`'s `resolve_vended_fields()` no longer `setattr`s a `Vended` field back to the value it already holds. A section with `validate_assignment=True` (a field range-checked on every mutation, not only at construction) re-runs every model validator on assignment, including this one — an unconditional `setattr` of a value already in place recursed without bound the moment a second `Vended` field landed on such a section. The guard: track the value as first read (`value`) separately from what gets resolved (`resolved`), and only `setattr` when `resolved != value`. `test_vend.py.jinja` gains `_ValidateAssignmentSettings` and `test_validate_assignment_section_settles_without_recursing`, proving a `validate_assignment=True` section with a `Vended` field settles and still resolves; run against the pre-fix code it fails with `RecursionError`. Reported from the flagship app (v2026.9.70, commit f00c96a35), which hit this the moment its `CacheSettings` (already `validate_assignment=True` for its range-checked fields) took a second `Vended` field (`redis_password`); the template carried the same bug since v2026.9.24 introduced software-key vending. Proven by rendering a throwaway stamp from this commit and running its full backend suite (149 passed), `ruff check` and `mypy` both clean.

## [2026.9.25] - 2026-09-26

### Changed

- `signet` is retired everywhere in this repo, following `radar-hooves/portcullis` release v2026.9.42: `frontend/dev-identity.ts.jinja`'s `vendDevUid()` now shells to `portcullis vend-to-file`, not `signet vend-to-file` — every flag unchanged (`--broker`, `--identity`, `--field uid`, `--mode 0600`, the `dev-identity` credential name and destination path), matching portcullis's own dogfooding caller (its `frontend/dev-identity.ts`) flag-for-flag. The dispatching brief asked for `--broker` to be dropped ("same verb, no backend flag"); the shipped v2026.9.42 binary still declares it a required flag with no environment-variable fallback (`cli/cmd/portcullis/main.go`'s `runVendToFile`), so it stays — verified against the binary's own source and its own migrated caller rather than the brief's premise. The refusal message `resolveDevIdentity` throws when no dev identity is available now names `portcullis verify`, not `signet verify`. Two comments (`backend/pyproject.toml.jinja`'s `cryptography` dependency note; `frontend/vite.config.ts.jinja`'s note on a machine without an identity binary) and one illustrative log excerpt in `backend/src/{package}/exceptions.py`'s `_log_exception` docstring (`portcullis is not on PATH`, previously `signet is not on PATH`) now name the current tool; none of this repo's `docs/`, `README.md` or `.env.example` carried the old name. Programme Plainkey (radar-hooves/master-project#355). Proven by rendering a throwaway stamp from this commit and running its full backend suite (148 passed, `ruff check` and `mypy src` both clean) and full frontend suite (76 vitest passed, `eslint`, `svelte-check` and `vite build` all clean), plus `git grep -ni signet -- template docs README.md` returning nothing.

## [2026.9.24] - 2026-09-25

### Changed

- `config/vend.py.jinja` (and its test twin) no longer shell out to `signet`: this app now attests to the broker as a software identity in-process, with `cryptography`. `PORTCULLIS_KEY_FILE` (default `~/.config/portcullis/<project>.key`) names a P-256 PKCS8 PEM the host mints at activation — never this app — and `vend()`/`vend_envelope()` do the broker's own challenge → sign → token dance directly (`POST /v1/attest/challenge`, sign `f"{challenge_id}.{nonce}"`, `POST /v1/attest/token`, then `GET /v1/credentials/<name>` with the bearer), caching the bearer in memory for the process and re-attesting on expiry rather than tracking a renew window. `PORTCULLIS_SIGNET_IDENTITY`, `SIGNET_AGENT_SOCKET`, `--agent`/`--identity` and every other signet notion are gone from the backend; `PORTCULLIS_URL` is unchanged, and callers see no change to `Vended`, `<APP>_VEND=off`, the one-warning-per-process behaviour, or `VendError`. Docs, `.env.example` and `.github/image-smoke.sh` now describe the key-file shape rather than signet enrolment or an agent socket. Programme Plainkey, lane F1 (radar-hooves/master-project#355): the operator's ruling of 25/09/2026 retires hardware attestation from the estate in favour of one software P-256 key file per consumer. `frontend/dev-identity.ts` still shells to `signet vend-to-file` for the operator's dev uid — untouched here, and due the same treatment once signet's own cut (lane B, a separate repo) retires that verb. Proven by rendering a throwaway stamp from this commit and running its full backend suite (148 passed), `ruff check` and `mypy` both clean, including a new attest-flow test that signs a real challenge and verifies the signature against the presented public key, and a missing-key-file test asserting `VendError` names the path.

## [2026.9.23] - 2026-09-24

### Fixed

- `api/workspaces/service.py.jinja`'s `create_workspace`, `add_member`, `remove_member`, `rename_workspace` and `ensure_personal_workspace` now commit their own writes, matching the pattern `api/agent/ownership.py.jinja`'s `claim()` already carries (#47). All five relied on `session.flush()` alone and the request-scoped `get_session()` dependency's post-`yield` `session.commit()`, which Starlette runs after the response has already left the process — a caller that acts on its own write in the very next request can read ahead of that commit. Reproduced by Pebblestone (`pebblestone`) against this template's exact pinned versions (fastapi 0.137.0, starlette 1.3.1, uvicorn 0.49.0): its own E2E suite creates a workspace, then immediately grants the first member as the same identity, and hit a 403 9.86ms after the create's 201 in CI's slower Postgres hop — the create's own membership row had not committed yet. Not reproducible against a fast local Postgres, which is why the fleet's own suites never tripped it. Dispatched from Pebblestone (`pebblestone`, 24/09/2026). Proven by stamping a throwaway app from this commit and running the full backend suite against a real Postgres testcontainer (145 passed), including `test_workspaces_api.py`'s real eight-request fan-out through `ensure_personal_workspace`.

## [2026.9.22] - 2026-09-23

### Added

- `backend/src/<package>/scripts/__init__.py` states the one home for operator-run scripts (one-off fixes, hand-run importers, backfills, maintenance tools): a module per script in the package, run as `python -m <package>.scripts.<name>` from `backend/` or via `docker exec <app>`. An in-package script ships in the image; one in `backend/scripts/` needs its own Dockerfile line, as library's and Pebblestone's have, or cannot run there at all, as the flagship app's and cadmus's cannot. On 23/09/2026 the fleet had three styles and no factory opinion. Dispatched from Pebblestone (`pebblestone`).

### Changed

- `test_workspaces_api.py` proves first sight under a real fan-out (#17): eight concurrent `GET /api/users/me` for one new uid, each on its own pooled session and held after its own lookup until all have looked, must all answer 200 as one user with one personal workspace. It replaces a test that forced the race by monkeypatch. The savepoint fix itself shipped in `v2026.9.5`; against the code before it this test fails with seven 500s. Dispatched from Pebblestone (`pebblestone`), which fans out on every dashboard load.

## [2026.9.21] - 2026-09-23

### Fixed

- `check-ui-drift.mjs` rule 2 (`hand-rolled-page-title`) reads a page title written as an `<h2>`. It matched only `<h1`, so a route titled `<h2>{record}</h2>` beside a back button, composing no PageHeader, passed. An `<h2>` is also the section-heading element, so the test is what sits above it: the shell renders no heading, so where neither the route nor a component it composes one level deep (as rule 3 reads children) supplies the `<h1>` — PageHeader, or a child's own — the `<h2>` is the page's title. Same rule, same baseline key, one finding per file. Measured against every local app with the gate installed: exactly the 11 routes the consumer named in pebblestone, plus the flagship app's `travel/status-credits`, whose outline starts at an `<h2>` under no `<h1>`; cadmus's `strategy/papers` "See also" `<h2>` stays silent because its child `MarkdownDocumentPage` supplies the `<h1>`, where a bare "`<h2>` and no PageHeader" test would have reported it. Dispatched from pebblestone's frontend code-diet lane (`pebblestone`, 23/09/2026).
- `check-ui-drift.mjs` rule 1 (`vendored-copy`) no longer skips `components/ui/` wholesale. The skip rested on those being primitives the package does not ship, a reason that expires the day it does and that nothing re-read. Each directory directly under `components/ui/` whose name `@poodle64/ui` ships is now reported once, with no delegating exception: a primitive is the package's to own, and a part only the local copy carries is a need filed with the package. Measured 23/09/2026: `form` in cadmus, the flagship app and mission-command (the package's own file set), and `dropdown-menu`, `popover` and `switch` in pebblestone, none of which it imports from the package; thoth carries `form` too but its installed package predates it. Found by the same pebblestone audit, which left the call here.

Taking this file surfaces those findings as new in each app named above, to fix or bank with `--baseline`. Declined from the same audit: a rule against `<Table.Root>` composed in a route. `table` is a primitive the package ships on purpose, whether a given table is a catalogue (`DataTable`'s job) or a small fixed grid is a judgement no pattern makes, and the "register component" the audit named is one app's own, which a factory gate cannot name. Proven by rendering a throwaway stamp from this commit: the fresh stamp is clean (exit 0) and passes its own `prettier --check` and `eslint`. Planted violations were then driven through it one at a time. An `<h2>` title with no PageHeader fails, and so does one where PageHeader is imported but not composed. A section `<h2>` under PageHeader passes, and so does one under a child that composes PageHeader. A page's own `<h1>` beside an `<h2>` gives one finding. A vendored `components/ui/switch/` fails and `components/ui/chart/` does not, and banking clears it. The whole fleet was also run against the previous and the new version through symlinked mirrors, which is where the counts above come from.

## [2026.9.20] - 2026-09-23

### Added

- The `rules-fence` hook (`entry: household-precommit-rules-fence`, gated on `^\.claude/rules/.*\.md$`) in `template/.pre-commit-config.yaml.jinja`'s local block, beside `check-pii` and the handoff three. `rules-library/core/pre-commit-config.md` requires `household-precommit-rules-fence` in every repo; the template carried the other four household gates but not this one, so a stamped app either ran without it or added it locally, which then fails Canonical Shape parity for editing a factory-owed file. the flagship app did the latter (the flagship app's own #817, measured 21/09/2026: `Canonical Shape` red on every push to main since 19/09/2026 over this exact line). Copied verbatim from the flagship app's `.pre-commit-config.yaml`, same position — immediately after `check-pii`, before `check-handoff-tracks-work`. Proven by re-parsing the rendered YAML (`rules-fence` present in the local block, ahead of the handoff three) and running this repo's own pre-commit gate against the changed file.
- `BrokerUnavailableError` and `broker_serves(credential, field)` in `config/vend.py.jinja`, beside `VendError` and ahead of `vend()`. A child process that vends its own secrets at startup (an agent persona's stdio MCP server, a worker subprocess) fails silently into running tool-less when the broker will not serve — nothing raises, the child just starts short. `broker_serves()` proves the named credential is servable right now and raises the typed error instead, so a caller can park the work rather than spawn a child that quietly gets less than it needed. Promoted from the flagship app, which had forked the whole module to add exactly this (the flagship app's own #817) — generalised here with no default credential or field, since which credential stands in for "the broker is up" is a caller decision, not a factory one. `Vended`, `VendedSettings` and `resolve_vended_fields` are unchanged; this is additive. Proven by parsing the rendered module (`ast.parse`, all eight public names present) and running this repo's own pre-commit gate against the changed files.
- A root `renovate.json` for this repo's own automation — distinct from `template/renovate.json`, which is what ships into consumer apps. This repo had none, so the estate's self-hosted Renovate run (`RENOVATE_REQUIRE_CONFIG: required`) skipped it on every pass, exactly as `master-project` itself did before 2026-08-11. Found from the flagship app (23/09/2026): its own `frontend/package.json` carried `@poodle64/ui` `2026.9.9` against a published `2026.9.17` and `@poodle64/design-tokens` well behind `2026.9.0`, and the operator's expectation — "I was of the impression that stamping would force everything into alignment at once" — had nothing under it, because the floors this repo declares in `template/frontend/package.json.jinja` were themselves stale (`^2026.9.8`, `^2026.8.0`) and nothing was watching them. Both floors are raised in this commit to what is now published — `@poodle64/ui` `^2026.9.17`, `@poodle64/design-tokens` `^2026.9.0`, matching what Pebblestone already runs in production — and `renovate.json` adds a `customManagers` regex entry reading `template/frontend/package.json.jinja` directly: the file is real JSON under a `.jinja` extension for its unrelated scaffold interpolations, so Renovate's built-in npm manager never recognised it as a package manifest at all. The shared `@poodle64/design-tokens`/`@poodle64/ui` packageRule in `master-project`'s preset (`automerge: false`, manual review, since token and component shape changes reach every route) already governs both by package name, so no local override was needed — a PR here reviews and merges exactly like a PR in any consumer app, and the next tagged release is what a stamped app's own `copier update` or the fleet sweep then picks up. `@poodle64/librarian` is deliberately left out of the regex: its version is chosen for specific streaming/behavioural reasons each time (see the 2026.9.15–2026.9.18 entries below), never a routine floor. The companion half of the loop — `check-template-parity.py`'s dependency-floor gate reading `backend/pyproject.toml` only, so a stamped app's frontend floor never surfaced as LAG or DRIFT either — is a `master-project`-owned fix, landed separately the same day (`56624a4b`, reads `frontend/package.json` dependencies and devDependencies alongside pyproject.toml). Proven by rendering a throwaway stamp from this commit (`pnpm install` resolves `@poodle64/ui@2026.9.17` and `@poodle64/design-tokens@2026.9.0` exactly, `pnpm check` reports 0 errors and 0 warnings), and by `npx renovate-config-validator --strict renovate.json` passing and the regex matching both floor lines and no others against the real rendered file.
- `+layout.svelte.jinja` documents, rather than silently omitting, why `AppShell` carries no `settingsHref` (the rail-foot Settings row `@poodle64/ui` 2026.9.10 added): the factory ships no `/settings` route for it to point at — settings content is each app's own domain, the same reason `identity()`'s `onAccountSettings` is already left unset until an app has a real destination. Checked against the flagship app, which is wiring `settingsHref="/settings"` today against its own `(protected)/+layout.svelte` once it has a real settings route to send it to; the factory's flat, single `+layout.svelte.jinja` has no such route to offer unconditionally, and hard-wiring `settingsHref="/settings"` here would render a dead link on every fresh stamp. No behavioural change; the comment closes the loop so the absence reads as a decision.

## [2026.9.19] - 2026-09-21

### Fixed

- Every direct HTTP call in the E2E specs now goes through one new factory file, `frontend/tests/e2e/api.ts` (`ok`, `readJson`). `APIRequestContext` resolves on any answer, so the shape the specs carried — `(await (await ctx.get('/api/workspaces/me')).json()) as Membership[]`, and nine more like it across `workspaces.spec.ts` and `example.spec.ts` — handed an error body back wearing the success type, and the run failed several steps later at whatever first iterated it. Measured in the consuming app on 21/09/2026: a 429 reached `for (const held of await memberships(partner))` as `TypeError: (intermediate value) is not iterable`, which names neither the endpoint, nor the status, nor the fact that a request failed at all, and sent the reader hunting a tenancy bug that was not there. The helper throws naming the URL, the status, the status text and the body, and a 429 additionally names the limiter that refused: a full pass drives more requests a minute than the shipped `rate_limit_default` of 100/minute admits from one address, and both identities in the suite share one. No retry and no back-off — a suite that waits out its own refusal hides that it is provoking one. The factory cannot disable that limiter for a local run (`playwright.config.ts` boots the frontend only; the backend is whatever the developer started), so the message names `<APP>_RATE_LIMIT_ENABLED=false` instead, which is why a CI job that boots its own backend never saw this and a developer's own run is the one place it appears; `docs/development/working-on-the-template.md` records the decision. Calls whose status the specs already asserted keep that assertion. Dispatched from eight's panel session, which hit it on a local run and holds a parity exception on `workspaces.spec.ts` expiring 21/10/2026; consumer evidence `radar-hooves/eight#72`, whose re-stamp takes this. Proven by rendering a throwaway stamp from this commit: `pnpm check` reports 0 errors and 0 warnings across 1187 files, `pnpm lint` passes, and a throwaway Playwright spec driving a real 429 through both helpers gets `…/api/workspaces/me answered HTTP 429 Too Many Requests: {"detail":"Rate limit exceeded. Please retry later."}` followed by the limiter sentence, where the cast it replaces gets `is not iterable`.

## [2026.9.18] - 2026-09-16

### Changed

- `@poodle64/librarian` pinned at `2026.9.16`, which reads a last SSE frame a server sent without its trailing blank line (that frame is the terminal `result`, carrying the answer's duration and sources, so losing it put an unreachable line under a complete answer) and reads a stream whose route declared no content type at all, while still refusing one that declares something else — the login page an expired session redirects to. Proven by rendering a throwaway stamp from this commit: `pnpm install` resolves `@poodle64/librarian@2026.9.16` exactly, `pnpm check` reports 0 errors and 0 warnings across 1185 files, and the frontend's 76 unit tests pass.

## [2026.9.17] - 2026-09-16

### Changed

- `@poodle64/librarian` pinned at `2026.9.15` (exactly, as before: the call site depends on what the version carries). The package styles itself now — its components ship CSS written against the `--ds-*` tokens, compiled by Vite alongside them — so `frontend/src/app.css.jinja` no longer scans `node_modules/@poodle64/librarian/dist`, and a stamped app's console cannot be broken by a missing line in a stylesheet. That was not hypothetical: Pebblestone's own `app.ds.css` predates the line and never had it, so none of the package's utilities compiled there and its agent console rendered with no per-turn cards, no role distinction, unstyled tables and a transcript 2302px wide, with no build error and no failing gate (radar-hooves/design-system#35). The version also carries the persona through every string the package renders — the working line, both failure sentences, the uncited-answer note, both composer placeholders — and capitalises the route slug, so `routes/agent/[persona]/+page.svelte` drops its own `welcome` override: the package says "Ask Penny a question." where the override said "Ask penny a question." A failed stream (an expired session's redirect blocked on CORS) now settles the turn with the unreachable line and re-enables Send instead of leaving the composer disabled indefinitely. Dispatched from the Pebblestone cleanup session; consumer evidence `radar-hooves/design-system#35`. Proven by rendering a throwaway stamp from this commit: `pnpm install` resolves `@poodle64/librarian@2026.9.15` exactly, `pnpm check` reports 0 errors and 0 warnings across 1185 files, the frontend's 76 unit tests pass, `pnpm build` succeeds, and the built bundle carries the package's own `ds-lib-*` rules including `max-width: var(--ds-lib-measure, 46rem)` with nothing scanning `dist`.

## [2026.9.16] - 2026-09-15

### Fixed

- `tests/e2e/workspaces.spec.ts` retracts the seat it grants itself at the top of the test as well as the mid-test one; left in place, the suite's identity carries two memberships for the rest of the run and every later spec lands on the workspace chooser. Found stamping earworm onto `@poodle64/ui` 2026.9.8.

## [2026.9.15] - 2026-09-15

### Changed

- `@poodle64/ui` floor raised to `2026.9.8`. The shell now names the active section in its top bar (derived from `nav` and `currentPath`), carries a route's own scope controls there through a new `ShellControls` component, ships `Segmented` for a small fixed choice, and the rail's right edge drags to resize. The stamped home route wires the new pattern — `ShellControls` with a `Segmented size="sm"` view toggle — so a fresh app shows it in place, not only in the package's own docs. No stamped route drops a `PageHeader` title for this: the scaffold ships no `nav` config of its own (an app's, wired once it has more than one page to link between), so the bar names no section yet for a title to echo. Dispatched from master-project, on the operator's word. Proven by rendering a throwaway stamp from this commit: `pnpm install` resolves `@poodle64/ui@2026.9.8`, and `pnpm check` reports 0 errors and 0 warnings.

## [2026.9.13.10] - 2026-09-14

### Added

- `api/agent/session.py.jinja`'s `_environment()` now passes Claude Code's own OpenTelemetry configuration through to a persona's child process when the deployment sets it on the app process itself: `CLAUDE_CODE_ENABLE_TELEMETRY`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_METRICS_EXPORTER`, `OTEL_LOGS_EXPORTER`, `OTEL_RESOURCE_ATTRIBUTES`. `OTEL_SERVICE_NAME` is always computed instead of inherited — `<project_name>-agent-<persona>` — so a persona's spans and logs are never folded into the app's own. Before this, a deployment that set these on the app service (mimir did tonight: `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy:4318`, `OTEL_LOGS_EXPORTER=otlp`) got the app's own telemetry but nothing from the persona sessions actually doing the work, since `_environment()` builds the child's environment from an allow-list and none of these names were on it. `tests/support/fake_agent_cli.py` now echoes every telemetry variable it was spawned with, so `test_agent_api.py.jinja` can assert on both the pass-through case and the absent case. Dispatched from pebblestone's night-shift session (pebblestone#784). Proven by rendering a throwaway stamp from this commit: `uv sync && pytest` passes, including the two new telemetry tests. Closes radar-hooves/full-stack-app-template#40.

## [2026.9.13.9] - 2026-09-14

### Fixed

- The users/workspaces migration (`a1c4f7e29b03`) wrote a `UniqueConstraint` on `users.authentik_uid` and on `workspaces.slug`, plus a separate non-unique `op.create_index` for each. Both models declare `unique=True, index=True`, which SQLAlchemy maps onto ONE unique index, so `alembic check` reported drift (drop the constraint, flip the index to unique) on every stamp. Each column now gets one unique index and no separate constraint.
- `frontend/tests/e2e/workspaces.spec.ts`'s `beforeEach` retracted only a seat the *partner* held in a workspace the suite identity owns; it never retracted the suite identity's own seat in a workspace the partner owns, which the test body grants but never undoes. That seat survived the run, so the suite identity held two memberships for whatever spec ran next in the worker — invisible until something actually renders `WorkspaceChooser` for `needsWorkspaceChoice`, which then blocks that spec's page behind a chooser screen it knows nothing about. The retraction is now `retractStraySeats()`, called from both `beforeEach` (heals a run that aborted mid-way) and `afterEach` (heals the suite for whatever runs after a clean pass).

Both found by pebblestone taking this slice as carbon copies against a shell that actually renders `WorkspaceChooser` (pebblestone#760 at eed60983). Dispatched from pebblestone's night-shift session (pebblestone#784, pebblestone#760). Proven by rendering a throwaway stamp from this commit: `alembic check` reports "No new upgrade operations detected" against a fresh throwaway Postgres, the backend's 143 tests pass, `pnpm check` reports 0 errors/warnings across 1182 files, and the full Playwright suite (`example`, `shell`, `workspaces`) passes with a real backend behind it. Closes radar-hooves/full-stack-app-template#39.

## [2026.9.13.8] - 2026-09-13

### Added

- A `files` slice, off by default: `config/sections/files.py`'s `FilesSettings` (`NEXTCLOUD_URL`, `NEXTCLOUD_USERNAME`, a `Vended` `NEXTCLOUD_APP_PASSWORD` under this app's own `{{ project_name }}-nextcloud`/`app_password` broker credential, `NEXTCLOUD_ROOT`) and `files/storage.py`'s `Storage`/`get_storage()`, a WebDAV handle bound to it — put, get, list, move, delete, and (via the generated OCS Share API, which the WebDAV protocol has no operation for) share. Depends on the household `nextcloud` api-client (`nextcloud.wrappers.NextcloudClient`, `>=2026.6.0`, pinned to the private index alongside api-common and redactyl-core) rather than vendoring WebDAV code, the way the flagship app's own 356-line copy and Pebblestone's planned SharePoint replacement both would have. An empty `NEXTCLOUD_URL` — the default on every existing app's next re-stamp — skips both the client construction and the vend entirely, so nothing changes for an app that has not opted in; `get_storage()` refuses loudly rather than open a connection to nothing. Turning it on for a deployment needs `NEXTCLOUD_URL` set and `{{ project_name }}-nextcloud` enrolled at the broker as an app-password credential before the container's next boot. Dispatched from Pebblestone's night-shift session (pebblestone#784, `docs/development/night-shift-2026-09-13.md` §1); consumer evidence the flagship app's `backend/src/flagship_app/core/nextcloud/service.py` and Pebblestone's phase 8 (`docs/development/microsoft-365-exit-map.md`). Closes radar-hooves/full-stack-app-template#37.

## [2026.9.13.6] - 2026-09-13

### Added

- `revision: str` on `HealthResponse` (`api/system/schemas.py.jinja`, `router.py.jinja`): `GET /api/system/health` now carries the build's commit SHA, so a deploy proof can read which build is actually answering — `version` is the package version and does not move between builds of the same version. Sourced from one root `Settings.revision` field (`config/__init__.py.jinja`), read once at startup from the `REVISION` environment variable, never a subprocess call to git; empty in a source checkout. `Dockerfile.jinja`'s runtime stage bakes it in: the `GIT_COMMIT` arg/env pair nothing ever read is retired in favour of `ARG GIT_SHA=""` -> `ENV REVISION=${GIT_SHA}`, keeping the arg name pebblestone's own Dockerfile already bakes so no app's build workflow needs to change. `test_system_health.py.jinja` asserts the field reads empty against the un-baked test environment; `frontend/src/lib/api/schema.d.ts` regenerated for the new field. Proven by rendering a throwaway stamp: `uv sync && pytest` (revision empty) and `docker build --build-arg GIT_SHA=<sha>` (revision carries it through `/api/system/health`). Dispatched by the Pebblestone night-shift session; consumer evidence pebblestone#784, which re-stamps onto this tag to retire its own second `/api/health` route. Closes radar-hooves/full-stack-app-template#38.

## [2026.9.13.5] - 2026-09-13

### Fixed

- `@poodle64/librarian`'s `Composer` and `Conversation` render the agent console's whole surface for any persona, but neither took a `name` prop before `2026.9.14` — the placeholder, the aria-label, the `welcome` default and the unreachable alert all read "Milton" regardless of which persona was actually running. Pinned `@poodle64/librarian` at `2026.9.14` exactly (not a caret range, matching the `impeccable` precedent, since this call site now depends on the prop the version adds) and pass `name={persona}` to both components on `routes/agent/[persona]/+page.svelte`; the template carries no lockfile to pin further. Proven by rendering a throwaway stamp from this commit: `pnpm install` resolves `@poodle64/librarian@2026.9.14` exactly, `pnpm check` reports 0 errors and 0 warnings across 1182 files, and the frontend's 76 unit tests still pass. Dispatched by the Pebblestone cutover session; consumer evidence pebblestone#784.

## [2026.9.13.3] - 2026-09-13

### Fixed

- `config/vend.py`'s `resolve_vended_fields` raised `VendError` for any `Vended` field a context with no signet identity left empty — every CI job, since none enrols one. Pebblestone's re-stamp onto v2026.9.13.2 put 19 fields on `Vended`; its backend-test, frontend-e2e and docker-build-smoke jobs each construct `Settings()` with only the database password set, and all three went red on main at 9959c4fb with `VendError: signet is not on PATH`. `<APP>_VEND=off` is the one declared switch: `resolve_vended_fields` now skips the broker for a field the environment and any boot-lane file still leave empty, logging once per process and leaving it at its empty default rather than raising. Production is unaffected — nothing sets it there, so an unnamed field still fails closed. `backend/tests/conftest.py` sets it by default for every pytest run (`setdefault`, so a developer session that wants a real vend exercised overrides it), and `.github/image-smoke.sh` sets it on the container the docker-build gate boots; both construct `Settings()` with no identity behind them. There is no template-owned e2e CI workflow to carry the same line into — `frontend/tests/e2e/global-setup.ts` and `app-web-server.ts` are the template's whole e2e surface, and the job that boots a real backend for Playwright is each app's own caller of the household `playwright-container.yaml` reusable — so an app's own e2e/migration job sets the switch itself (documented in `docs/development/working-on-the-template.md`, alongside the mechanics). `test_vend.py` gains one test proving a field stays empty with the switch on and still raises with it unset; `test_vend.py` and `test_database_settings.py`'s existing vend-path tests now unset the switch explicitly, since conftest's new default would otherwise skip the very broker call they exercise. Proven by rendering a throwaway stamp and running its whole backend suite (137 passed) plus a direct check with `signet` removed from `PATH`: `Settings()` constructs with the switch on, and still raises without it. Dispatched by the Pebblestone cutover session; consumer evidence pebblestone CI runs on 9959c4fb. Closes radar-hooves/full-stack-app-template#35.

## [2026.9.13.2] - 2026-09-13

### Added

- `tests/support/fake_agent_cli.py`'s new `__mcp_probe__` question reads the `--mcp-config` file it was spawned with, runs the one server entry's `headersHelper` command exactly as the real CLI's own (Zod-validated) field is described, and makes one real HTTP GET at the server's `url` with the resulting headers — so a stamped app's suite can prove a persona's bearer actually reaches its MCP door, and is refused without it, without depending on the real `claude` binary's own headersHelper implementation. `test_agent_api.py.jinja`'s new test drives it against a tiny in-test HTTP server that 401s any request lacking the expected bearer: 200 with the right token, 401 with a stale one. Shape taken from Pebblestone's own `fake_agent_cli.py` (`MCP_PROBE_TRIGGER`/`_probe_mcp`) verbatim; every app on the agent-console pattern needs the same proof, and Pebblestone's own parity exception for this file retires on its next stamp. Dispatched by the Pebblestone cutover session; consumer evidence pebblestone#795. Closes radar-hooves/full-stack-app-template#34.

## [2026.9.13.1] - 2026-09-13

### Fixed

- `hooks.client.ts.jinja`'s `initBrowserTelemetry()` call and `hooks.client.test.ts`'s mock-call type assertion each rendered over the template's own `printWidth: 100`, so every stamped app's first `prettier --check` edited a factory file. Both now wrap the way `prettier --write` itself breaks them, proven by rendering a throwaway stamp and running the shipped `.prettierrc` against it. Found re-stamping Pebblestone onto v2026.9.13. Closes radar-hooves/full-stack-app-template#33.
- `pyproject.toml.jinja`'s api-common floor was `>=2026.9.1`; raised to `>=2026.9.4` for the log-filter fix for a non-string key that raised in Pebblestone's suite. Closes radar-hooves/full-stack-app-template#33.

## [2026.9.13] - 2026-09-13

### Added

- One shape for every secret setting, in development and production alike (operator decision 13/09/2026): `config/vend.py`'s new `Vended` field spec and `VendedSettings` base replace a hand-written validator per section. A field declares `Annotated[str, Vended(credential, field, file_field=...)]` (or `SecretStr`), and `VendedSettings` resolves it — the environment, then an optional boot-lane file, then the broker — in one place, once, for every secret the app carries, rather than one hand-rolled resolution per settings section. `config/sections/database.py`'s `postgres_password` is the first consumer; its old `_resolve_password` validator is retired in favour of the declaration. A broker that is locked or has not finished starting gets three bounded attempts with exponential backoff before the container fails and compose restarts it — no hang, and no credential value ever reaches a log line, an exception, or a retry. `test_vend.py` proves the mechanism itself (the environment wins, an empty field vends by its declared credential/field, a vend failure retries then raises the broker's own diagnostic and nothing more, the boot-lane file answers before the broker is ever asked); `test_database_settings.py` proves the database section's own wiring. `agent.py`'s `gateway_key` stays outside this mechanism deliberately: it is optional pass-through config for a genuinely Anthropic-compatible gateway, and auto-vending it would silently route every stamped app onto a gateway it never asked for. `docs/development/working-on-the-template.md` and the stamped `.env.example` now name this as the one shape a secret setting takes, and `.env.example` no longer asks a developer to paste `POSTGRES_PASSWORD` in. Closes radar-hooves/full-stack-app-template#32.

## [2026.9.12.5] - 2026-09-13

### Fixed

- `api/agent/session.py`'s `ask()` spawned the CLI with asyncio's default 64 KiB `StreamReader` limit, so a stream-json line over it (a `tool_result` frame carrying many rows, measured) raised `ValueError: Separator is found, but chunk is longer than limit` and killed the turn mid-stream. `create_subprocess_exec` now takes `limit=16 MiB`; proven by `fake_agent_cli.py`'s new `__giant__` trigger, a 200,000-byte `assistant` frame that must now arrive as one intact SSE frame.
- `build_argv()` passed `--mcp-config <persona .mcp.json>` with no `--strict-mcp-config`, so the CLI also merged any `.mcp.json` it found walking up from `cwd` above the persona's home — measured on a developer's machine, the persona's `system/init` listed the whole household fleet, ninety servers, beside its own two. `--strict-mcp-config` now rides beside `--mcp-config`; asserted in `test_agent_api.py`'s argv test via the fake CLI's echoed `strict_mcp_config`.
- `api/agent/persona.py`'s `_seed()` only copied `CLAUDE.md`, `settings.json` and `.mcp.json` into a persona's home when the home did not exist yet, so an edit to `config/personas/<name>/settings.json` never reached a home seeded earlier — measured on atlas, Milton kept `goku/sonnet` through a release that changed it to `sonnet`, contradicting `docs/design/agent-console.md`'s "an edit reaches the next turn without a restart". Every spawn now re-copies the three shipped files over the home, each staged as a sibling temp file and renamed into place so a concurrent read never sees a half-written one; everything else in the home (the CLI's own sessions, projects, backups, its json files) is untouched. Proven by `test_agent_api.py`'s new test: edit `settings.json` between two asks, assert the second carries the new model.

## [2026.9.12.4] - 2026-09-13

### Fixed

- `config/sections/agent.py`'s `_default_personas_dir()` resolved from `project_root()` alone, which lands nowhere in a container — the package installs into site-packages, well above where the image unpacks `config/` — so a deployment that leaves `<APP>_AGENT_PERSONAS_DIR` unset finds no persona directory at all, however many the image ships. Same class as `mcp.py`'s actor-registry default (pebblestone 499dd462), masked there only because the Dockerfile sets `<APP>_ACTORS_CONFIG_PATH` explicitly; nothing sets the agent equivalent. Now checks `Path.cwd()` first, the container's WORKDIR, matching `paths.py`'s own `frontend_build_dir()`/`data_dir()`.
- The factory's runtime image installs `curl` and the CA bundle itself: the Claude Code stanza fetches over HTTPS and the slim base ships neither, so a fresh stamp with an empty package list failed to build.

## [2026.9.12.3] - 2026-09-12

### Fixed

- `config/sections/agent.py`'s `gateway_key` was a plain `str`, so a `repr()` or a `model_dump()` of `AgentSettings` echoed the gateway credential in full — a consumer's review caught it. Now a `SecretStr`; `session.py`'s `_environment()` reads it with `.get_secret_value()` at its one crossing into the child process.
- `api/agent/persona.py`'s `_seed()` `mkdir`'d a persona's home before copying its files into it, so two workers seeding the same fresh persona at once could both see that home and one could read a `settings.json` the other had not finished writing — `shutil.copy2` truncates its destination the instant it opens it, so `json.loads` in `load()` could hit an empty file and raise an unhandled `JSONDecodeError`. A fresh home is now built in a private staging directory and renamed into place, so it is either absent or complete; an already-seeded home keeps the old add-only behaviour, so a persona gaining a newly-shipped file still picks it up.

## [2026.9.12.2] - 2026-09-12

### Fixed

- The runtime image applies Debian's security patches before installing packages, so a fresh HIGH in the base no longer fails every app's image scan until the base rebuilds.

- The same ruff-format instability as 2026.9.12.1, in the three files a whole-tree render + `ruff format --check` sweep found afterwards: `api/feedback/models.py`, `api/feedback/service.py`, `tests/test_feedback_api.py`. `tests/test_agent_api.py` had the same class in three more places the first pass missed.

## [2026.9.12.1] - 2026-09-12

### Fixed

- `api/agent/ownership.py` and `persona.py` (the `agent` slice, 2026.9.12) each wrapped a call across three lines with no magic trailing comma and well inside the 120-column floor, so a consuming app's own `ruff format` collapsed each to one line the moment the file landed, permanently failing that app's own template-parity check on two files it never touched. Joined here so a fresh render is already what the pinned ruff floor (>=0.15.16) produces.

## [2026.9.12] - 2026-09-12

### Added

- The `agent` slice (`docs/design/agent-console.md`, chunk 1): a stamped app offers a chat with a named persona, a `claude -p` session streamed verbatim to `routes/agent/[persona]`. A persona is `config/personas/<name>/` (`CLAUDE.md`, `settings.json`, `.mcp.json`; `<APP>_AGENT_PERSONAS_DIR` overrides, read at every spawn); tool allow and deny lists come from its `settings.json`; the door is `require_module("agent-<name>")`; a session is claimed by its asker and a foreign resume refused; the child process gets a minimal environment; `app_hooks.agent_turn` is the optional redactor seam. An app with no persona directory renders no console.

## [2026.9.11] - 2026-09-11

### Added

- The feedback slice every stamped app now carries: `api/feedback/` (`POST /api/feedback` for any authenticated user; `GET /api/feedback/{id}` and `.../screenshot` admin-gated) and `feedback_reports` (personal-subject, not workspace-scoped — a report is about the reporter, never a shared body of data, and its screenshot may be of their own screen). v1 does no triage: a FastAPI background task redacts the message through `redactyl-core`'s default policy and files one GitHub issue labelled `feedback`, titled from the first 80 characters of the raw message and bodied with the redacted one, the route, viewport, user agent, session id, an admin link and a Loki hint — noise is a GitHub label problem until a real app proves otherwise. A failure, or no repo configured, leaves the row `received` with the error on it rather than a 5xx. `config/sections/feedback.py`: `github_repo` (owner/name; empty disables filing) and `github_token_credential` (broker catalogue name, default `github-feedback`), vended the same way the database password is — never an environment variable. MCP: `feedback_get(id)` and `feedback_list(status=None, limit=20)`, gated like every other tool.
- `hooks.client.ts` starts `@poodle64/ui`'s browser telemetry (`initBrowserTelemetry`) once per app load, and the authenticated layout mounts its `ReportWidget`. `@poodle64/ui` floor raised to 2026.9.7 for both.

## [2026.9.10.1] - 2026-09-11

### Fixed

- The run's shared Postgres was safe on an emergent property rather than a guarantee: the controller imports `conftest.py` before it spawns a worker, so the controller published the container and the controller stopped it. Were a worker ever the publisher — a run whose controller never imports the file — it would stop that database the moment it finished its own files, with its siblings still connected. A worker now never publishes: it reads the settings file if one is there, and otherwise keeps a container to itself, which is what every process did before sharing, and warns why. Only the publisher clears the settings file, and under the lock.

## [2026.9.10] - 2026-09-11

### Fixed

- `backend/tests/conftest.py` resolves the test server at module import, and every pytest process imports it — so under pytest-xdist a run stood up a Postgres container and a reaper per worker, plus one for the controller. A `-n auto` suite on the fleet's 28-core runner asked the daemon for 29 of each; after a morning of them the runner held 155 test containers, 309 dead reapers and a load average of 56, and no container would start at all (pebblestone#762). One container per RUN now, by pytest-xdist's own documented recipe: a `filelock` and a settings file keyed on the controller's pid, the first process in starts the container and the rest read its settings. Isolation is unchanged in kind — each worker takes its own DATABASE on that one server (`<app>_test_gw0`), and the `session` fixture's transaction rollback still separates tests within a worker. Only the process that STARTED the container stops it, and that is the controller, which outlives every worker. Without xdist the behaviour is exactly as before. `filelock` joins the dev group.

### Changed

- `.github/workflows/python-ci.yaml` names the cap an app owes if it parallelises its suite: `-n auto` reads the runner's core count, the household runner is shared and 28-core, and `PYTEST_XDIST_AUTO_NUM_WORKERS` is the knob — the caller stanza itself gains nothing, because the reusable exposes no workers input and a caller's `env:` does not cross into a called workflow.

## [2026.9.9] - 2026-09-09

### Fixed

- `workspaces.spec.ts`'s sole-membership assertions still expected `WorkspaceMenu` to render a chip naming the caller's own workspace and offer Members from it — the exact behaviour 2026.9.8 removed. It now asserts the menu renders nothing and reaches Members through the identity avatar's `onManageMembers` instead, matching the component it is testing. Caught stamping a downstream app against this tree (cadmus#109): the template's own spec would have failed against its own component.

## [2026.9.8] - 2026-09-09

### Fixed

- `workspaces.spec.ts` and `example.spec.ts`'s direct-backend `BACKEND` const now reads `<APP>_DEV_BACKEND_TARGET` first, the same env var `vite.config.ts`'s dev proxy already reads to redirect its own `/api` target — falling back to the copier-stamped `backend_port` unchanged. An app whose E2E backend cannot bind the interactive port (the flagship app's #780) no longer gets `ECONNREFUSED` from a spec hardcoded to a port nothing there listens on.
- `WorkspaceMenu` occupied top-bar space at phone width even for an org-of-one holding exactly one personal workspace, showing that workspace's own name back at it — the same class of defect as an unnamed `AppIdentity` handle. It now renders nothing for a single membership; Members stays reachable through `AppIdentity`'s new `onManageMembers` (`@poodle64/ui` 2026.9.4), wired in `+layout.svelte` for exactly that caller. For several memberships the trigger is icon-only below `sm` instead of a full-width name chip. `@poodle64/ui` floor raised to 2026.9.4 (design-system, the phone-shell defect programme, org-of-one follow-up).

## [2026.9.7] - 2026-09-07

The seams the fleet's exception registers proved the factory lacked (master-project#328), so a stamped app holds every factory file byte-identically and differs by its answers and its app-owned extension points.

### Added

- `app_hooks` seams: `API_PREFIX`, `mcp_auth`, `on_exit`, `rate_limit_key`.
- `create_app(settings=None)`; `openapi_enabled`; CORS only when an origin is configured; the OpenAPI title from `project_title`.
- `postgres_password_file`; `<APP>_GUI_DIR`; prefixed-first `<APP>_PORTCULLIS_URL`; scope-typed `proxy_trust` helpers.
- `compose.app.yaml` (compose `include`), `.github/image-smoke.sh` (the image gate's probe), `frontend/src/lib/api/app.ts` (the barrel's app half), a tail marker in `.prettierignore`.
- `app-web-server.ts` exports `workers`, `globalTeardown`, `apiPrefix`; `SLOW_PATHS` per-path timeouts; `realpathSync` on `fs.allow`; `User` typed from the schema.
- Copier answers `dark_first` and `density`.
- `variants.yaml`: the ratified permanent differences, read by both gates.
- `.envrc` sources `.envrc.local` and unsets the Anthropic keys.

### Changed

- `forwarded_allow_ips = ""`: `proxy_trust.py` owns the forwarded chain.
- The app service runs read-only with no capabilities; gunicorn's control socket moves to the tmpfs.
- The image build gates on the app's python-ci and security workflows and takes a `push-latest` input.
- ruff and ruff-format scoped to `^(backend|scripts)/`.
- `@sveltejs/vite-plugin-svelte` held below 7 until Vite 8.
- `api-common[telemetry]` floor 2026.9.1.

### Removed

- `template/.template-parity.json` and the hook that regenerated it: the parity manifest is now stamped per app from the app's own render.

## [2026.9.6] - 2026-09-06

The telemetry contract, closing poodle64/master-project#325 on the factory's
side. Every stamped app was carrying its own formatter, its own redaction
regexes and its own request-id contextvar — a private copy of a contract that
lives in `api-common` and moves without them, which is exactly how an app
silently falls behind it. `logging.py` is now one call into
`api_common.telemetry.configure()` and nothing else, and what an app emits is
the household line: one JSON object per record, `correlation_id` from the id
the caller sent, `trace_id`/`span_id` inside a span, to stdout. Verified by
rendering an app, resolving it against the household index and running its
suite: 92 tests, ruff, format and mypy green.

### Added

- **`api-common[telemetry]` and `redactyl-core` as backend dependencies**, pinned
  to the household's private index as an explicit named index
  (`core/supply-chain.md`). `redactyl-core` is api-common's redaction floor and
  transitive-only, but under an explicit index a `[tool.uv.sources]` pin reaches
  only a DECLARED dependency, so undeclared it resolved against PyPI and the
  whole lock failed. The Dockerfile's existing `netrc` BuildKit secret already
  covers the index; nothing new is passed to a build.
- **`instrument_app(app)` in `create_app()`**, so FastAPI server spans exist
  wherever `OTEL_EXPORTER_OTLP_ENDPOINT` is set and are a no-op where it is not.
- **`backend/tests/test_logging.py`**, covering the four things a stamped app can
  get wrong on its own: the line is one JSON object carrying the contract's
  reserved fields, `correlation_id` equals the `x-request-id` the client sent and
  does not outlive the request, the noisy loggers sit at WARNING, and a second
  `configure_logging()` stacks no handler. The line shape and the redaction floor
  are api-common's own suite's, not copied here.

### Changed

- **`logging.py` is one call.** The text formatter, the `_RequestIdFilter`, the
  four redaction regexes, the `redact()` helper and `request_id_var` are gone;
  what remains is `configure_logging()` and the version lookup it passes as
  `service_version`. The file is now `.jinja`, because the call names the app.
- **`RequestIDMiddleware` binds `api_common.correlation`'s contextvar** and clears
  it in `finally`. That is the one the shared formatter reads, so the app holds
  no second home for the id; the `x-request-id` echo is unchanged.
- **`_version()` moved from `main.py` to `logging.py` as `app_version()`**, since
  the log line needs the same lookup the OpenAPI document and the health surface
  already use — one source, three readers.

## [2026.9.5] - 2026-09-03

The tenancy surface, closing poodle64/master-project#291 on the factory's side: a
second household member could sign in to a stamped app and see an empty app,
and although the backend primitive had shipped on 20/08/2026 the grant that
fixes it could only be made by an API call carrying a UUID read off the
database, and a person who received one was then answered 409 by every request
with no control on screen to choose. Its own tag, like 2026.9.4, because
`copier` resolves this template by its latest tag and this is what the next
stamp must carry. Driven, not asserted: two signed-in identities against a
rendered app, each seeing only their own rows, then a grant made from the
screen, the chooser chosen from, and the shared rows appearing under the chosen
workspace — `tests/e2e/workspaces.spec.ts` and the scaffold's `example.spec.ts`
carry the drive, and it ran twice.

### Added

- **`WorkspaceMenu`, `WorkspaceChooser` and `WorkspaceMembers` in `src/lib/workspaces/`.** The menu sits in the shell's `context` slot for every caller — an org-of-one included, because the org-of-one is exactly who has to reach Members to make the first grant — and carries the active workspace's name, the switch as a radio group once there are two, Members, New workspace and Sign out. The chooser renders instead of a page while several workspaces are held and none chosen. The members surface lists who shares the workspace with their role, and for an owner adds a member from the people the app has seen, removes one behind a confirmation, and renames. All three are factory-owned and parity-gated; the stamped `+layout.svelte` and a new `routes/workspace/` mount them, and an app that calls a workspace "Household" passes `label` at those two mount points rather than answering a copier question — the `workspace_label` question the design proposed is not added.
- **`GET /api/workspaces/{id}/members`** (any member) and **`GET /api/users/`** (the three-field summary an owner grants from). The users router's line that there is no route to list other people is rewritten to say what the one listing is for.
- **`auth.needsWorkspaceChoice`, `auth.activeRole`, `auth.refreshWorkspaces()`** on the store, with unit tests.

### Changed

- **Only an explicit choice of workspace is remembered.** Selecting a sole membership is not a choice, and remembering it meant a person who signed in before being granted a seat reloaded into their old, empty workspace with the new one behind a menu — the original symptom, one grant later. Measured while driving the grant end to end; the store now forgets a preference that no longer resolves and asks when two are held and none was chosen.
- **The stamped layout does not render a page until the auth store has settled**, and keys the page on the active workspace, so a switch remounts the page and no page has to know a switch happened.
- **`playwright.config.ts` runs one worker.** The suite has one identity, and the tenancy specs change what it belongs to; two files running beside one another turned "the menu offers no switch" into a coin toss.

### Fixed

- **Two concurrent first-sight requests raced to create the same user, and one 500'd.** The SPA opens with a pair of calls; on a person's very first load both found no row and both inserted, Postgres refused the loser, and the store loaded a user with no memberships until a reload. `upsert_from_identity` now inserts inside a savepoint and, refused, reads the row the winner made. Reproduced deterministically in `test_workspaces_api.py`, and live: six fresh identities, both calls fired concurrently, twelve 200s, six recoveries logged.
- **The scaffold home page fetched with a bare `fetch()`**, so it never carried the workspace header and would be answered 409 for anyone holding two memberships. It goes through the api client and names the workspace it counted in.
- **A fresh stamp failed its own stylelint on two lines the factory ships.** `stylelint-config-standard` 40 checks at-rule preludes, and `@apply border-border outline-ring/50` is a list of Tailwind utilities, not a prelude; `at-rule-prelude-no-invalid` now ignores `@apply`. The one comment in `app.css` without a blank line before it gets one, so the pre-commit `--fix` stops rewriting the file on every app's first commit.

## [2026.9.4] - 2026-09-03

A same-day follow-up to 2026.9.3, which is its own tag rather than a fold into
that entry because `copier` resolves this template by its latest tag: an
untagged fix is not reachable by a fresh stamp.

### Fixed

- **Four factory files could never match the app they name.** `check-template-parity.py` normalises an app's own name to `APP` wherever it appears, so a template comment naming one app hashes differently in that app alone — the file is byte-identical and the gate reports drift, in the one repo whose session cannot see why. The template's own `.pre-commit-config.yaml` has carried the rule since 2026-08-25 ("Never name a specific app in a template file"); four files broke it anyway, and one of them was added in 2026.9.3 that morning. Measured while re-stamping earworm: it took `vite.config.ts` verbatim and still failed the gate, on one comment line. `vite.config.ts` cost earworm, `app-proxy.ts` cost earworm, portcullis, the flagship app and library, `.pre-commit-config.yaml` cost the flagship app, and `compose.yaml` cost mission-command and eight. The anecdotes keep their evidence and lose the names.

  Two related occurrences are NOT prose and stay: the household registry and package-index hostnames in `docker-image.yaml` and the `Dockerfile`, and `PORTCULLIS_URL`/`PORTCULLIS_SIGNET_IDENTITY` in `vend.py` and `dev-identity.ts`. Those are real identifiers, so the fix belongs in the normaliser, which already carries this exact carve-out for `portcullis_url`'s VALUE and needs the household domain and the env prefix beside it.

## [2026.9.3] - 2026-09-03

The five template gaps the 03/09/2026 canonical-conformance measurement found:
each was a factory defect rather than an app preference, and the evidence in
every case was several apps independently writing the same exception reason.

### Added

- **A global search affordance in the stamped shell, wired to the command palette.** `canonical-app-shape.md` requires one in the top bar and `@poodle64/ui` ships both halves — `AppShell`'s `onSearch` hook and the `CommandPalette` it opens — but the factory composed neither. Measured across the fleet: casefile, earworm, mission-command and core-memory had each written the same handful of lines for themselves, and eight, library and pebblestone had no top-bar search at all, in breach through no fault of their own. Three lines in `+layout.svelte` close it.

  Deliberately NO app-owned commands module. `frontend/src/routes/` is domain code the parity gate already frees, so an app adds palette ACTIONS in the layout itself — and exactly one app in the fleet has any, which is not enough consumers to earn a seam and a sanctioned-file entry. `tests/e2e/shell.spec.ts` drives the affordance rather than looking at it: a search button wired to nothing is identical in a screenshot, which is how three apps shipped an empty top bar with nothing going red. That spec is the factory's, not the scaffold's to delete.

- **`frontend/app-proxy.ts` — the one seam on `vite.config.ts`.** Six of nine apps held an exception on the whole ninety-line file and three named this exact gap independently: the factory's proxy stanza has a single anchored `^/api/` key and nowhere for an app whose backend answers elsewhere. earworm proxies the ListenBrainz-compatible surface its `app_hooks.py` mounts at the root; portcullis proxies five broker prefixes and uses `/api` for none of them; the flagship app and library each add `/mcp`. `appProxy(backendTarget)` returns extra entries merged BESIDE the factory's `^/api/`, never over it — that entry carries the dev identity headers the human surface authenticates with, and replacing it 401s every call.

- **`appPreconditions()` in `frontend/tests/e2e/app-web-server.ts`.** `global-setup.ts`'s own header invited app-specific preconditions for weeks while the file was owed byte-identical, and four apps excepted the whole file rather than argue with it — eight to pre-warm chart routes past Vite's cold dependency-optimisation cost, cadmus to warm seventeen routes twice. It runs AFTER the database-environment guard passes and never before: a precondition that seeds must not touch a database not yet proved throwaway. It joins the file `canonical-app-shape.md` already sanctions for this suite's app-owned half rather than a new one, so it works on the next stamp rather than after a governance line lands.

  The promotion the report asked for is already in the factory: `46385ac` took the non-production guard and `575263d` the IPv4/IPv6 probe, and both are stronger than the versions cadmus and the flagship app converged on, which use a single-family `fetch`.

- **An app-owned tail on `.pre-commit-config.yaml`, and it is enumerated rather than open.** This was the single most-drifted file in the fleet: all four repos whose Canonical Shape gate was red on `main` failed on this file alone, and three more excepted the whole file to carry one hook each. Every one gave the same reason — pre-commit has no include directive. `canonical-app-shape.md` §Extension Points already answers that and says a file in this position needs no new mechanism and no code change: the terminal marker `.gitignore`, `Dockerfile` and `.dockerignore` carry, which `check-template-parity.py` truncates at for any file. the flagship app has been running the marker on this very file since 27/08.

  A tail where anything may be appended is close to no constraint at all, so three things hold below the marker and `check-canonical-shape.py`'s new `pre-commit-tail` check enforces them rather than the comment asking nicely: only `- repo: local` entries; no top-level key (YAML takes an `exclude:` at column 0 down there and it silently disarms every factory hook ABOVE the marker); and no re-declared hook id, which is the only way a YAML list can soften an earlier entry.

### Fixed

- **A hyphenated app shipped two names for one container.** `compose.yaml` rendered the service from `package_name` (underscored) and `container_name` from `project_name` (hyphenated). For a one-word app the two strings coincide and nothing shows; mission-command shipped service `mission_command` beside container `mission-command`, and `canonical-app-shape.md` §Service and container naming requires one hyphenated string for both, saying of this exact mismatch: "fix it in the template, not per app". Verified on a stamped `reference-render`: service == `container_name` == `reference-render`. The invariant now also has an instrument — master-project's `compose-naming` check, which had never existed, so the one live mismatch had to be found by a person reading nine compose files.

- **The dev proxy dials the literal `127.0.0.1` rather than `localhost`.** The dev backend binds `0.0.0.0` (`gunicorn.conf.py`, `.vscode/launch.json`), which is IPv4-only, while `localhost` resolves to `::1` first on a Linux container and a Node dial to a bare hostname is not guaranteed to fall through. Landed on that construction — a literal cannot be worse than a name against an IPv4 bind — rather than on earworm's CI-image measurement, which was not reproduced here. The underlying asymmetry did reproduce on a workstation while verifying this release: `vite preview` bound `[::1]` only, and a dial to `127.0.0.1` was refused.

- **`pageTitle` is wrapped to prettier's print width.** A hyphenated app's `project_title` pushed the single-line `$derived` past 100 columns, so a fresh stamp of one failed `pnpm lint` on its first commit. Invisible in the eight one-word apps, like the compose defect above.

## [2026.9.2] - 2026-09-03

### Changed

- **Every stamped workflow declares a `concurrency` group, so a superseded run stops holding a runner the next one needs.** Runners are allocated per repo (a personal account has no org pool), so a queued job with no verdict left to give directly delays a real one — measured 02/09/2026, six queued runs on six successive `main` SHAs in one repo while another's release image build waited. The split is by workflow class, per `rules-library/core/ci-workflow-standard.md`: `canonical-shape`, `frontend-ci`, `python-ci` and `security` cancel a superseded run; `docker-image` and `cleanup-container-images` serialise and finish, because killing a half-done registry push or version delete leaves a partial artefact. `cancel-in-progress: false` still bounds the queue — GitHub keeps at most one pending run per group. `auto-label-issues` gets no group; a ref-keyed one would collide across every open issue.

  Gated files, so an app takes it with a `copier update` plus the re-stamped manifest — both halves, or the parity gate lies.

### Fixed

- **The stamped mypy gate reports its OWN verdict when mypy crashes, instead of the filter's.** The hook was `bash -c 'cd backend && uv run mypy src | uv run mypy-baseline filter'`. bash reports the LAST stage's status, so the gate took `mypy-baseline filter`'s verdict — and the filter exits 0 on empty stdin. A mypy that died with an `INTERNAL ERROR` therefore produced a green type gate: a commit whose type-checker never ran passed it. Measured 02/09/2026 in a stamped app, mypy 2.3.0 crashing on a cold cache inside a dependency under `.venv` — `pre-commit run mypy --all-files` printed `Passed`, and the same pipeline run by hand exited 0 with the crash banner scrolling past on stderr. Every stamped app ships an empty `mypy-baseline.txt`, so the filter has nothing to say and this is the shipped behaviour, not an edge case.

  `set -o pipefail` is not the fix, and the hook's own comment had already rejected it correctly: mypy exits 1 on every error it finds, including the banked ones the baseline exists to permit, so pipefail would fail the gate on exactly the debt it was added to allow. mypy's exit CODE is what separates the two — 0 and 1 are `mypy-baseline`'s call, 2 and above (a usage error, an `INTERNAL ERROR`, or `uv` failing to launch mypy at all — all three measured at 2) are nobody's. The hook now exits with mypy's own status on 2 or above and reprints mypy's stdout, which carries the errors-so-far dump and, with `--show-traceback`, the traceback; the `INTERNAL ERROR` banner itself is on stderr and reached the terminal all along.

  The same shape sat in the shared `python-ci.yaml` reusable every stamped app's Python CI calls, where the runner's default shell for an unqualified `run:` is `bash -e {0}` and carries no `pipefail` either — fixed in master-project `906198e9`.

- **`backend/mypy-baseline.txt` joins `_skip_if_exists`, so a `copier update` cannot wipe an app's banked type debt.** It is the fourth file of a class the other three already handle — shipped empty, grown by the app, and never to be overwritten by an update: `frontend/.design-craft-baseline.json`, `frontend/.ui-drift-baseline.json` and `frontend/eslint.debt.js`. It was missed when they were added.

  The same omission cost a parity point on the governance side, where `canonical-app-shape.md`'s sanctioned-per-app block requires a superset of this list: the factory ships the mypy-baseline ratchet AND an empty baseline, so byte parity is unsatisfiable for any app that banks a finding. Latent across the fleet until an app actually banked one — every other stamped app carries an empty baseline and matches. Fixed in master-project `b6a7c897`.

## [2026.9.1] - 2026-09-02

### Changed

- **The four household commit gates are named as PATH commands, not as a path into the master checkout.** A stamped app's `.pre-commit-config.yaml` reached `check-pii` and the three handoff gates through `.claude/hooks/master/precommit/*.py` — a relative path that escaped the app's own root. The template dropped its own `.claude/hooks/master` symlink in the same series, so a freshly stamped app named a file that did not exist and its gate did not run; a public app also shipped a private path to everyone who cloned it. The entries are now `household-precommit-{pii,handoff-tracking,handoff-status,handoff-retention}`, provisioned per machine by the same home-manager module that delivers `~/.claude/rules`, and the wrappers exec the live scripts so a tightened gate still reaches every app on its next commit.

  The same shape took the gates down in 22 repos on 02/09/2026 — a sweep had measured only that no Claude Code *session* needed the link, and pre-commit is not a session. Nothing in a stamped tree now points outside itself.

## [2026.9.0] - 2026-09-01

The number the previous block was waiting for. Everything below landed after `v2026.8.15` was tagged on 2026-08-19 and went unnumbered because `core/git-workflow.md` §Release Cadence earns a version by reaching a consumer, and the stamped apps had taken these by direct convergence rather than by `copier update`. That stopped being true today: `mission-command` reached for a `copier update` and found the newest TAG older than the files it already carried — `.envrc` among them — so an update to it would have taken the app backwards. A tag nobody can update to is not a release. This one carries all of it, and it is September, so the counter resets (`YYYY.M.x`).

### Fixed

- **The `$app/forms` `enhance` mock intercepts submit, instead of swallowing every submission (#14).** The factory's stub returned `{ destroy(){} }` and never listened for `submit`. `sveltekit-ui-patterns.md` requires `sveltekit-superforms` with `SPA: true` for every form, and superforms' `use:enhance` WRAPS SvelteKit's — so under the factory's mock the submit callback was never invoked. Nothing threw; the assertion simply waited for a call that could not come, and the failure read as a component bug. Measured in a stamped app: 17 form-submit assertions across 6 spec files.

  The factory does not itself depend on superforms, which is why this went unnoticed for as long as it did — it ships the mock every app following the mandated pattern then relies on. Promoted from the app that had grown the working version, with `app-forms.test.ts` added so the mock now has coverage of its own: restoring the inert stub fails 3 of its 5 cases.

- **`extractApiError` can carry a caller-supplied fallback, returns a required `description`, and renders the backend's `details` (#14).** The signature was `(error, status?)` returning `description?: string`. Two problems, both measured in a consuming app: the optional description pushed a `?? 'something'` onto every call site so each invented its own wording, and there was nowhere to put the message the caller already knew ("Failed to load invoices"). Reverting that app to the factory's copy produced 155 type errors across 65 files.

  It is now `(error, fallbackTitle = 'Error', fallbackDescription = 'An error occurred')`. **`status` leaves the parameter list** rather than moving to an options object: openapi-fetch hands most call sites the bare parsed body with no status on it at all — the status lives on the sibling Response this helper never receives — so the parameter was unusable at the majority of call sites while the fallback was wanted at nearly all of them. The `{ status, body }` wrapper some call sites construct by hand is read instead, which is where a status actually is. No app outside the one this came from passed a second argument in app code; the only `status` second-arguments in the fleet were in this file's own shipped test.

  It also now renders the backend's structured `details` mapping (`formatErrorDetails`, exported), a proxy's HTML error page, a plain string body, and both body shapes — none of which it could reach before, and the first of which is the factory's OWN backend contract (`exceptions.py` `_build_error_response` emits `{error, message, details?}`) going unrendered.

- **The error envelope stays `{ error, message }`, and the reason is recorded rather than left to be re-litigated (#14).** The promotion this came from also proposed the consuming app's `{ title, detail }` envelope at 504/503. Rejected on measurement: `exceptions.py` emits `{error, message, details?}`, so the factory's synthetic body is deliberately the SAME shape a real backend error has — a call site cannot tell an unreachable API from a genuine 503, and needs no second branch for it. `{ title, detail }` would have been a fifth shape for `extractApiError` to special-case. Convergence here runs the other way.

- **The timeout middleware's `onError` timer clear is documented as the belt it actually is, not the braces it claimed to be (#14).** The comment said `onResponse` never runs when fetch rejects, so without this hook the timer leaks on every network failure. Measured against openapi-fetch 0.17: `onError` runs in REVERSE registration order and breaks at the first hook returning a Response, so the normaliser registered last wins and this hook never runs at all as the stack stands. The timer is cleared by `onResponse`, which does run — the normaliser turns the rejection into a synthetic Response and the `onResponse` pass proceeds over it normally.

  The hook is kept (it is what would clear the timer if an app dropped the normaliser or reordered the stack) and the prose now says which half is load-bearing. `client.test.ts` asserts the OUTCOME — no pending timer after a rejection, an abort, or a success — rather than which hook delivered it, so a reorder cannot silently reintroduce the leak: removing both clears fails 3 of its 5 cases, removing only the `onError` hook fails none.

- **A freshly stamped app no longer fails its own `pnpm lint` for the length of its description.** `+page.svelte` rendered `<PageHeader title=... subtitle=... />` on one line, and both values come from copier answers — so the tag's width is this app's name plus its one-line description. An app with a long sentence stamps past prettier's print width and fails `prettier --check` on a repo nobody has touched yet, while a terser app passes. Exactly the length-dependent trap `main.py` already records against its own description constant, one surface over. Pre-wrapped, so prettier leaves it alone at any length.

- **`main.py` passes a `version`, so a stamped app's OpenAPI document stops claiming `0.1.0` (#12).** `FastAPI(...)` was constructed without `version=`, and FastAPI's default for that argument is the literal string `"0.1.0"` — so every app the factory has stamped serves an `info.version` that is not merely absent but WRONG, while the app itself is CalVer. That is the worse failure of the two: an absent value is read as unknown, a present one is believed.

  It is believed by machines, not only readers. Where an app commits `docs/development/openapi.json` under a currency gate, the wrong version is published; the same document generates `frontend/src/lib/api/schema.d.ts` and any client built from the spec, so the claim propagates into the artefacts a consumer actually reads.

  `_version()` resolves it from the INSTALLED package metadata — the identical lookup `GET /api/system/health` has always done — so this adds no second source of truth for the version and needs no copier answer: `backend/pyproject.toml` stays the one manifest, and the health surface and the spec cannot drift apart. The `PackageNotFoundError` fallback covers an uninstalled source tree only.

  Retires the FACTORY GAP exception the broker app recorded against its own `main.py`, which had carried this helper alone since 2026-08-19 and named the factory as the place the fix belonged. **The nine stamped apps keep the wrong version until they re-stamp** — it is one file, and `main.py` is parity-gated, so it reaches them by ordinary convergence.

- **The ephemeral Postgres is stopped by `atexit`, because testcontainers kills its own reaper on the way out (yggdrasil#276).** `conftest.py` deferred every unclean exit to the reaper sidecar, and the reaper is not there for most of them: `testcontainers.core.container` registers `Reaper.delete_instance` with `atexit`, and that handler STOPS the Ryuk container — so on any exit that runs Python's shutdown, testcontainers destroys the reaper before it can reap. Ryuk only ever covered a hard kill.

  The window is real because the container starts at IMPORT and the stop was late: `pytest_sessionfinish` is not reached by a usage-error exit (code 4 — a conftest or collection failure), and a cancelled CI job lands in the same place, since the runner signals and Python turns that into a clean shutdown. Measured on the fleet's runner: nine orphaned containers over three weeks from one stamped app, and sixty more on the workstation, fifteen still running, each pinning image layers and an anonymous volume. Reproduced against the real failure — before, three containers left RUNNING; after, zero.

  So the stop is registered with `atexit` beside the `start()` it undoes. Registered after the reaper's own handler it runs before it (LIFO), so the container goes while Ryuk is still alive to catch anything missed, and a SIGKILL still falls through to Ryuk as before. It claims the container out of its global first, so `pytest_sessionfinish` and the atexit path cannot both act on it and a second call is silent rather than a NotFound traceback on exit.

  **The nine stamped apps do not have this yet** — it reaches them by convergence, one file, and every one of them leaks the same way until it does.

- **`config/vend.py` reaches a warmed SESSION credential, and signs through a signet agent when it cannot reach the hardware itself.** Two additions, both strictly additive — an app that sets neither environment variable behaves exactly as before.

  `vend()` covers a STATIC credential, whose value is one field written to a file. A session credential is not reducible that way: `signet vend-to-file` yields only `access_token`, while the identity constants a signing client needs sit under `material.connection`. `vend_envelope(name)` reads the same door the rest of the estate's consumers use — `GET /v1/credentials/{name}` — attesting through `signet auth`, and returns the parsed envelope. It carries secret material: hand it straight to the client that needs it. Nothing in the module renders a response body; a failure surfaces the HTTP status and the broker's own error token only.

  `SIGNET_AGENT_SOCKET` is the second. A container has no path to the host's YubiKey, so the host runs ONE `signet agent` owning the token and binds a Unix socket per consumer, each pinned to that consumer's own PIV slot — the shape every containerised consumer on the fleet already uses. Unset on a workstation, where signet reaches the Secure Enclave directly and this changes nothing.

  Promoted from the flagship app, which had carried both since its live broker surface landed and had been failing template parity on this file. Nothing about either is one app's: any app consuming a brokered session needs the envelope, and any app that ships in a container needs the socket.

- **A typed exception's chained cause and structured `details` now reach the log.** `_log_exception` in `exceptions.py` logged the class name, the message and `exc.context`, and dropped the other two things that say WHY the exception was raised. Every raise site across these apps writes `raise SomeError(...) from exc`; none of that chain reached stdout. Measured in the flagship app on 27/08/2026: both live broker endpoints answered 502 for two hours while the logs said only `BrokerUnavailable: Live IBKR figures are unavailable`, and the actual cause — `signet is not on PATH`, carried on the `VendError` underneath — had to be recovered by shelling into the container.

  `exc.details` is the sharper half: it already ships in the JSON error body, so a caller could read the diagnostic the operator's own log could not. That asymmetry is the defect, not a precaution.

  Both now reach the log — the cause via `exc_info` so it renders under the plain formatter too, where a structured `extra=` key is simply not printed. `exc_info` is passed only when there IS a cause, so a self-contained 404 still logs as one line. Nothing leaks by it: `logging.py`'s formatters run `redact()` over the fully rendered line, traceback included, and Python renders no frame locals.

- **The `/mcp` gate test drives a tool it owns, so an app that deletes the scaffold no longer fails a factory test (master-project#274).** `tests/test_mcp_auth.py` reached a tool body by calling `health_check` — which lives in `mcp/server.py`, a file `canonical-app-shape.md` §Extension Points gates on SHAPE precisely because it enumerates the app's own dispatchers. Deleting the scaffold is what the factory intends, and doing it failed a test the app inherited from the factory, so the only route to green was a permanent parity exception on the factory's own file (the flagship app, 2026-08-25) — the file was unconvergeable by construction for every app that had done the right thing. Measured: portcullis registers no `health_check` at all, and the flagship app replaced it with a liveness probe returning `{status, checks}`, so there was no `actor` to assert on.

  The three end-to-end cases now register `auth_gate_probe` themselves, onto whatever server the app builds, by patching `main.create_mcp_server` — a name `main.py` is owed byte-identical, so it is there in every app. The probe **gates nothing**: it never calls `resolve_actor()`, it echoes the `x-client-id` the bearer gate wrote and returns. That makes the two refusal cases a strictly stronger statement than the scaffold could make, because the scaffold gated ITSELF: with `ActorGateMiddleware.on_call_tool` neutered, the old file lost only its pure-unit middleware test while both HTTP refusals still passed (measured in cadmus), where the new file loses all three. `test_registered_identity_reaches_the_tool` now asserts the identity the GATE resolved rather than an actor id, which `config/actors.yaml` owns per app.

  The clients also move from `http://test` to `http://localhost`, the host `tests/test_mcp_stateless.py` already documents: an app whose `app_hooks.register` adds a trusted-host middleware answered the made-up host with 400 before routing, which cost the flagship app a second edit — to `app_fixtures.py` — before it could even reach the scaffold failure.

  Proven to still fail: neutering the allow-list turns 3 of 16 red (`nobody-in-the-allow-list` and `local-console` both reach the tool body); leaving the surface open in `require_bearer_auth` turns 12 of 16 red. Green at 16/16 in the six apps that owe the file — cadmus, casefile, earworm, eight, the flagship app, mission-command — with seshat and portcullis covered by their existing `mcp/auth.py` exceptions.

- **The SQLAlchemy dialect is named once, in `config/sections/database.py`, and the test-server guard reads it.** `DatabaseSettings.database_url` and `tests/support/explicit_server_guard.py` each hard-coded `postgresql+psycopg://` behind a comment telling the next editor not to change it — a convention, not a mechanism. An app pinning a different driver corrected one literal and left the other, so every run setting the `*_TEST_POSTGRES_*` quartet died inside the guard with `ModuleNotFoundError` before reaching a single test. Nothing caught it: the ephemeral-container path never enters that function, no CI job sets the quartet, and the unit test asserted the broken literal. Both now build from `SQLALCHEMY_SCHEME`, and the test asserts the RELATIONSHIP the guard's docstring claims rather than a literal — which is also what lets an app legitimately pinning another driver stay byte-identical on both factory files instead of editing them and going red. Found in portcullis (psycopg2-binary, `deps:psycopg` exception on record pending portcullis#173).

### Added

- **ESLint runs in pre-commit, closing the third instance of "a gate that runs only in CI is a gate the local loop cannot see".** The stamped `.pre-commit-config.yaml` had prettier and stylelint but not ESLint, while `pnpm lint` is `prettier --check . && eslint .` — so a lint error could only ever be discovered by CI, after the push. Measured 2026-09-01 in a stamped app: a `@typescript-eslint/no-this-alias` violation in a *test* file put Frontend CI red for five days across nine consecutive runs, from the commit that introduced it to the one that fixed it.

  The cost was not the red badge. `pnpm lint` is CI's FIRST step, so for those five days stylelint, `svelte-check`, both design gates and 582 unit tests never ran on `main` at all — one red step hid five green ones, and the repo had no signal that anything behind it still worked. The same shape had already been paid for once: stylelint was added to pre-commit on 2026-08-21 after a `root-font-size` sweep put nine apps' Frontend CI red for a day over one missing blank line.

  Deliberately no `--fix`. Prettier and stylelint are formatters, so auto-applying them is safe; ESLint carries semantic rules whose fixes rewrite code that should be read first, and the violation that prompted this one was not auto-fixable anyway. Flags are kept to none so the hook matches CI's bare `eslint .` exactly — a local gate stricter than CI is its own kind of broken. Verified by driving the hook's own entry line against a file carrying the real violation: config resolves from `frontend/`, the rule fires, exit 1.

- **A factory file must never name a stamped app, and the parity checker is why.** `normalise()` rewrites an app's OWN name to a placeholder before hashing, so a comment in a factory file naming one app hashes differently in that app than in the reference render — the file is unconvergeable there by construction, and that app's only route to green is a permanent exception nobody can retire. Found the same day the `safe_log_context` promotion landed carrying "Measured in the flagship app": the file was byte-identical to the factory's and still failed parity in the one app it was measured in. The note now says "a stamped app" and records the trap in place, beside the code it constrains.

- **The factory ships the workspace primitive — the noun the fleet was missing between "person" and "everyone" (master-project#291).** Two apps had answered the gap in opposite wrong directions: one scopes every domain row to whoever created it, so a second household member signing in through the same SSO sees an empty app, and one scopes nothing at all. Both are the same missing noun — a set of people who share a body of data. The template now stamps `api/users/` (the local projection of the identity provider's account) and `api/workspaces/` (`Workspace` + `WorkspaceMembership`, many-to-many, membership an explicit row an owner writes rather than anything the app infers from two people sharing a proxy).

  Scoping is a mechanism rather than a discipline, which is the whole point. A model carrying `WorkspaceScoped` is filtered by a `do_orm_execute` hook — SQLAlchemy's documented global WHERE/ON criteria recipe, so it propagates into relationship and lazy loads — and stamped by a `before_flush` hook, so a service writes no filter, takes no caller id, and has nothing to forget. Both hooks FAIL CLOSED in every environment: a session nobody bound raises `UnscopedQueryError` on contact with a scoped model instead of returning every workspace's rows, so the failure mode of forgetting the dependency is an exception rather than a leak. A genuinely cross-workspace read goes through an explicit, greppable `unscoped()` block. Verified by neutering the select guard and confirming three tests fail; the isolation test and its shared-visibility twin are the defect's own regression test, driven through HTTP as well as at the session.

  Postgres RLS stays deferred with its trigger named — with every workspace held by mutually-trusting household members its value is near zero against permanent GUC-through-the-pool costs — and the schema is RLS-ready by construction, one column and one policy per table.

  Two things that look like exemptions and are not. A CHILD table takes the mixin too, `workspace_id` denormalised down: the criteria hook cannot see a model without the mixin, so "reached only via a scoped parent" is a discipline claim inside a design whose thesis is that discipline does not work. A SHARED TAXONOMY splits into a global table plus a workspace-scoped additions table, rather than one table with a nullable owner meaning "everyone's" — a nullable access predicate is a silent visibility rule. `db/registry.py` carries `WORKSPACE_EXEMPT` with a reason per entry, and the registry test fails on a model in neither bucket the day it is written.

- **Module entitlements gain a read/write grade, default-deny (`entitlements.py`).** A bare `<module>` key grants read; mutation needs `<module>:write`. The inverse re-provisions nothing on cutover day and was rejected for exactly that convenience: forgetting `:read` would silently hand out ledger write, where forgetting `:write` produces a 403 someone reports. `is_admin` deliberately does not bypass the gate — that is how it becomes the super-role every authorisation question ends up asking — and there is no first-user-becomes-admin bootstrap, because on a fresh database that hands admin to whichever caller arrives first, which can be a machine.

- **Identity header names are configurable (`config/sections/identity.py`).** `proxy-delegated-auth.md` has always required it; the template had them as literals. Identity is consequently read from `request.headers` rather than through `Header(alias=…)`, which needs its alias at function-definition time.

- **The factory ships the admin slice, and the admin gate lives at the identity provider (master-project#288).** Four apps had each hand-built an admin area; their genuine common core — list the people the app has seen, refuse one locally — is now `api/admin/`: a paginated, searchable projection of the local user records, and a PATCH that flips `is_active`, with the one lockout the app can see coming (deactivating yourself) refused by name. Everything else those areas carried was either that app's own domain (cadmus's module visibility, the flagship app's diagnostics and config summary, portcullis's provider connections — all stay put) or a rebuild of something Authentik already does, and the rebuilds are dropped rather than promoted: admin-created user rows lose to just-in-time provisioning (the provider is the directory), admin role-granting routes lose to granting the entitlement in Authentik, and app-issued API keys — built independently in two apps, hashing and expiry and rotation UI and all — lose to Authentik's own App Passwords (measured 2026-08-21, `core/operable-by-the-operator.md` §Use the Tool As Intended).

  The gate is the reserved `admin` module through the existing entitlement machinery — `require_module("admin")` on the router, `admin:write` on mutation — never a stored flag and never a second header-parsing mechanism beside the one the factory already has. A boolean column was the majority pattern (three of four apps) and loses anyway: it needs bootstrap machinery on a fresh database (where the first caller can be a machine), it keeps working after the operator revokes it at the provider, and it is a second answer to a question `entitlements.py` already answers. tapestry's provider-asserted `tapestry-weavers` role was the pattern that survived contact with production, and the entitlement form of it means admin read/write grades, SPA nav-hiding via the existing `auth.can('admin')`, and per-app provisioning all come from machinery that already exists.

- **There is deliberately NO `api/auth` slice, and the absence is now stated where an app would add one (`api/main.py`).** Three apps had each hand-built one; every part of them maps onto factory files that already ship — identity resolution (`api/users/dependencies.py`), module access (`entitlements.py`), the machine surface (`mcp/`), the header names (`config/sections/identity.py`), sign-out (the SPA store's redirect to the outpost) — or onto the dropped API-key rebuild above. the flagship app's `/auth/validate` probe existed for API-key callers to pre-check credentials, so it goes with them; portcullis's own OIDC relying party stays its own, because a secrets broker cannot depend on the proxy it protects. An auth slice in a stamped app is a rebuild of one of the files above, not a gap.

### Changed

- **`users.is_admin` is dropped and `users.display_name` arrives (migration `c3f8a52d7b16`).** The flag had no grant path — no bootstrap (rejected above, deliberately), no granting route — so it could only ever be set by hand in SQL, which is the tell that it was the wrong mechanism: the admin gate is the provider-asserted entitlement now, and a stored copy of a revocable grant is a revocation that has to wait for a sync. `display_name` is the third display field the outpost already sends (`x-authentik-name`), re-synced every request like username and email; three apps had answered it three ways (`display_name`, `display_name`, `first_name`/`last_name`) and the field the header actually carries wins.

- **The one machine-local file moves back to `backend/.env`, because two of its three consumers are not shells.** The `.envrc.local` decision recorded below got the principle right — one place, never two — and picked the wrong place. `.envrc.local` is a shell file that only a shell can read, and only one of the three things needing these values is a shell: `.envrc` exports them for the terminal, the `.vscode` launch configurations name `${workspaceFolder}/backend/.env` as their `envFile`, and `compose.yaml` declares the same path as a required `env_file`. So every stamped app shipped a `Backend: Dev` configuration pointing at a file the factory had stopped producing, in a repo whose `compose.yaml` could not come up either. Measured 2026-08-19: zero of nine apps held a `backend/.env`, and cadmus's backend refused to start under the launch configuration with `POSTGRES_PASSWORD is required` — the operator's reported symptom, reproduced. `.envrc` now does `dotenv_if_exists backend/.env`, `backend/.env.example` becomes the single documented example (the file was never deleted when its role was taken away — the tell), and `.envrc.local.example` is gone.

  Four consequences worth recording. The example no longer carries `POSTGRES_HOST`/`POSTGRES_PORT`, because dotenv loads AFTER `.envrc`'s committed exports and would override the fleet address with `localhost` — a wrong host does not fail, it reaches a different real database. `.envrc` bootstraps the file from the example when it is absent, so compose's required `env_file` never breaks a fresh clone before the app can say what is missing, and it carries across any key the example has grown since a checkout's env file was written — without that a new setting is silently absent from every existing clone, and a REQUIRED one surfaces as a process that will not start, the same failure one release later; key names alone leave that pipeline, values are appended by `grep`, never printed. `.envrc` names any unset required value on directory entry, where the fix is, rather than leaving it to surface as a pydantic error at the first request or a debugger that exits without printing. And the frontend launch configuration takes the same `envFile`: `pnpm dev` under the node debugger cannot see direnv either, and `dev-identity.ts` refuses to start without an identity.

  `.envrc`, `.vscode/launch.json` and `.vscode/tasks.json` are now byte-parity-gated as ONE unit, because they only work together and un-gated they drifted apart in silence — four apps still carried a `.envrc` shape the template had left behind two releases earlier. `backend/.env.example` is deliberately NOT byte-gated: it carries the app's own required settings, so demanding a byte-identical copy is the test that relocated `deps.py` out of that set. It is gated for COMPLETENESS instead, by `check-canonical-shape.py`'s new `env-example-complete` check — every `BaseSettings` field with no default must appear as a key in it. That check found the flagship app's `LITELLM_VIRTUAL_KEY`: required, undocumented, and the second of the two values standing between a fresh clone and a running dev server.

- **The stamp stopped parametrising what every app answers the same way (#6).** A question every app answers identically is not a parameter; it is a fork nobody took, kept alive at the cost of conditional surface. `has_frontend` gated 20 conditional sites across nine files — the whole SvelteKit stack, the design gates, the frontend CI caller — and all nine apps answered `true`, while `canonical-app-shape.md` §Src-layout and §SPA both declare a top-level `frontend/` and a backend-served SPA flatly. The template was offering an opt-out its own governance does not. It is gone, and both conditionally-named paths become plain ones. `package_name` is derived rather than asked (nine apps, nine distinct values, zero overrides of the default), and `postgres_host` is now required — left optional, three of nine answered blank and their dev path fell through to a code default pointing at localhost, which is nowhere. Retiring the `package_name` question had one consequence worth recording: copier does not write a `when: false` answer, and the parity gate resolved `{package}` from exactly that answer, so a fresh stamp reported 19 template files MISSING while being byte-perfect. The gate now derives it the same way the template does, preferring a recorded value where one exists.

- **The dead dotenv wiring is gone (#6).** `config/paths.py`'s `env_file()` and the five settings classes declaring `env_file=env_file()` resolved to a `backend/.env` present in zero of the nine repos, so pydantic silently fell back to the process environment — which is where configuration actually comes from: `.envrc` and the gitignored `.envrc.local` in dev, and `compose.yaml`'s own `env_file` entry at deploy time. That entry is untouched; it is what populates the container's environment in the first place. This removes machinery, not behaviour. The stamped README's install step now points at `.envrc.local.example` rather than the dotenv it was telling people to copy.

  Two traps surfaced only by rendering, both invisible in the source diff. Stripping the jinja conditionals first left behind the blank lines the `{%- -%}` whitespace-control markers had been trimming, then over-corrected and ate blanks the undashed `{% if %}` tags had preserved — six spurious lines each way, two of them in parity-gated files where a stray newline is a changed hash and a fleet-wide failure. And removing the dotenv import left three settings sections with four blank lines before the class: the jinja source is not linted here (ruff sees `.jinja`, not Python), so it passed unnoticed and would have surfaced only in the stamped app, where `ruff format --check` gates a file the app may not edit. Both were caught by rendering a probe and comparing it against one stamped from the previous tip, which is the only comparison that sees them.

- **A gate now catches the shadcn colour surface breaking — the one class of failure every other gate is blind to (#2).** `src/app.css` carries two load-bearing lines, and deleting either leaves `build`, `lint`, `lint:css` and `check` all passing while `bg-card`, `bg-muted`, `bg-accent`, `bg-popover` and `border-input` compile to no rule at all: no error, no lint hit, no failing test, just classes in the DOM with nothing behind them. That is poodle64/design-system#3, which reached every app in the estate before anyone saw it; v2026.7.2 fixed the propagation and added nothing that would catch a recurrence. The two lines fail DIFFERENTLY, which a first version of the check learned the hard way — it asserted a fixed candidate list and passed happily with the `@source` deleted, because that line governs SCANNING, not registration. So the gate asserts each on its own terms: compile the five semantic utilities and require a real declaration from each (the `@import`), then read Tailwind's own resolved `compiler.sources`, require one to cover the package, and require its classes to compile (the `@source`, whose absence empties that list entirely while every named utility still resolves). Proven in both directions before being trusted, and again after a working-directory fix that the fleet rollout caught rather than review. No build and no browser — it compiles `app.css` in-process — so it runs as `pnpm lint:colour`, a pre-commit hook, and an unconditional step in the master `frontend-ci.yaml` reusable, deliberately not behind a `run-*` input: an app that can switch it off is an app that can re-open the hole silently. Parity-gated (51 → 52), unlike its two sibling design scripts, which read an app-owned debt baseline and legitimately differ per app.

### Added

- **The dev server can now be authenticated by the Authentik forward-auth proxy instead of a hand-placed uid (#7).** Starting a stamped app's dev server required an operator to put an opaque 64-character Authentik hashed id into `.envrc.local`, having first found it — a value nothing he sees when logging in ever shows him, so it had to be looked up in Authentik or read out of a production table before development could begin. Behind a `<app>-dev` host served by the real forward-auth proxy, nginx now authenticates and injects the operator's own `x-authentik-*` headers per request, exactly as it does for the container in production: Vite stands in for nginx's usual target, and the application is untouched and unaware. That last part is the constraint — giving the app an OIDC client for development would put a security-relevant path outside the one production exercises, which `platform/proxy-delegated-auth.md` forbids. **Behind the proxy the config must inject nothing**: Vite merges a proxy's static `headers` object LAST, so a synthetic identity silently overwrites the real one on every request, and every row is then written under the wrong person while everything looks healthy. The explicit uid remains for laptop dev and E2E, and with neither configured the dev server still refuses to start — there is no development database, so a defaulted uid writes a real row under someone who does not exist. Promoted from cadmus, which had proven the pattern against the atlas preview host and whose own parity exception named it a promotion candidate. The resolution lives in `frontend/dev-identity.ts`, gated (50 → 51 files); splitting it out of the config is what makes it testable at all, since importing `vite.config.ts` drags in esbuild and esbuild will not run under the suite's jsdom. Drive-verified on a stamped app rather than reasoned about: unconfigured, `vite dev` exits 1 naming both ways out; behind the proxy it serves with no uid supplied anywhere; and behind the proxy **with a synthetic uid also set**, a request carrying `x-authentik-uid: real-operator-uid` reached the backend as `real-operator-uid` — the proxy branch wins rather than merely filling a gap. Plus 8 unit tests, including that only the literal `'true'` counts (a truthy `'1'` would inject nothing while nothing was in front, and 401 every request).

- **The worker-pool session test ships from the factory (#8).** The factory has always mounted `/mcp` with `stateless_http=True`, but nothing asserted it and `main.py` is not in the parity manifest — so seven of the nine stamped apps had lost the flag with no gate noticing, until a machine caller started getting intermittent JSON-RPC `-32600 "Session not found"`. That is FastMCP's per-process session store meeting gunicorn's worker pool: a follow-up request routed to another worker finds nothing, roughly `(workers-1)/workers` of the time, so a single-worker check cannot see it. The test builds the app TWICE and sends the follow-up to the second instance, which is what the pool does; only the bearer gate is replaced, with a pass-through, so the flag under test is the one `main.py` actually passes. Proven in both directions before it was trusted — with the flag removed both tests go red reporting the production error verbatim. Ungated, like every other file under `template/backend/tests/`.

### Changed

- **The comment-density pass was run on the factory's own files (#10).** Eight files restated what their own commit already recorded — an estate census and a request-count measurement in `rate_limit.py`, a drift count in `test_version.py`, and eleven bare `master-project#NNN` parentheticals — which `conventions.md` §Comment Density puts in the commit rather than in the reader's face. It landed here rather than in any app because three separate per-app trim lanes each reached the same conclusion on 2026-08-18 and fixed it in their own copy: all three edited template-owned, byte-gated files, all three broke parity, and the flagship app and cadmus rewrote the SAME `vitest.config.ts` comment to DIFFERENT words on the same day. One file, two apps, two new variants — which is the argument for making the judgement once. The line held where it matters: every comment that stops a future editor reverting something non-obvious stayed, so the whole `SlowAPIMiddleware` explanation survives (an editor who "simplifies" the dependency back to the middleware reintroduces a silent no-op); only the ticket number and the request count went. Three gated files move, so the manifest is regenerated.

- **`vite.config.ts`'s `/mcp` proxy and `*_BACKEND_PORT` override are gone (issue #13 item 4).** Neither had a taker in the fleet convergence wave, and `umbrella.md` "collapse to ONE mechanism per job" forbids leaving that unexamined. Grepped the whole template — backend, `playwright.config.ts`, the `app-web-server.ts` extension seam — for a consumer of `*_BACKEND_PORT` and found none, not even the factory's own E2E harness: an override nobody reaches for in nine apps and in the factory's own suite is untested machinery, so the proxy target is hardcoded the way every stamped app actually runs it. The `/mcp` proxy went for a different reason: an MCP client names a full URL when it connects rather than sharing the SPA's need for a same-origin path, so it already reaches the backend's own port directly, and proxying it here only added a second way to reach a surface no caller was using. `strictPort` was re-examined and kept — a household-registry port allocation, failing beats silently moving onto one another app owns, zero cost — a consumer app simply has not taken it yet. No test to drive: this item resolved to removal.

### Fixed

- **The jsdom harness stopped being able to open a Select, and nothing in the factory could tell.** `setup.ts` shipped a `ResizeObserver` mock built as `vi.fn().mockImplementation(() => ({...}))` — an arrow function, so `new ResizeObserver(...)` throws `is not a constructor`. floating-ui calls exactly that while positioning its layer, and floating-ui sits under every popover, dropdown and Select in the UI kit. The same file had also never carried a Pointer Capture shim, which bits-ui's Select trigger calls in its own `pointerdown` handler before it opens the listbox; jsdom implements none of that API. Two gaps, one behind the other, and both surface identically: the portalled listbox never mounts, so a component test asking for one of its options fails with `Unable to find role="option"`. That reads as a broken component, and one app's CI sat red on it for hours while its five failing tests were correct about the behaviour they asserted the whole time. Measured 2026-08-19: restoring the shim moved the failure from the trigger to floating-ui, and only making both observers constructible turned all five green.

  Fixed here rather than in the app, because every stamped app renders the same Select through the same jsdom. The observers are now real classes, and `IntersectionObserver` gains the `takeRecords`, `root`, `rootMargin` and `thresholds` its interface declares.

  The gap that let this land is the one worth closing: nothing asserted the shims were present, so a convergence could drop one and the only evidence appeared in an unrelated app's component tests. `frontend/src/test/setup.test.ts` now asserts the harness contract directly — Pointer Capture on `Element`, both observers constructible, `scrollIntoView`, `animate`, `matchMedia`, `localStorage` — and is parity-gated alongside the file it guards (85 → 86). Proven in both directions: with the shims reverted, three of its five tests go red naming the missing API.

- **`frontend/tests/e2e/global-setup.ts` did not fail closed (issue #13 item 3).** The suite only checked the backend was reachable; the household's canonical shape deliberately points the dev server at the app's real database, so an E2E suite that writes, run against it, destroyed real data and nothing stopped it — the highest-consequence finding of the 2026-08-22 fleet convergence wave. A consumer app had already carried the fix as a permanent `.canonical-exceptions` line for being more correct than the template. Adopted as the default: read the already-shipped `GET /api/system/database-environment` and refuse to run unless it answers `local`; unreachable or unstamped both read as production, fail-closed, mirroring `db/stamp.py`'s own guard. Proven in both directions against a stamped probe app, driven directly through the file with `node --experimental-strip-types`: unstamped (defaults to production) throws, an unreachable backend throws, stamped `local` proceeds.

- **That same probe was blind on one address family, and two consumer apps hit it independently the same week gating their first real CI run.** `globalSetup`'s webServer boots Vite as `vite dev --port <port>`, which binds bare `localhost`; on the Linux CI container that resolves to `::1` first, so Vite listens on IPv6 only, while Node's own `fetch('http://localhost:…')` resolves `localhost` to `127.0.0.1` and gets ECONNREFUSED — a false "backend unreachable" against a backend that was actually up. The Chromium browser driving the suite is unaffected (it does happy-eyeballs across both families); only this one Node-side probe was blind. `probeDatabaseEnvironment` now tries the configured host, then `127.0.0.1`, then `[::1]`, treating a network error on one candidate as "not this family" rather than a verdict, and only exhausting every candidate reads as genuinely unreachable. Landed here rather than in either app a second time: the first app to hit it fixed its own copy in place and broke template parity doing it, which is exactly the drift this file's own gate exists to catch.

- **A typed error carrying an innocuous context key could crash the handler reporting it (`exceptions.py`).** Passing a key the logging module reserves on a `LogRecord` — `name`, `module`, and twenty-odd others — through `extra=` does not shadow the attribute; it raises `KeyError` inside `makeRecord`, so the handler meant to report a clean, typed error instead throws an unhandled 500 while doing it. Measured in the flagship app 24/08/2026: a duplicate-name save raised a correct `DatabaseError`, and the UI showed "an unexpected error occurred" for a condition the service had diagnosed precisely. `safe_log_context()` now prefixes any colliding key `ctx_` before it reaches `extra=`, rather than dropping it — the value is the diagnostic the author wanted logged, and losing it silently would be a quieter version of the same defect. The only caller passing a caller-supplied context dict is `_log_exception` itself; every other `extra=` call site in the template uses fixed, non-reserved keys and needed no change.

- **`.gitignore`'s frontend `coverage/` rule was unanchored, and could silently swallow a source directory of the same name.** A bare `coverage/` pattern matches at every depth, not just Vite's own report directory at `frontend/coverage/` — the flagship app carries a real domain slice at `backend/src/flagship_app/api/securities/coverage/`, and git never reports a file it was told to ignore. The same defect this rule already names for bare `data/` (`platform/canonical-app-shape.md`). Anchored to `/frontend/coverage/`, the one location the template's own tooling writes: Vitest's `coverage` reporter default, confirmed against `frontend/vitest.config.ts`. Backend coverage output (`.coverage`, `coverage.xml`, `htmlcov/`) was already anchored by name and needed no change.

- **Pre-commit had two handoff hooks checking content and neither counting files (`.pre-commit-config.yaml.jinja`).** `check-handoff-tracks-work` and `check-handoff-status-chain` verify a handoff's own claims are honest; nothing enforced the retention window itself, so a folder could drift past it with both gates green. Added `check-handoff-retention`, wired the same way as its two siblings, immediately after `check-handoff-status-chain`.

## [2026.8.15] - 2026-08-19

Sixteen commits since v2026.8.14, nearly all of them found by driving the nine stamped apps to zero parity drift rather than by reading the template. Three defects corrected here were live in shipped images and none of them could be fixed by an app without earning a parity exception: a production container that carried the built frontend and then served 404 for it, a boot that died on any database password containing a `%`, and two shipped manifests that disagreed about the app's own version. `copier` resolves a template by its latest tag, so none of it reaches a fresh stamp or a `copier update` until this tag is pushed — which is the whole reason for cutting the release. The work runs through the master-project convergence lanes (#274 and #279–#281).

### Added

- **`frontend-ci.yaml` now triggers on a committed OpenAPI contract, so an app that gates its generated TS types against a checked-in spec stops needing a parity exception for two lines.** The caller fired on `frontend/**` alone. An app that commits `docs/development/openapi.json` and regenerates its client types from it does that gating in the unit suite this workflow runs — so a spec-only PR (backend contract regenerated, spec touched, nothing under `frontend/`) skipped the one suite that would have caught stale types. portcullis had carried exactly that two-line difference as a parity exception since 2026-08-17, which is the wrong way round: the difference is purely additive and **inert for every app that commits no such file**, because the path simply never matches. So it belongs in the factory, and the app takes the factory's copy. This is the same test `.envrc` fails and this passes — a file whose one difference is app-specific stays out of the gate; a file whose difference is universal-but-unused goes in it. The comment introduced with it named the app the trigger path came from, and the parity gate rewrites an app's own name wherever it appears before hashing — so that one word normalised to `APP` in that app's copy and stayed literal in every other, and a byte-identical file read as drift while the app could not retire the exception the change existed to retire (`a5fd8c9`). It now names no app and says why, the same trap `config/sections/database.py`'s comment already warns about for the answered port number.

- **The dev-path database default now ships from the factory, so a stamped app points its dev server at the real fleet database instead of falling through to the `localhost` code default (poodle64/master-project#281).** `compose.yaml` already interpolated `${POSTGRES_HOST:-{{ postgres_host }}}` for the deploy path, but the dev path (a bare `uvicorn`, no compose) read only the shell — and the template's `.envrc` exported nothing, so the process took `database.py`'s `postgres_host = "localhost"` default. Four apps had each hand-inserted the identical `export POSTGRES_HOST="${POSTGRES_HOST:-100.64.0.7}"` / `POSTGRES_PORT` block above their `.envrc.local` source (the flagship app, tapestry, seshat, earworm); earworm had the tailnet address in its fleet compose but *no* `.envrc` export at all, so its dev path silently reached `localhost` until it was fixed by copying tapestry's block verbatim — the fourth hand-copy, and the reason this landed in the factory. `.envrc` becomes `.envrc.jinja` and emits the block, parameterised by the existing `postgres_host`/`postgres_port` answers and placed above the `.envrc.local` source so a deliberate local override still wins. The tailnet address `100.64.0.7` is the whole point (one address correct on any network; a single path yields a single failure mode) — not to be "improved" to a LAN IP or hostname.

  **`.envrc` is deliberately NOT parity-gated.** It fails the gating test in `canonical-app-shape.md` §Enforcement squarely: its purpose is to carry per-app values (the port differs per app; seshat additionally carries its own `REDIS`/`QDRANT`/`EMBED` URLs at `100.64.0.7`, the legitimate app-specific remainder), and half the fleet needs no block at all — an app that publishes no fleet database leaves `postgres_host` empty and the `{% if postgres_host %}` guard emits nothing, byte-identical to the pre-existing file. A byte-identical gate would forbid seshat its extra URLs and force an unwanted block onto the five apps that carry none — "a gate that cannot pass teaches people to except everything", the same test that relocated `deps.py` out of the gated set (#281). The factory gives a correct *starting* state; the app stays free to extend it. So the parity manifest is unchanged (still 50 files). Verified by rendering: an app with `postgres_host=100.64.0.7` resolves `POSTGRES_HOST=100.64.0.7`/`POSTGRES_PORT=5435` under `direnv exec`; an app left empty exports neither (so the code default governs, not an empty-string override that would break pydantic); a pre-set value and a later `.envrc.local` each still win; and `bash -n` passes on both renders — a shell-syntax error here would break every developer's shell entry.

- **The factory now stamps `CHANGELOG.md` (`4503ec4`).** Nine of nine apps carry one and the factory stamped none, so every app hand-wrote a preamble the household had already settled — and two of the nine got it wrong. the flagship app's said it "adheres to Semantic Versioning" while its own versions are CalVer (`2026.8.0`), contradicting both `core/git-workflow.md` and the file's own contents; mission-command reworded the preamble entirely and cited a different Keep a Changelog version. `canonical-app-shape.md` §"Sameness Extends to Prose" is explicit that where the factory supplies the behaviour it supplies the words, and it was not supplying these. Shipped verbatim rather than as a `.jinja` — the file carries no per-app token — so a fresh stamp gets the preamble and an empty `Unreleased` heading, which is the honest state of an app that has released nothing. Deliberately not parity-gated: the preamble is the factory's, the body below it is the app's own record.

- **The parity manifest now carries dependency floors beside file hashes (`28ab862`).** Twenty template-owned floors join the fifty hashed files, emitted by the extended `--generate` in master's `check-template-parity.py`. `backend/pyproject.toml` is not a gated file and should not become one — an app legitimately adds its own domain dependencies — but the floors the factory owns are exactly the archetype (fastapi, fastmcp, pydantic, sqlalchemy, gunicorn, uvicorn, the tooling), and those are now gated on their own terms. An app may sit above a floor; it can no longer quietly sit below one. The gate was proven against a planted violation, not merely seen to pass.

### Fixed

- **Every stamped app's production image shipped the built SPA at `/app/frontend/build` and then served 404 for it (`06c19fe`, `86072a7`).** This is the most consequential fix in the release. `main.py` located the directory with `project_root()`, whose own docstring in `paths.py` states that in a container the package sits in site-packages and the walk "lands somewhere that does not exist" — true, and harmless for the dotenv lookup it was written for, because pydantic-settings falls back to the process environment. For the SPA there is no fallback: the mount is skipped, the app logs a dev-oriented "run `pnpm build`" warning, and the container still reports healthy because the healthcheck probes `/openapi.json`. A health probe that never touches the SPA is what let it ship. A new `frontend_build_dir()` tries the deployment layout first (cwd, which is `/app` in the image) and the source-tree walk second, so the dev path is unchanged and the "not built yet" warning still fires for a checkout that has not run `pnpm build`. Verified on the deployed seshat container before the change: the built `index.html` present under `/app/frontend/build`, `frontend/build not found; SPA not mounted` in the log, and `GET /` answering 404. The general defect is worth naming — a helper documented as possibly resolving to nothing was reused by a caller with no tolerance for that, and the failure mode was a warning rather than an error. `86072a7` is the tail this class of change always has: the jinja source is not linted here (ruff sees `.jinja`, not Python), so a missing blank line passed unnoticed and surfaced only in the stamped app, where `ruff format --check` is a gate on a file the app is not allowed to edit. Caught converging casefile; fixed in the factory rather than the app, because a per-app reformat would change the parity hash and re-break the check it was converged to satisfy.

- **Any database password containing a `%` killed the container before a single migration ran (`666833a`).** alembic's `Config` wraps a `ConfigParser` with interpolation ON, so `set_main_option()` raises `ValueError` on any value carrying a literal `%` — and the password is percent-encoded into that URL. Not a theoretical edge: the mint command this template's own `compose.yaml` header documents is `openssl rand -base64 32`, whose 32 bytes always base64-encode to a trailing `=` pad, which percent-encodes to `%3D`. Found during a portcullis container boot that died on exactly this and had to be worked around with a hex password; every app on the canonical shape carries `alembic/env.py` byte-identical, so every app had it. Fixed by taking `ConfigParser` out of the path entirely rather than escaping `%` to `%%`: the URL is a module-level string used directly by both the offline and online paths, which is what alembic's own docs recommend for a programmatically-supplied URL, and nothing else reads `sqlalchemy.url`.

- **The template shipped psycopg2 as its PostgreSQL driver, so every stamped app ran on the driver psycopg's own maintainers discourage for production — and a live app was being silently downgraded onto it by the parity gate (2026-08-18).** `pyproject.toml.jinja` declared `psycopg2-binary>=2.9.0`, and `database.py.jinja`'s `database_url` built a bare `postgresql://` DSN, which SQLAlchemy resolves to the psycopg2 DBAPI — so the factory was not merely shipping a discouraged driver, it was actively forcing it. psycopg2-binary bundles its own libpq and OpenSSL rather than linking the system ones, the wrong trade for an app talking to a remote database over TLS; psycopg3 (`psycopg[binary]`) is the maintained successor. the flagship app runs psycopg3 against a live production database, and converging it onto this template's `database.py` verbatim — exactly what the parity gate exists to do — silently moved its engine to psycopg2 and left it carrying both drivers. `canonical-app-shape.md` §Enforcement is explicit that this is the right direction of travel: "a factory shown wrong is corrected rather than obeyed". The dependency becomes `psycopg[binary]>=3.2.0`; `database_url` builds `postgresql+psycopg://`, naming the driver explicitly with a one-gotcha comment a future editor would otherwise "helpfully" revert (a bare `postgresql://` resolves to psycopg2). `tests/support/explicit_server_guard.py` mirrors `database_url`, so its scheme moves with it, and its unit test's assertion with it. Verified by rendering: a stamped probe's `backend/src/probeapp/config/sections/database.py` builds `postgresql+psycopg://...` and its `backend/pyproject.toml` declares `psycopg[binary]`.

- **The Vite dev proxy's backend target was hard-coded, so a stamped app's isolated E2E harness had no way to avoid the developer's real-database-backed dev backend (2026-08-18).** `vite.config.ts.jinja`'s own neighbouring comment already warns that the dev server points at the real database, yet both the `/api` and `/mcp` proxy targets were fixed to `http://localhost:{{ backend_port }}` with nothing to override them — so an E2E harness standing up its own ephemeral backend on a different port still had every request routed through the operator's own running dev backend, the one wired to production. the flagship app had already fixed this locally and was carrying a parity exception whose stated exit condition was exactly this promotion (poodle64/master-project#274). The target now resolves through a `backendPort`/`backendTarget` pair read once near the top of the dev branch — `<APP>_BACKEND_PORT` overriding the registered `backend_port` default, the same override shape the neighbouring `<APP>_DEV_ENTITLEMENTS` line already uses — and both proxy entries reference `backendTarget` rather than repeating the literal. The `strictPort` comment now says "frontend port" explicitly, since a second, independently-overridable port now lives in the same block. Verified by rendering: a stamped probe's `frontend/vite.config.ts` builds `backendTarget` from `PROBEAPP_BACKEND_PORT ?? '8300'`, and both the `/api` and `/mcp` proxy entries reference it.

- **A stamped app was born with its two shipped version manifests disagreeing, and stayed that way (`6e51f7d`).** One container carries both the Python backend and the built SvelteKit frontend, and nothing made their manifests agree: the template stamped `backend/pyproject.toml` at `2026.1.0` while `frontend/package.json` stamped `0.0.1`. Measured across the nine stamped apps on 2026-08-19, seven had drifted — five still carrying the scaffold `0.0.1` against a backend on CalVer, two carrying a stale CalVer of their own — so five container images shipped a frontend manifest claiming `0.0.1`. The stamped frontend version now matches the backend, and `backend/tests/test_version.py` asserts they keep matching. The test is the load-bearing half: the release step edits two files, a missed one is invisible, and a value corrected once by hand drifts again at the next release. `backend/pyproject.toml` is the source and the frontend follows, which is what seven apps already nominally did and what every `docker-image` workflow already reads for its version-file input — so this adds a test, not a mechanism. Promoted from tapestry, whose competing root `VERSION` file was dropped in the same convergence: one version source per app.

- **The stamped dependency floors sat below what every app in the fleet already ran, and nothing had ever gated them (`a29b309`).** `backend/pyproject.toml` is not in the parity manifest, so each app bumped on its own clock: measured across the nine on 2026-08-19, 30 of 92 packages carried disagreeing specifiers, including the ones that define the archetype — fastapi, fastmcp, pydantic, sqlalchemy, uvicorn, gunicorn. Six sat where the template stamped them, two ran ahead on patch pins, one sat a whole major behind on tooling. Fourteen specifiers move, raised to the highest floor any app had justified rather than to the template's own previous value — a bump one app earned is the factory's, per `canonical-app-shape.md` §Sameness ("promote ONE version into the factory and point both at it"), and most move from an inherited two-component floor to the three-component one the fleet actually uses. Safe by measurement rather than by argument: every app's `uv.lock` already resolved at or above every new floor (gunicorn universally 26.0.0, psycopg 3.3.4, pydantic 2.13.4), so these floors describe what is already installed, and the sweep across the nine changed no resolved version anywhere except the flagship app's slowapi 0.1.9 → 0.1.10, whose suite was run to prove it.

- **An app loaded three `.envrc` files where it should load two, and the third had grown a different shape in every app (`c42f380`, `9af3025`, `1eb7704`).** The factory stamped a nested `backend/.envrc` holding three lines — `uv sync`, venv activation, and a dotenv load — of which the first two duplicate what the root `.envrc` already does (it syncs the backend project and puts `backend/.venv` on PATH), while the file omitted the `source_up` that `core/direnv.md` requires as the first executable line of every sub-project `.envrc`. That omission is why the apps diverged: two noticed the missing cascade and patched it themselves, differently, and a third had dropped the file entirely — four shapes of the same three lines, none of them gated, since neither `.envrc` is in the parity manifest. Only the dotenv load was load-bearing, so it moves up to the root and the nested file goes; an app now loads exactly two `.envrc` files, its own and master's. `.envrc.local.example` ships alongside it, which nothing supplied before: a fresh clone had no way to learn what it needed, so the app stopped at whichever value it reached first and one absent file surfaced as a frontend identity error in one app and a database password error in another. Placeholders only — the values are per-app and belong in the vault, not in the repo. Two follow-ups finish the shape. The stamped file is cut back to the 22 lines it actually executes (`9af3025`): it had grown to 36, most of them prose, and the worst stamped app reached 64 — comment blocks retelling why a decision was made and which issue a workaround came from, which `conventions.md` §Comment Density puts in the commit rather than in the reader's face; only the shellcheck directive survives, being the one line that stops an editor "fixing" something. The same commit reverts a `dotenv_if_exists backend/.env` added an hour earlier, which was the wrong call: it entrenched a SECOND place machine-local values could live, and there is one — `.envrc.local`, at the repo root, with its example alongside. Config comes from the environment, and an app's settings sections still read their own file directly if one exists, so nothing needs a shell to export it for them. Finally the dev-flake conditional is dropped (`1eb7704`): no app carries a dev flake any more, the fleet having taken its toolchain from the declarative workstation profile that `canonical-app-shape.md` now names as the one mechanism, and stamping a consumer for a mechanism no app uses would re-seed the split at the next fresh stamp. The result is a file byte-identical across all nine apps but for the Postgres port.

- **The rate-limiter prose named a FastAPI version threshold nobody had measured (`846f1aa`).** The `include_router()` collapse that makes `SlowAPIMiddleware` inert (2026.8.14, above) was documented in `main.py` and `rate_limit.py` as arriving "since FastAPI 0.141". Measured by building a FastAPI app with an included router and inspecting `app.routes`: 0.136.3 exposes a real `APIRoute` with `.endpoint` and the middleware works; 0.139.0 collapses to `_IncludedRouter` with no `.endpoint` and it is inert. 0.137 and 0.138 were not tested, so the wording now says the collapse is present by 0.139 and absent at 0.136.3 with the exact minor left open, rather than asserting a boundary nobody checked. A shipped comment naming a version an app might reason against is worse than no comment when the version is wrong.
## [2026.8.14] - 2026-08-17

Since v2026.8.13 nine apps were driven onto the template and the fleet's parity gate reached zero drift. Almost every entry below is the factory absorbing something an app had already proven — several of them in production — or closing a gap a real deploy hit; a handful are the day's own new machinery. `copier` resolves a template by its latest tag, so none of this reaches a freshly stamped app until the tag is pushed, which is the whole reason for cutting the release. The work runs through the master-project convergence lanes (#274, #275, and #277–#281).

### Security

- **The template shipped no rate limiter at all, so `security-standards.md`'s Profile-1+ requirement was met by none of the ten apps (`c6aa83b`, poodle64/master-project#277).** Four apps had each hand-rolled their own (one 586 lines) and six had none. One limiter now ships, built on `slowapi` rather than hand-rolled, which dissolves the design call that had blocked this: storage becomes a deployment setting, not an architectural commitment. `RATE_LIMIT_STORAGE_URI` set gives Redis-backed counters shared across workers; empty gives in-memory — "Redis-backed with in-memory fallback" satisfied by the library, so no app gains a Redis dependency it does not want. The key function is deliberately **not** slowapi's `get_remote_address`: behind a reverse proxy that returns the proxy for every caller, that puts the whole internet in one bucket — a self-inflicted denial of service, and the defect cadmus's own limiter carried. `proxy_trust.py` resolves the forwarded chain in the app instead, walking it right-to-left past trusted hops and only when the TCP peer is a configured trusted proxy. `TRUSTED_PROXY_NETWORKS` defaults to empty, so out of the box no peer is trusted and no caller can assert its own address; its comment names the value that must never be used — a Docker-wide range makes every neighbouring container a trusted hop, which was a live privilege escalation in this estate (yggdrasil#210). Verified by driving, not rendering: 12 unit tests over the trust boundary, storage fallback and 429 shape; a real request stream limited at 3/minute with `Retry-After`, a second caller keyed separately getting its own bucket; and with an untrusted peer, six requests each forging a different `X-Forwarded-For` all still hitting 429 — forged headers buy no fresh bucket.

  A comment at the `storage_uri` setting (`4f35cc7`) records where the fallback stops: it covers "no URL configured", not "URL configured and Redis dies mid-request", where slowapi raises and the request 500s. the flagship app carried a per-app `in_memory_fallback_enabled` flag for exactly that; it was retired to keep the file byte-identical across the eight adopting apps, so the knowledge lands as a warning for whoever first sets `storage_uri` rather than going with the flag. No app sets it today, so this is a trap laid for the first that does, not a live defect.

- **The factory's configured default rate limit never fired in any app — the whole `/api` surface was unprotected while its per-route tests passed (`b67f384`, poodle64/master-project#286).** This is the most consequential fix in the release. `SlowAPIMiddleware` finds the route to limit by scanning the app's top-level routes for one exposing an `.endpoint`; by FastAPI 0.139 every `include_router()` call collapses to a single opaque `_IncludedRouter` route with no `.endpoint` (absent at 0.136.3; the exact minor version in between is untested), so the scan returns `None`, `_should_exempt(None)` is `True`, and the default was silently skipped for every included route — i.e. the entire `/api` surface. Per-route `@limiter.limit()` was never affected (it enforces at call time), which is exactly why per-route unit tests passed while the default protected nothing. Confirmed in production before the fix: 140 rapid requests against a `100/minute` default returned 140×200; after adoption and redeploy, `{200: 100, 429: 40}` with the first 429 at request #101. Fixed by enforcing the default in `enforce_default_rate_limit`, wired as a dependency on the API router: it runs after FastAPI resolves the route, reads the real endpoint from `request.scope["endpoint"]` (public API, robust to FastAPI's routing internals), and applies the default unless the endpoint carries its own `@limiter.limit()` or `@limiter.exempt`. `SlowAPIMiddleware` is removed and its false "applies the default limit to every route" comment replaced with what the code now does. Proof: a driven test forces a 3/minute default and drives `/api/system/health` (no decorator) through the real app factory to exactly 3×200 then 3×429; sibling tests prove a decorated route keeps its own limit with no double-count, an exempt route is never throttled, and a disabled limiter is a true off switch. The earlier "`request: Request` parameter" hypothesis is disproven by a driven repro: the middleware default fires on a param-less route when routes are attached directly, and fails only once they are mounted via `include_router()`.

- **The shipped `forwarded_allow_ips` trusted every neighbour on the Docker bridge, turning a rate-limit convenience into a live privilege escalation (`346cbbe`, superseding `fdd31aa`).** To let a proxied app bucket on the real client IP, the factory had set `forwarded_allow_ips` to `127.0.0.1,172.16.0.0/12,10.0.0.0/8` — but every container on a Docker bridge network sits inside `172.16.0.0/12`, so every neighbour was trusted to assert its own address, defeating the entry's own comment ("a caller reaching the container directly must not get to assert its own address"). uvicorn's `ProxyHeadersMiddleware` rewrites `scope["client"]` from `X-Forwarded-For` before any app code runs, so an app reading `request.client` for auth or a trusted-proxy check reads a value the caller chose. Measured in portcullis (the first adopter): the forward-auth operator session stopped resolving and its console 401-looped, and an unrelated container reached `/admin/me` as a full operator with two forged headers. It now defaults to uvicorn's loopback-only value, overridable per deployment via `FORWARDED_ALLOW_IPS` with the proxy's own address; an app that resolves `X-Forwarded-For` itself behind its own trusted-proxy gate leaves it unset. (`fdd31aa` earlier in this range was the change that first passed `forwarded_allow_ips` through gunicorn's vanilla `UvicornWorker` at all — drive-verified that `172.18.0.5` and `10.0.0.15` were trusted and `203.0.113.7` refused — so `346cbbe` corrects the default it introduced before either shipped.)

- **Every `/mcp` tool call is now gated at the door, not by each tool remembering to (`b25fc68`).** The factory's shape was "every tool calls `resolve_actor()`" — a convention an author can forget, and a forgotten one is not refused: the bearer gate still demands a valid Authentik token, but Authentik serves one instance-wide userinfo endpoint, so any bearer minted for any application on the instance reaches that tool with its identity never checked against this app's `config/actors.yaml`. Fail-open by omission. `ActorGateMiddleware` moves the check to the door, self-exempting by transport (a stdio call carries no HTTP headers and is waved through) so it gates exactly the surface that needs it; tools may still call `resolve_actor()` to learn *who* is calling, which they need to authorise, but no longer in order to be gated at all. Additive and measured first — all 22 tools across 7 apps already resolve their caller, so this closes a resilience gap rather than a live hole. Two new tests drive a `call_next` that gates nothing and assert it never ran (the shipped `health_check` cannot prove this — it gates itself); verified by porting both to cadmus, which already carries the middleware, where they pass and a stubbed-out negative control fails them.

- **The runtime image strips the base image's unused `pip` and `setuptools` (`24f4322`).** Two HIGH findings gate the image scan in every app on this base, and no app could fix them by bumping a dependency because neither package is in `uv.lock`: `pip` vendors msgpack (GHSA-6v7p-g79w-8964) and the base tag bundles setuptools (CVE-2025-47273). The app runs entirely from the venv, so both are unused at runtime. Found independently in seshat and claudette within an hour — both failed their first scan on exactly these two — which marks it the factory's problem rather than either app's.

### Added

- **A golden docker-image build/publish workflow whose smoke probe boots the server and polls `/openapi.json` — the gate #4 was filed for.** The template shipped no docker build caller at all, so every app hand-rolled its own weak `smoke-command`; seshat's was an air-gapped library-import check that exercises the interpreter and never starts the server. So the non-booting image a missing `gunicorn.conf.py` COPY produced cleared every gate we had — green `docker build`, clean Trivy scan, passing import check — and published, then took seshat's library down on its first deploy. `.github/workflows/docker-image.yaml.jinja` is a thin caller of the shared `docker-image-simple.yaml`: it publishes to the household registry with the CalVer tag and `:latest`, and its canonical `smoke-command` runs the built image as `gunicorn <package>.server:app --config backend/gunicorn.conf.py` — bypassing the entrypoint's DB-dependent migrate/stamp — then polls `/openapi.json` for a 200. `create_app()` defers all DB access to a lazy lifespan (`get_engine` only calls `create_engine`, which never connects), so the probe boots and serves with no database in reach — the same `/openapi.json` probe `compose.yaml`'s healthcheck already uses — and one probe catches a missing runtime file, an import error and a worker-boot failure alike. Package name and port come from the copier answers, so a freshly stamped app gets a working workflow with no hand-editing; the file is gated in the parity manifest (49 → 50 files) so no app can quietly re-grow a weaker per-app check — the per-repo variant the umbrella forbids and the one that shipped the broken image.

  Verified on 2026-08-17 by proving the gate FAILS on the exact defect, not merely that it renders — a gate never seen to fail has not been tested. Stamped a backend app, built the image and ran the probe green: `testapp is ready to accept connections (5 worker(s))`, `/openapi.json` 200, DB-free (`postgres_host` pointed at unreachable TEST-NET-3, so no database was in reach). Then reintroduced the original defect — removed the `gunicorn.conf.py` COPY — and rebuilt: still exit 0, a green build, exactly what shipped seshat's outage. Re-running the probe against that image exited 1 with `container exited before serving — the server failed to boot` and the container's own `Error: 'backend/gunicorn.conf.py' doesn't exist`. A non-zero smoke exit gates the push in the reusable, so that image never reaches the registry for Watchtower to deploy. Closes #4.

- **The builder can now read the household's private package index through a first-class BuildKit `netrc` secret (`5bc110d`).** The builder ran a plain `uv sync` with no way to reach the private index, so every app depending on a sibling published there — seshat, mission-command, portcullis, cadmus — hand-added the same line and banked a `parity:Dockerfile` exception; mission-command's named the retirement condition verbatim ("the template grows a first-class private-index switch"). The builder now mounts a BuildKit secret at `/root/.netrc` with `NETRC` pointing uv at it — byte-for-byte the form those apps already ran — and the CI half already existed (the golden docker caller's `build-secret-files` input). Public-only apps build unchanged with nothing to pass: a BuildKit secret mount is optional, so an absent `netrc` secret leaves `/root/.netrc` missing and uv treats a `NETRC` naming a nonexistent file as "no netrc", not an error. Proven by building a rendered app's builder stage twice — once with no secret, once with a dummy netrc mounted — both installing 84 packages and exporting.

- **Banked eslint debt has an app-owned home, `eslint.debt.js`, spread last by `eslint.config.js` (`9fed20b`).** `eslint.config.js` is parity-gated, but cadmus, the flagship app and mission-command had each independently invented the same idiom to keep it usable — a trailing flat-config block turning a rule off for named pre-existing files, the rule staying `error` everywhere else so the debt cannot grow — so the gated file diverged in all three, and taking the template's copy verbatim would turn banked findings into build errors in one commit (83 in mission-command, 76 in the flagship app). `eslint.config.js` now spreads an app-owned `eslint.debt.js` last, so each block there overrides a rule above it for its named files. The debt file is not template-owned — absent from the parity manifest, so the gate never touches it — and ships empty and documented, with `_skip_if_exists` keeping a `copier update` from wiping banked debt, exactly like the design/ui-drift baselines. `eslint.config.js` can now go byte-identical across the fleet. Proven on a rendered app: `pnpm run lint` is clean with the empty debt (a valid no-op), and a debt block for a named file turns its banned-import error off while the same rule still errors for every other file — flat-config's later-block-wins override, verified not assumed. It retired the eslint exception in cadmus, the flagship app and mission-command.

- **The inline `svelte/no-at-html-tags` suppression is documented as the household form for sanitised-`@html` sites (`b1ce9ba`, poodle64/master-project#274).** Two apps render DOMPurify-sanitised markdown and suppressed the rule two different ways — tapestry inline at each use site (no parity exception), cadmus a config-level file exemption (a standing exception that also blesses every future `@html` added to that file). The inline form is now recorded as the idiom, as a comment in the config where a developer meets the rule rather than a new knob or debt file; the reason clause is required so a bare disable cannot be mistaken for forgetting to sanitise. cadmus is untouched — its migration is a separate lane.

- **`ConflictError` (409) and `BadRequestError` (400) join the shipped exception set (`9904c80`, `15245f1`).** The factory shipped 404/422/401/403/502/503 and neither a 409 nor a 400, so a genuine conflict (a duplicate unique key, an immutability rule) became a generic 500 and a malformed request became either a 422 — which means something else, a well-formed request failing a domain rule — or a 500. Four apps had each added the 409 independently (tapestry, cadmus, seshat, earworm, with three spellings of one docstring); earworm and cadmus each carried the 400. Both ship with their handler and registration so they map to their status rather than falling through to the unhandled path.

- **A database-environment HTTP probe (`GET /api/system/db-environment`), the read the stamp machinery always implied (`df6b6d8`).** The factory already shipped `db/environment.py` and `db/stamp.py` — a database declares what it is, and unstamped or unreachable reads as production, fail-closed — but nothing talking to a running backend over HTTP could *ask*, so the guard protected only code holding its own connection. The gap had a measured cost: cadmus points development straight at its one real database and its own notes say to confirm with this endpoint before trusting a backend, because on 2026-08-12 three hours of correction work landed on the wrong database. No auth dependency, matching `/health`: a caller that cannot yet tell which database it has reached is in no position to authenticate against it, and the response names an environment, never a host or a credential.

- **The runtime image installs domain system packages from a repo-local `backend/system-packages.txt` (`5e2ac57`, poodle64/master-project#279).** Four of ten apps held a Dockerfile parity exception for the same reason — the runtime stage installed no system packages, so a domain needing a runtime binary had to edit the Dockerfile and earn an exception. Rather than a copier question (which #274 rejects and which would make each Dockerfile a different file), the Dockerfile stays byte-identical everywhere and installs whatever the repo-local list names; most apps ship it with only comments, and an empty list skips apt entirely — no layer, no cost. The block sits above every app-code COPY (so an ordinary code change never invalidates the apt layer) and above `USER 1000:1000` (apt needs root); the file is required, so deleting it fails the build rather than silently dropping a binary.

- **Stale-build-after-deploy recovery ships from the factory (`19f13dc`, poodle64/master-project#280).** Every household SPA is image-baked, so a deploy changes every chunk hash at once and a tab open across it holds dead module URLs; SvelteKit's own self-heal fails silently behind forward-auth, where an expired session turns the `version.json` fetch into a 302 that `updated.check()` swallows, so the failure surfaces as a generic error page. Both halves now ship: `kit.version.pollInterval` lets an idle tab notice a new build and re-navigate while its session is still valid, and `src/hooks.client.ts` matches the four engine-specific dynamic-import failure signatures, guards a reload loop with a 15s `sessionStorage` cooldown keyed on the app name, and does a full page load. Its only per-app token is that marker key, so `hooks.client.ts` joins the parity manifest as template-owned. Promoted from the flagship app, with the cooldown guard exported so it can be asserted directly.

- **A gunicorn recycle off-switch for a worker that cannot survive a restart (`4c80ccf`, poodle64/master-project#274).** `max_requests` recycling is a memory-leak hygiene default and wrong for a service whose worker holds process-local state a restart cannot rebuild — the broker is the worked example: its worker holds an unlocked vault session and supervises a child engine process, both established in the lifespan, so a recycled worker comes back locked and serves nothing until a human unlocks it. Every app carries the identical file, inert at the `1000`/`100` default everywhere but the one service that sets both to `0` — #274's blessed shape, no copier question and no per-app variant. Found by the portcullis Postgres migration, which drove the failure rather than reasoning about it.

- **A generic E2E `globalSetup` that health-gates the backend before the suite runs (`718e3bf`, `81f5eb5`).** Playwright's `webServer` boots the frontend only, so the commonest way to run an E2E suite wrong — forgetting the backend — showed up as every spec failing on connection-refused. Every household app exposes `/api/system/health`, so the gate is factory content; the wiring line is template-owned and gated, while `tests/e2e/global-setup.ts` itself is not (it encodes the app's own boot preconditions, the same reason `deps.py` is excluded), so an app whose suite runs against recorded fixtures keeps the wiring and writes its own preconditions. The gate asserts on the status code, not a body shape: the endpoint raises 503 only when the database is unreachable and otherwise commits to a 2xx, so a 2xx already proves what the gate needs, and reading the body would couple every app's suite to a payload each is free to enrich. The correction (`81f5eb5`) after the first cut mattered: it had asserted seshat's `status === 'ok' && db === 'ok'`, which this template's endpoint (`status="healthy"`, no `db` field) would have thrown against — a promoted gate that wrongly fails is worse than none. Promoted from seshat, whose `playwright.config.ts` differed by exactly this block.

- **The parity gate now measures the backend machinery, not only the Dockerfile and workflows (`9821510`).** It takes the 21 backend-machinery entries master-project added to the gate (`db/`, `config/`, `deps`, `exceptions`, `logging`, `middleware`, `server`, `main`, `services`, `mcp/`, `api/system`), so a stamped app is measured on how it reaches its database and gates its `/mcp`. Two files are deliberately held out as things that cannot be a carbon copy: `main.py` (`04a8dbe`), which composes the app's own lifespan tasks and routers and so enumerates the domain, and `deps.py` (`ea7f011`), whose own docstring invites project-specific aliases — six of nine apps had accepted that invitation. An app adopts these when it takes the manifest, not before.

### Fixed

- **The embedded `/mcp` is now stamped stateless, so a multi-worker app stops dropping roughly half its MCP calls (`dd48a76`).** The streamable-HTTP session manager keeps each session's live transport in a per-process dict keyed by `Mcp-Session-Id`; the template stamps a gunicorn worker pool (`WEB_CONCURRENCY`, default 5) and mounts `/mcp` in it with no shared store and no sticky routing, so any stamped app that runs multi-worker and uses its `/mcp` fails ~half its calls with JSON-RPC `-32600 "Session not found"` — a request only succeeds on the worker that created the session. Passing `stateless_http=True` gives a fresh transport per request with no session to lose, which is correct for an embedded request/response tool surface (no cross-request state, no server-push; in-request progress still works). Surfaced by seshat#70, bitten in production; seshat converges on this same change. (The stateless-aware test handshake this required is the `test_mcp_auth.py.jinja` fix below.)

- **A freshly stamped app published to the wrong container registry (`de94f15`).** The golden docker-image caller above passed no `registry:` input, so it inherited the reusable's `ghcr.io` default while every deployed app pulls from the household registry — a freshly stamped app would publish where nothing looks for it. The caller now names the household registry and its runner-host push credential, matching the fleet, closing the register's first-named factory/fleet disagreement (`canonical-app-shape.md` §Registry and tag). This is why the golden docker-image entry above describes publishing to the household registry rather than the reusable's default.

- **The Vite dev proxy no longer defaults its identity or blocks the production build, and it carries the entitlements header inert where unused (`a215ed1`, `e1d3d67`, `f2ce0f4`, `ae1ee48`, poodle64/master-project#274).** Several defects in the dev config where an app was right and the factory wrong, each of which had earned a correct app a parity exception. The proxy defaulted the identity (`?? 'dev-uid'`) and injected a placeholder `x-authentik-username`; because there is no development database (the dev server points at the app's *real* one) and a Tier-1a backend upserts a user by that key on every request, an unset env var silently wrote a real user row and the placeholder overwrote a real profile — it now refuses to start without an explicit uid and sends the stable key only (the flagship app's fix). It carries `x-authentik-entitlements` read from `<APP>_DEV_ENTITLEMENTS`, simply not sent when unset, so an app that gates modules in dev keeps them without production's forward-auth (the flagship app's second exception ground). And the identity assertion moved into a `configureServer` hook — the one hook that runs only for a real `vite dev` — because a top-level throw fired on `vite build`, `vite preview` and `svelte-check` too, turning `pnpm check` red in three apps on a value the type-check never uses and breaking the docker-image build. Verified by driving both directions in tapestry: without a uid `vite dev` refuses, with one it serves on its allocated port, and `svelte-check` reports 0 errors either way. `vitest.config.ts` also stopped shipping one `$app/*` stub with a grow-your-own comment (which three apps grew three ways) and now ships all six SvelteKit virtual modules, identical everywhere.

- **The `postgres_port` copier answer was ignored, so every stamped app reached whichever database owned 5432 — and the question itself broke `copier` for nine of ten apps (`a4fbf85`, `79f797b`, poodle64/master-project#274).** The settings default ignored the answered port, and the host runs one server per app with `registry-ports.md` the only thing stopping collisions; eight, mission-command and fixxxer had each fixed this locally. The question was also gated `when: '{{ has_frontend }}'` (copy-pasted from `frontend_port` — a database port gated on having a frontend) and carried no default, which made it *required*, so `copier copy` refused outright for any app whose answers file predated it — nine of the ten — breaking `converge-to-template.py`, the tool the whole convergence campaign runs on. Now settings honour the answer, and the question is ungated with a `5432` default (the shared dev instance, right for an app that has not opted into the Atlas Dev-DB band).

- **`compose.yaml` pointed the smoke test at a workstation Postgres that does not exist (`bf040aa`).** It shipped `POSTGRES_HOST: host.docker.internal` with a host-gateway `extra_hosts` block, reaching the workstation — but `dev-environment.md` §"There Is No Development Database" says the workstation runs no backing services and a dev server points at the app's real database on the fleet host's tailnet address, precisely because one address stays correct on any network. seshat and tapestry had each quietly fixed it the same afternoon. `postgres_host` and `postgres_port` become copier answers (the port is genuinely per-app; the host is the operator's fleet address, which `tear-line.md` keeps out of shared content), both normalised by the parity checker so an app is not reported as drifted on its own label. Also renames `copier.yml` → `copier.yaml` per `conventions.md`, verified to still render.

- **The CI caller carries the `uv sync` args, so a converge stops reintroducing the failure #275 fixes (`03eaf04`, poodle64/master-project#274, #275).** eight and seshat had each independently added the same `sync-args: --no-default-groups --group dev` to their CI caller, and the factory shipped neither, so a parity converge stripped it. It is right for every household app — every one has a `dev` group, and every non-dev group is either editable sibling overrides (absent in a CI checkout) or heavy domain extras a test run does not need — so it ships from the factory; an app that genuinely needs a domain group in CI now has to argue it.

- **The pre-commit mypy hook is baselined, so it gates new errors instead of blocking every commit in a repo carrying type debt (`bc85b35`, `5f711d3`, poodle64/master-project#278).** The hook ran `mypy src` over the whole tree and failed on anything found, so in a repo with debt no `backend/src` commit could land — the flagship app (152 errors) and milton (155) were both blocked and the gate was being routed around with `SKIP=mypy`, which teaches everyone to bypass it. It now pipes through the maintained `mypy-baseline` package (research-OSS-first, not the bespoke wrapper the issue proposed), the same baselined-debt discipline the drift and craft gates use: a fresh app has an empty baseline and the strict gate unchanged, an app with debt banks it and fails only on errors its change introduces, matched on error content rather than line number so edits above a banked error do not trip it. The first cut passed an invalid `--no-allow-unsynced` flag that does not exist in `mypy-baseline` 0.7.4, making argparse exit 2 on every run — a crash that would have blocked every commit in any repo with a baseline and in master-project's own CI; `5f711d3` dropped it, the default already being the ratchet it was reaching for. Both re-driven through all four directions (in-sync passes, a new error fails, a resolved-but-listed entry fails, `--allow-unsynced` passes).

- **`mcp/actors.py` no longer carries a blanket `type: ignore` on its yaml import (`785bfd3`).** The `import yaml  # type: ignore[import-untyped]` existed only because the template shipped no stubs, and it suppressed every type error on that import, not just the missing-stub one; cadmus had already added `types-PyYAML`, which made the factory's ignore *unused* there — itself an error under a strict ruleset — so cadmus carried a parity exception whose entire content was this one comment. Shipping the stubs collapses that: the ignore goes, yaml is genuinely typed everywhere, and the exception has nothing left to argue.

- **The shipped Python sources are formatted at the line length the template stamps, not ruff's default (`d21f7d9`, `9904c80`, `7c6d634`).** `pyproject.toml` gives every stamped app `line-length = 120`, but this repo is not itself a Python project and carried no ruff config, so every formatter run against the template's `backend/src` used ruff's default 88 — `exceptions.py` and `main.py` were wrapped at 88, so the first `ruff format` in a new app rewrapped both and they read as drift against the factory permanently (`exceptions.py` matched in none of the nine apps). The repo now carries a `ruff.toml` pinned to the shipped `line-length` and `select` rule set (`7c6d634` mirroring the app's rules after an initial config reported template-only findings — N999 on the `{{package_name}}` source directory, BLE001 on the fan-out helper's deliberate collect-every-error catch), and the sources are reflowed to 120. A docstring that named an example route (`/items/1`, which each app then localised) is de-specified, since where the factory supplies the behaviour it supplies the words.

- **A template-owned file no longer carries a port literal the parity normaliser rewrites (`d12de3e`).** The comment added alongside the `postgres_port` fix named the number it warned about, and the gate rewrites an app's answered `postgres_port` wherever it appears — so for any app whose answer *is* that number the comment normalised differently from the reference render and a byte-identical file reported as drift; fixxxer hit it within the hour and correctly refused to converge. The comment now states the rule rather than the number: a template-owned file must not carry a literal that normalisation rewrites for some apps and not others.

- **`resolve_actor`'s docstring now says local-console is refused over HTTP, because the code always has (`25446c4`).** The docstring described the local-console registry mapping as "the only exception" to failing closed and said nothing about transport, while the code has always refused local-console over HTTP unconditionally and a test has always asserted it. Thin prose about an auth control is not cosmetic: an agent auditing the flagship app against this file read the docstring, concluded the factory permits a configured local-console over HTTP, and recorded a dated parity exception in another repo claiming a stricter posture that does not exist. Wording promoted from the flagship app's already-accurate copy.

- **`test_rate_limit.py.jinja` shipped ruff-format drift in three blocks, so every app whose gate requires clean formatting had to reformat its rendered copy by hand.** A `.jinja` extension hides every Python file in the template from ruff (`ruff.toml` sets `extend-exclude = ["*.jinja"]` because the sources are not parseable Python), which is exactly why the drift accrued unseen and would keep re-accruing: a list comprehension, a method signature, and a `monkeypatch.setattr` call each stood wrapped across lines that ruff collapses to one under the shipped `line-length = 120`. All three are package-name-independent, so the canonical form is identical across every render. Fixed by rendering the template, running `ruff format` on the rendered output, and carrying the collapsed forms back into the `.jinja` with its template expressions intact. Swept the other `.jinja` Python sources for the same class: rendering the whole template and running `ruff format --check` reports all 49 rendered `.py` files already formatted, so this was the only drifted one. Verified on 2026-08-17 by rendering the fixed template and confirming `ruff format --check` and `ruff check` both pass on the rendered file with no manual edit, and its 15 rate-limit tests still pass.

- **The stamped MCP-auth suite hard-indexed `mcp-session-id`, so the stateless `/mcp` mount the template ships (`dd48a76`) fails three of its own tests — and that blocked a real production fix from being adopted.** `main.py` mounts `/mcp` with `stateless_http=True` precisely so multi-worker apps stop dropping MCP sessions; stateless streamable-HTTP never issues a `mcp-session-id` response header, but `_drive_health_check` did `init.headers["mcp-session-id"]`, so all three end-to-end driving tests (`test_registered_identity_reaches_the_tool`, `test_valid_bearer_for_unregistered_identity_is_refused`, `test_local_console_identity_is_not_reachable_over_http`) raised `KeyError: 'mcp-session-id'`. The factory thus shipped a fix its own tests rejected: casefile runs `WEB_CONCURRENCY=5` with `/mcp` as its primary surface (roughly half its MCP calls fail "Session not found" without the fix) but adopting it meant adopting a failing test file. Fixed by promoting the stateless-aware handshake `cadmus` already carried as per-repo drift: read the header with `.get()` and attach `Mcp-Session-Id` only when present, so the handshake drives either mount and the assertions on the tool result are untouched — the fix is not a swallowed `KeyError` or a deleted assertion. Verified on 2026-08-17 by rendering the template and running the suite against a throwaway Postgres: 16 passed, the three driving tests among them; reverting to the hard index reproduces the three `KeyError`s exactly.

- **The parity gate never owned `proxy_trust.py` or `rate_limit.py`, so the one rule they exist to enforce — "do not hand-roll a second rate limiter" — went unchecked from the day they shipped.** `c6aa83b` added both to the template as the security machinery for poodle64/master-project#277: one slowapi limiter whose storage is a deployment choice, and the trusted-proxy boundary it keys a caller on. #277 exists precisely because four apps had each written their own limiter (one 586 lines) and six had none; `rate_limit.py`'s own docstring forbids a second implementation. But neither file was added to `TEMPLATE_OWNED`, so the parity manifest — the only gate that measures whether an app's shared machinery is a carbon copy — could not see them, and an app could quietly re-grow the exact divergence #277 spent a campaign ending. Both are pure machinery: the sole per-app difference the design sanctions (a per-route limit, a stronger `key_func`) lives in the routes, not in these files, so a carbon copy is what every app owes. Now gated; the manifest grows 47 → 49 files.

  The fleet figure fell 79% → 77% on the change, which is the point: it fell because the gate now sees drift that was always there. Six apps (cadmus, earworm, eight, mission-command, seshat, tapestry) sit one docstring-only commit (`4f35cc7`) behind on `rate_limit.py`; portcullis has re-homed its limiter into `api/middleware/`; casefile and the flagship app carry neither file — none of it visible while the files were ungated. `proxy_trust.py`, by contrast, is already a byte-identical carbon copy in all six apps that have it, so gating it booked six real matches the gate had been ignoring. Verified on 2026-08-17 by regenerating the manifest with `copier` (the reference render carries both files, no `::warning::` for either) and re-running `--fleet`: matches rose by the six `proxy_trust.py` copies, and each app's `rate_limit.py` state is now surfaced to converge or except at its next stamp. Refs poodle64/master-project#277.

- **The runtime image never received `backend/gunicorn.conf.py`, so every app stamped from v2026.8.5 onward built a green image that crashlooped the moment it deployed.** `entrypoint.sh`'s final line execs `gunicorn --config backend/gunicorn.conf.py`, and v2026.8.5 added both that line and the config file — but not the matching `COPY` into the runtime stage. The file lives at `backend/`, not under `src/<package>/`, so the `--no-editable` venv does not carry it either; nothing put it in the image. The failure was quiet and misleading: migrations ran, the environment stamped, "Starting application server..." printed, then gunicorn exited with `Error: 'backend/gunicorn.conf.py' doesn't exist` and the container restarted and did it all again — a reader watching successful migrations scroll past had to look carefully to notice the server never came up. Latent for weeks in any repo that had not deployed since the bump; the first deploy after it took poodle64/seshat's library down. Fixed by adding the one `COPY` to `Dockerfile.jinja`, placed with the entrypoint it serves and commented as required-at-runtime.

  Verified on 2026-08-17 by stamping the template and building the image, not by trusting a successful build — a green build is exactly what shipped the defect. The pre-fix image builds (exit 0) then dies with the exact `'backend/gunicorn.conf.py' doesn't exist`; the fixed image boots gunicorn (`ready to accept connections (5 worker(s))`) and answers `/openapi.json` with 200, and on the container's real entrypoint against a throwaway Postgres runs migrate → stamp → gunicorn to a stable container answering both `/openapi.json` and the DB-backed `/api/system/health` with 200.

  The gate that should have caught this could not: the reusable image workflow's `smoke-command` is caller-supplied and empty by default, the template ships no build caller, and the hand-rolled per-app checks (seshat's was an air-gapped import check) never start the server. That gap — an image gate that actually boots the server — is tracked separately as #4.

- **Three exception call sites passed a `str` to a `details` parameter typed `dict[str, Any] | None`, so a freshly stamped app failed its own mypy gate on the first backend commit.** `BackendBaseException.__init__` serialises `details` straight into the JSON error body, and its docstring is explicit that a bare sentence goes in `message`, not `details` — so the fix keeps the dict contract rather than widening the type. The system health probe's database-unreachable raise now wraps the exception text as `details={"reason": str(exc)}`; the two MCP actor-gate refusals in `mcp/auth.py` move the bare sentence into `message` and carry their structured fields in `context`. The template's pre-commit mypy hook runs bare (`cd backend && uv run mypy src`) with no baseline, so a newly stamped app could not commit any backend change at all until these were corrected by hand. Verified on 2026-08-17 by stamping at tag `v2026.8.13` and running `uv run mypy src`: exactly three `arg-type` errors, no others. Refs poodle64/master-project#207.

## [2026.8.13] - 2026-08-14

### Removed

- **`packages: read` on the frontend-ci caller.** It was granted so the reusable's install could reach GitHub Packages, which is retired — so the grant is now an unneeded permission on every app, and its comment asserted a dependency that no longer exists. Found because a convergence lane faithfully copied the stale comment into an app while retiring that very arrangement.

- **The `gh_pkg_token` build secret in `compose.yaml`, which 2026.8.12 claimed to remove and did not.** The edit was made and then left unstaged while the rest of that release was staged by explicit path, so the tag shipped without it and a freshly scaffolded app still declared a secret for a registry it no longer uses. Caught by re-reading the working tree rather than trusting the release note — which is the only reason it did not sit there indefinitely.

## [2026.8.12] - 2026-08-14

### Removed (BREAKING for the container build, in the good direction)

- **The GitHub Packages arrangement for installing `@poodle64/*` is deleted, not moved.** Publishing moved to public npm on 2026-08-04 (OIDC trusted publishing, no token anywhere) and the consumption side never followed it. Every stamped app was still mounting a `read:packages` token as a **required** BuildKit secret, writing a temp `.npmrc`, and pointing the `@poodle64` scope at `npm.pkg.github.com` — a registry that demands an authenticated read even for a public package, which is precisely why an unconfigured install 404s.

  `registry.npmjs.org` serves the same packages anonymously, so the scope line, the token mount and the temp npmrc all go and `RUN pnpm install --frozen-lockfile` stands alone. **A container build no longer needs a build secret at all** — drop `--secret id=gh_pkg_token,...` from any local build command, and the CI workflow that supplies it.

- **`frontend/.npmrc` is now a template-owned file** in the parity manifest. It was the one frontend config nothing checked, which is how two apps kept a scope line the factory had already dropped.

## [2026.8.11] - 2026-08-14

### Fixed

- **A template file must never name a specific app, and 2026.8.9's mypy comment named three.** The parity normaliser rewrites an app's own name to a placeholder wherever it appears, precisely so `entrypoint.sh` naming `milton.main:app` and one naming `seshat.main:app` hash identically. It cannot tell an identifier from prose — so a comment naming earworm, mission-command and milton normalised differently in exactly those three repos and nowhere else, and would have shown them permanent drift no convergence could clear.

  The comment is now app-free and carries the warning, so the next author does not rediscover it. The incident detail it was carrying belongs in the commit message regardless (`core/conventions.md` §Comment Density).

## [2026.8.10] - 2026-08-14

### Added

Three settings the apps had already worked out and the factory had not. Each was found in exactly one app during the #274 convergence pass, each is right for all ten, and each is now the template's.

- **`strictPort: true` on the dev server** (from mission-command). Ports are allocated in the household registry, so a vite dev server that silently walks to the next free port lands on one another app owns. Failing to start is the correct behaviour.

- **`no-descending-specificity: null` in stylelint** (from mission-command). Scoped-component CSS legitimately produces descending specificity — each component owns its own cascade — so the rule fires on correct code and trains people to ignore stylelint.

- **`src/lib/api/openapi.json` in `.prettierignore`** (from milton). Only milton commits the spec today, but ignoring a generated artefact everywhere costs nothing and stops the next app rediscovering it.

## [2026.8.9] - 2026-08-14

### Added

- **mypy now runs in pre-commit, not only in CI.** CI-only was the fleet's stated position until 2026-08-14, when three apps failed CI on strict-mode errors in a single night — earworm with 46 across 15 files, mission-command with 18, milton with its own set. Every one of them was committed locally against a green pre-commit that never type-checked anything, so "pre-commit passed" was read as "the suite is clean" and a whole class of error reached `main` unopposed in three repos at once.

  earworm added the hook locally and recorded it as too expensive to propose fleet-wide, because `pass_filenames: false` makes mypy re-read the whole tree whatever is staged. That cost was estimated, not measured. Measured: **0.41s** over 140 source files with a warm incremental cache. The objection does not survive the measurement, so the hook is the factory's.

  It also lands here with a defect fixed. earworm's copy carried `files:` **twice** on the same hook, so YAML's last-key-wins left it gated on `^backend/(pyproject\.toml|uv\.lock)$` — the hook added to catch type errors in source never ran when source changed. That is exactly the failure mode a per-app copy produces and a factory copy does not.

- **The parity manifest ships with the template (`template/.template-parity.json`) and regenerates on commit** rather than by a step someone has to remember. A stale manifest silently passes every app that matches the OLD template, which is the one failure a parity gate must not have.

### Fixed

- **`svelte({ hot: false })` was removed in vite-plugin-svelte 7 and the template still shipped it.** portcullis had already been bumped to 7 and fixed itself locally; the other nine sat on 6.x carrying an inert option that would have errored on the first Renovate bump. Verified against both 6.2.4 and 7.x, because the template has to work on both while the rollout is in flight.

- **The shipped `.gitignore` hid the template's own `.vscode` sources**, so the editor config the factory exists to distribute could not be committed from the template repo itself.

## [2026.8.8] - 2026-08-14

### Changed (BREAKING) — `details` is structured, and only structured

`BackendBaseException.details` is now `dict[str, Any] | None`. It was `str | None`; v2026.8.7 briefly widened it to `str | dict[str, Any] | None`, which was wrong — a union is two doors onto one job, exactly what `master/umbrella.md` names as the defect, and "backward compatible" is not a virtue this estate recognises (`core/code-quality.md` §No Backwards Compatibility).

`details` is serialised straight into the JSON error body. A mapping is what a caller can act on programmatically; a bare sentence belongs in `message`, which already exists for it. So the mapping is the shape, and the string case is simply deleted rather than accommodated.

**Migration:** every `details="some sentence"` call site becomes either `details={"reason": "some sentence"}` with a key that means something, or moves the sentence into `message` and drops `details` entirely. Prefer the second where the string was only ever prose — an invented key is not structure.

v2026.8.7 is superseded on the day it was cut and should not be adopted; it reached one consumer (mission-command) before this correction and that repo comes to 2026.8.8 directly.

## [2026.8.7] - 2026-08-14

### Fixed — `details` accepts structured data again

`BackendBaseException.__init__` typed `details` as `str | None`. It is serialised straight into the JSON error body, so a dict was always the more useful shape — a caller reading `{"field": "email", "reason": "taken"}` gets structured detail, where a stringified dict has to be re-parsed to be useful at all.

The narrow type was not merely suboptimal, it was silently destructive. `exceptions.py` reads as template-owned scaffolding, so a stamp takes the template's copy — and mission-command, which had `details: dict[str, object] | None`, had that contract replaced under 18 call sites still passing dicts at v2026.8.4. Its `Python CI` has been failing mypy ever since, unnoticed, because the app's own test suite and pre-commit both pass: only CI runs mypy.

`details` is now `str | dict[str, Any] | None`. Backward compatible for every app already passing a string or nothing, and it restores the richer contract for those that were carrying one.

The wider lesson is recorded here rather than in the code: a file that looks like scaffolding can still carry a contract the app's own code depends on, and "template-owned files take the template's version" is not safe for those without checking the call sites first.

## [2026.8.6] - 2026-08-13

Seven apps were adopted or updated onto the template today, and each hand-applied fixes that had landed on `main` without a tag. `copier` resolves a template by its latest TAG, so every one of them was invisible: this release is what actually delivers them.

### Added — the template ships a formatter

**Prettier.** The template shipped `eslint-config-prettier` and nothing else, so a stamped app inherited a config that only turns OFF eslint's formatting rules — no formatter, no config, no format script. Of the seven apps onboarded today, one carried its own Prettier setup and the rest had none, which is the per-repo variance `master/umbrella.md` §"collapse to ONE mechanism per job" exists to prevent. Prettier now ships whole: the dependency, `.prettierrc`, `.prettierignore`, `format` / `format:check` scripts, and a pre-commit hook.

The settings are the household's existing frontend consensus — tabs, single quotes, no trailing comma, 100 columns, the svelte and tailwind plugins — already agreed by milton, portcullis, core-memory, cadmus and design-system. A fresh stamp matches its siblings with no decision to make. `lint` becomes `prettier --check . && eslint .`, which is the shape the shared `frontend-ci` reusable already documents for `pnpm lint`, so format drift fails CI with no change to the reusable. `eslint-config-prettier` stays: with a real formatter present it is finally doing its actual job of standing eslint down from formatting.

Prettier is scoped to `frontend/`, as `ruff-format` is to `backend/`. Root YAML and Markdown stay unformatted deliberately — the shared workflow templates carry `prettier-ignore` markers precisely because prettier strips the step indentation they rely on.

Every frontend source in the template is reformatted to that style, so a fresh stamp passes its own `format:check` rather than failing the first gate it meets. The two design-gate baselines and the generated `schema.d.ts` are in `.prettierignore`: another tool owns their layout, and reformatting them turns each write into a two-tool diff.

### Fixed

Surfaced by stamping and driving BOTH modes — `has_frontend` true and false — which nothing had done since the SPA work landed.

- **A backend-only stamp could not import its own `main`.** The SPA fallback added in 2026.8.5 put only its four imports inside the `has_frontend` conditional; the `_SPAStaticFiles` class, the build path and the prefix constants stayed outside it. `has_frontend=false` therefore produced `NameError: name 'StaticFiles' is not defined` on the first import of `main`, so the whole test suite and the server were dead on arrival. The block now sits inside the conditional with its imports, and `Path` / `project_root` are conditional with it since nothing else in the module uses them.
- **`conftest.py` imported a module the declared dependency floor does not ship.** The floor was `testcontainers[postgres]>=4.13.2`, and `testcontainers.community.postgres` first appears in 4.15.0 — verified against 4.13.2, 4.14.0 and 4.15.0. A fresh stamp resolved 4.15.0 and worked, so the mismatch was invisible; an app taking the change by `copier update` against a lock pinned to 4.13 or 4.14 would import a module its own dependency does not have. The floor is now 4.15.0.

Surfaced by the third ADOPT run (`eight`).

- **No environment variable reached any settings section.** `Settings` declared each section as a class-body instance (`database: DatabaseSettings = DatabaseSettings()`), and pydantic rebuilds a nested settings default from the PARENT's sources — which know only the `DATABASE__POSTGRES_HOST` spelling. A bare `POSTGRES_HOST` therefore reached nothing and the section fell back to its own field defaults or to `.env`, so a container configured entirely by environment silently ran on `localhost:5432`, and the test harness's "never inherit ambient `POSTGRES_*`" guarantee was not one: `.env` won. Sections are now built in `get_settings()` and passed as init arguments, which outrank every source, so each section's own env → `.env` → default resolution stands.
- **`DEBUG=true` rendered a full traceback to the caller.** The app factory passed `settings.debug` to `FastAPI(debug=...)`, which installs Starlette's interactive error page. `ServerErrorMiddleware` checks that flag BEFORE the registered `Exception` handler, so the sanitised 500 body never ran and `core/security-standards.md`'s no-stack-traces rule was broken by a single env var. The flag is hardcoded `False`; `settings.debug` still drives logging verbosity.
- **`.envrc` broke two `core/direnv.md` invariants.** It neither overrode `direnv_layout_dir` (so a checkout inside a file-sync folder got an in-tree `.direnv/` churning watched-file mtimes) nor preferred Nix when a `flake.nix` is present (so a stamped app on a host whose toolchain comes from the flake lost it).

Surfaced by the second ADOPT run (`earworm`).

- **The test suite could not collect: `conftest.py` imported a `testcontainers` module the app's resolved version did not have.** A stamped app's very first `pytest` run died resolving its own database fixture. Diagnosed at the time as a module path that does not exist and switched to `testcontainers.postgres`, which is in fact the deprecated alias — the real fault was the dependency floor, and both halves are settled in this release's `Fixed` section above: the import is `testcontainers.community.postgres` and the floor is 4.15.0.
- **The image build could never authenticate in CI.** The Dockerfile mounted its GitHub Packages token as a BuildKit secret named `npm_token`, while the household's own reusable image workflow (`master-project/.github/workflows/docker-image-simple.yaml`) supplies it as `gh_pkg_token` — and the mount is `required=true`, so every stamped app's first `Build and Push Docker Image` run failed on a secret that was there under another name. Both the Dockerfile and `compose.yaml` now use `gh_pkg_token`; the local build variable is `GH_PKG_TOKEN`.
- **The SPA fallback swallowed every unmatched API path as HTML 200.** Only `_app/` was excluded from the `index.html` fallback, so `POST /api/does-not-exist` returned the app's own HTML with a 200 rather than a 404 — a misconfigured machine client got a page instead of an error it could act on, and a wrong path looked like a working one. `main.py` now excludes the API namespaces (`api/`, `mcp/`) alongside `_app/`; an app mounting a further namespace adds it to `_API_PREFIXES`.

Surfaced by the first UPDATE run (`mission-command`, v2026.7.5 → v2026.8.4) — the first repo to take the template forward by `copier update` rather than a fresh stamp or an adopt.

- **The stamped deployment-environment migration broke an updating app's revision chain.** `down_revision` names the template's own initial revision, `825a4116c834`, which exists only in a freshly stamped app. An app taking it by update gets `KeyError: '825a4116c834'` while alembic builds its revision map — surfacing as a pytest INTERNALERROR, not a migration error, so it reads as a harness fault. The template cannot know an app's head, so the migration's docstring now says to repoint it, and names the symptom.
- **Rule citations across the stamped tree pointed at paths the rules-library no longer has.** `dev-platform/30-canonical-app-shape.md`, `svelte/20-sveltekit-frontend.md`, `python/71-python-testing.md`, `auth-patterns/proxy-delegated-auth.md`, `ai/sidekick-tooling.md`, `infra/20-dev-services.md` and the `core/10-`, `core/20-`, `core/71-`, `core/73-` numbered forms were all stamped into every app, which then carried them into its own new files. Repaired here so an app stops inheriting them.
- **`main.py`'s docstring described a `combine_lifespans` helper the file does not have** — the lifespan chains the db engine and the FastMCP lifespan directly.
- **`README.md` and `compose.yaml` still pointed at the shared dev Postgres**, which no longer exists: `dev-environment.md` §"There Is No Development Database" is the current shape.
- **`playwright.config.ts` referred to `vite.config.ts.jinja`** — a template-authoring filename leaking verbatim into every stamped app.

## [2026.8.5] - 2026-08-13

`fixxxer` was the first repo taken through the ADOPT path — stamped over an existing, unstamped app rather than scaffolded fresh. Everything below is a defect that run surfaced, each one invisible to a greenfield stamp because a fresh app never drives the surface it breaks.

### Fixed

- **The SPA mount 404d every client-side deep link.** `StaticFiles(html=True)` serves `index.html` for a directory, not for a path the client router owns, so a stamped app was reachable only from its root: `/items/1` returned JSON 404 rather than the app. `main.py` now falls back to `index.html` on a 404, except under `_app/`, where a miss is a genuinely missing asset and must stay a 404 rather than return HTML to a script tag.
- **The Vite dev proxy could not authenticate against its own backend.** The Authentik identity headers sat on `server.headers`, which sets headers on Vite's response to the browser — the backend never saw them, so every `/api` call 401d and the client bounced to the Authentik outpost. They move onto the `/api` proxy entry, which is what `proxy-delegated-auth.md` §Development specifies.
- **`alembic.ini` lost `path_separator`**, so every alembic invocation printed two deprecation warnings and fell back to splitting paths on spaces.
- **`conftest.py`'s "point the suite at a real test server" message rendered as `(Undefined, Undefined, Undefined, Undefined)`** — jinja evaluated the literal `{HOST,PORT,USER,PASSWORD}` brace group instead of emitting it.
- **`exceptions.py` and `logging.py` were wrapped narrower than the line length the template's own ruff config stamps**, so the first `ruff format` in a stamped repo rewrote them and the first commit carried a formatting diff nobody authored.
- **`app.css` re-declared `@custom-variant dark` and imported `tw-animate-css`**, both of which `@poodle64/ui/styles.css` has owned since `2026.7.6`; `sveltekit-frontend.md` forbids an app carrying either. The app-level `tw-animate-css` dependency goes with them.
- **The sidebar tokens hardcoded a near-black in the light `:root` block**, so a stamped app that grows a drawer gets a dark rail in light mode. They now track the shared surface ladder (`--ds-color-surface-1`/`-2`), which moves with the palette instead of pinning a second neutral.

### Added

- **An ADOPT procedure in the README** — stamping over an existing app, and the six reconciliation steps that are not obvious from the greenfield path.

## [2026.8.4] - 2026-08-13

Only 3 of the estate's 10 full-stack apps were ever stamped from this template, and all at old tags. the flagship app and `cadmus` — the two apps `canonical-app-shape.md` names as its reference implementations — were never stamped at all. Hand-built, never downstream of the factory, they each grew the same scaffolding alone and diverged doing it. This release harvests what they grew, settles every disagreement once, and makes the template the canonical source rather than the trailing one.

### Changed — the two design gates are now one version each

`check-ui-drift.mjs` and `check-design-craft.mjs` existed in three divergent copies: template 216/229 lines, the flagship app 364/330, cadmus 395/379, all different from each other. Both apps had independently grown their gates roughly 80% past the template. Each gate is now a single version, the union of the genuinely better behaviour.

**check-ui-drift.mjs.** Keeps the template's `import.meta.url` anchoring — the script resolves the same paths from pre-commit's cwd (repo root) and from `pnpm lint:drift` (frontend/), which neither app's `process.cwd()` version can. Adopts the flagship app's **delegating-composition exemption**: a local file that imports the shipped component of the same name is a wrapper, not a fork, and name-only matching flagged a legitimate one that would have been "fixed" by deleting it. Carries cadmus's third rule, `surface-brief-divergence`, which the template had deliberately dropped — it is inert without `docs/product/surfaces/`, so an app that keeps no briefs never sees it fire, while an app that adopts them gets the gate instead of re-porting it. Carrying it brings back the non-uniform baseline key it needs: one page can compose several undeclared components, so a uniform `${rule}:${file}` key banks them all at once and goes silent exactly when a new divergence lands. Cadmus's `records/` exemption is **not** inherited — it is an app concept, and a route that legitimately owns its title banks the finding instead.

**check-design-craft.mjs.** Carries **live mode** from both apps as an opt-in `--live` flag (`pnpm lint:design:live`), with pre-commit still static-only. Dropping the capability did not stop apps having it; it only meant each one ported it back by hand. Keeps the template's honouring of impeccable's own `severity: "advisory"` classification, which neither app has. Ships the three prose suppressions both apps independently agreed on (`em-dash-overuse`, `marketing-buzzword`, `aphoristic-cadence`) — these are household writing conventions reaching the UI as-is, not UI defects, and an empty default just made every app re-derive the same call. App-measured suppressions are still argued locally and never inherited from another app's measurements.

The scripts move to a `.jinja`-rendered form where they need the app's name or port; both baselines stay app-owned via `_skip_if_exists`.

### Added — backend production runtime

- **`backend/entrypoint.sh` and `backend/gunicorn.conf.py`.** The template had neither, so every app reinvented production startup. Startup is now migrate → stamp the deployment environment → `exec gunicorn`, and the Dockerfile hands off to it rather than running migrations inline, so the stamp re-arms on every boot. Worker count uses the flagship app's container-aware formula, not cadmus's `cpu_count() * 2 + 1`: inside a cgroup-limited container that reads the **host's** cores and over-provisions into the OOM killer.
- **Deployment-environment stamp** (`db/environment.py`, `db/stamp.py`, `tests/support/explicit_server_guard.py` and its tests). Development points at the real database and a tunnel makes production present as localhost, so no client-side check can tell them apart; the suite reads a marker row in the database itself and refuses to run against one that declares itself production. Both apps built this independently, fail-closed in both.
- **A REST health endpoint** (`GET /api/system/health`). The template had none at all — only an MCP `health_check` tool. The shape is the union: cadmus's typed liveness response (`status`, `version`, `environment`, `timestamp`) plus the flagship app's `SELECT 1` dependency ping, the only check permitted to return 503.
- **Middleware the household rules already required and the template omitted**: request-ID propagation (the flagship app's; cadmus has none), request logging with timing, security headers, and configurable CORS. Headers are set in Python, cadmus's call — the flagship app punts them to nginx, and an app must be safe standalone.
- **Secret redaction in the log formatter** (the flagship app's; neither the template nor cadmus had it): JWTs, `Bearer` tokens, `password`/`token`/`secret`/`api_key` pairs and emails.

### Added — frontend scaffolding

`vitest.config.ts` (cadmus's minimal baseline, not the flagship app's memory-tuned one — that solves a large-suite problem a fresh app has not got), `playwright.config.ts`, `components.json` and `src/lib/utils.ts`'s `cn()`, `src/app.d.ts`, `src/lib/api/index.ts`, a 30-second request timeout, and `redirectToAuthentik()` with the 401 middleware that calls it.

Playwright takes cadmus's safety pattern, and the reason generalises: there is one database and no staging environment, so the E2E suite gets a **dedicated port**, a **dedicated synthetic identity**, and `reuseExistingServer: false`. A run must never adopt the session the operator has open. Reporters take the flagship app's fuller set, a strict superset.

Example `vitest` and `playwright` specs ship, so a fresh stamp's suites run green instead of exiting 1 on "no test files found" — with CI now running frontend tests, a scaffold that cannot pass its own suite is a gate disabled in week one.

### Added — root, CI and container

`.gitleaks.toml` (the template shipped the gitleaks hook with no paired config, so the first placeholder in a stamped `.env.example` blocked the initial commit — both apps had written the same allowlist), the two handoff-governance pre-commit hooks, and `cleanup-container-images.yaml`. The Dockerfile pins pnpm through `corepack prepare` (both apps hit a floating pnpm breaking the build), stamps `GIT_COMMIT`, and runs as a generic `appuser` at uid 1000, matching the numeric `--chown` every `COPY` already used.

### Fixed

- **`check-pii` pointed at a hook path that no longer exists.** Both apps agree the current path is `.claude/hooks/master/precommit/pii.py`; the template's hook had been running nowhere.
- **CI ran no frontend tests.** The reusable defaults `run-tests` to `false` and the template never set it. It also lacked `packages: read`, without which the reusable's install of `@poodle64/*` from GitHub Packages loses its token — a caller's permissions are the ceiling for what it calls.
- **Three config bugs a fresh stamp shipped with.** stylelint rejected Svelte's `:global()` and Tailwind v4's `@utility`/`@plugin`; eslint failed on any deliberately-unused `_arg`. All three would have bitten the first real component.
- **The API client had no `onError` middleware**, so a network failure or timeout abort threw past every call site's `if (error)` contract and leaked its timeout timer. `sveltekit-api-client.md` requires that path normalised once.
- **`extractApiError` reported a network failure as a bare "Error".** It checked the backend envelope first, and an `Error` is an object carrying a string `message`, so a `TypeError` from a failed fetch matched that branch and the `instanceof TypeError` arm below was unreachable. Found by the scaffold's own new example spec.
- **`eslint-plugin-tailwindcss` is back.** The template had dropped it because v4's flat/`recommended` export crashes ESLint; both apps run the same version fine by wiring the rule directly and never importing that export.
- **Local copies of the `WithoutChild`/`WithElementRef` type helpers dropped** — `@poodle64/ui` ships its own, and `sveltekit-frontend.md` §Utils calls a local copy a fork. `tsconfig.json` gains the `noUncheckedIndexedAccess` and `verbatimModuleSyntax` that `typescript-basics.md` requires.

### Settled prose

Where the three trees said the same thing three ways, one wording wins and the template carries it: pre-commit hook names keep the plain `'<domain> - <Sentence case>'` style (cadmus already matched; the flagship app's emoji/`·` style is the outlier); the exception hierarchy takes `BackendBaseException` / `AuthenticationError` / `ForbiddenError` / `UpstreamServiceError` / `ServiceUnavailableError`, which is where both apps converged **against** the template's `AppError`/`AuthError`, with `ForbiddenError` beating the flagship app's `PermissionError` because that shadows a Python builtin; the API error shape is `ApiErrorInfo`, which cannot collide with an `ApiError` a generated OpenAPI schema may define; the toast mount keeps `Toaster` with cadmus and the flagship app's `closeButton position="top-right"`.

`.pii-patterns.json` was deliberately **not** harvested despite both apps carrying one: `docs/master/templates/pre-commit-config.md` is explicit that the repo-local file is added on demand, because an empty stub in every repo reads as coverage it does not provide.

### Proof — two real stamps, driven

- **`has_frontend: true`** renders with no unresolved Jinja and no leaked reference-app names. Backend: `uv sync` then **33 tests pass**. Frontend: `pnpm install` (no interactive esbuild prompt), `pnpm build`, `pnpm check` (407 files, **0 errors**), `pnpm lint`, `pnpm lint:css` all clean; `pnpm test:run` **5 passed**; `pnpm exec playwright test` **1 passed**, driving a real Chromium against the dedicated E2E port.
- **Both gates exit 0 against the freshly stamped tree with empty baselines**, run from both the frontend package and the repo root (the pre-commit cwd) — the failure mode `canonical-app-shape.md` warns about, checked rather than assumed.
- **`has_frontend: false`** renders with no frontend directory and no design hooks in the rendered pre-commit config; every YAML and JSON file parses; the same 33 backend tests pass.

## [2026.8.3] - 2026-08-10

### Added

- **The UI-drift gate is now stamped into every `has_frontend` app — the sibling of the design-craft gate (2026.8.2).** `frontend/scripts/check-ui-drift.mjs` reads the component set `@poodle64/ui` actually ships and fails the app for hand-rolling what the package already provides, as a `repo: local` pre-commit hook (`design-drift`) gating on NEW findings against `frontend/.ui-drift-baseline.json`. It catches the reuse class every other gate is blind to — a hand-written component compiles, renders, type-checks and passes its tests, and is only wrong once a human sees it does not match the rest of the app. `canonical-app-shape.md` has bound every app to this gate (naming `repos/cadmus/scripts/check-ui-drift.mjs` as the reference implementation) since before the craft gate; until this stamp nothing wired it — coverage outrunning implementation, the same rule-outruns-wiring defect the craft gate closed a version earlier.
  - **Two checks, both universal to any app on the shared package.** (1) A local `.svelte` component whose name matches one the package ships — `components/ui/` excluded, since those are the app's own shadcn primitives for what the package genuinely does not ship. (2) A route writing its own `<h1>` instead of composing the shared `PageHeader`.
  - **The third cadmus check is deliberately not carried.** Cadmus also fails a route composing a component its surface brief does not name; surface briefs were not promoted to the household standard (master-project#249 — four briefs against thirty routes in cadmus's own home app), so a template demanding them would enforce a contract the estate has decided against. An app that adopts surface briefs adds that check back locally, with its own `docs/product/surfaces/` contract behind it.
  - **Anchored to the frontend package, not a repo root.** Cadmus's reference keys off `process.cwd()` and a root pnpm workspace; the household template nests the frontend, so the script resolves its paths from `import.meta.url` and runs identically from the pre-commit cwd (repo root) and `pnpm lint:drift` (frontend/). Its baseline key stays the uniform `${rule}:${file}` because both carried rules are one-finding-per-file — with a comment preserving cadmus's measured fail-open lesson should a multi-per-file rule ever be added back.
  - **The baseline is app-owned:** stamped once empty and added to `_skip_if_exists`, so `copier update` never wipes the debt an app has banked. The script is template-owned and updates normally. `pnpm lint:drift` runs it by hand.
  - The hook is wrapped in the existing `{% if has_frontend %}` block, so a backend-only stamp never carries a gate it cannot run.

### Fixed

- **The template's own starter `+page.svelte` was itself violating the invariant the new gate enforces** — it wrote a raw `<h1>`/`<p>` page title instead of composing the shared `PageHeader`, so every app ever stamped from this template was born non-conformant, caught by nothing. It now composes `PageHeader title=… subtitle=…`. This surfaced exactly as the drift gate's own proof demanded: a fresh stamp could not pass an empty baseline until the scaffold itself was made conformant — which is the finding, not a reason to pre-populate a baseline.

### Proof — a real stamp, driven, not a copy-paste claim

- A `has_frontend=true` stamp scans clean against the empty baseline: exit 0, zero findings, from both the pre-commit cwd (repo root) and `pnpm lint:drift` (frontend/), against the real `@poodle64/ui` component set. The design-craft gate still passes on the same fixed scaffold.
- Run against the pre-fix scaffold, the gate failed on `src/routes/+page.svelte [hand-rolled-page-title]` — the template defect fixed above, caught by the gate that now ships beside the fix; `page-header` sat unused in the gate's own "never imports" list, precisely what the scaffold should have been composing.
- Real violations fail it: a local `Card.svelte` duplicating `@poodle64/ui/card` and a second route writing its own `<h1>` produced exit 1 naming both, while an app-owned `components/ui/…/Card.svelte` was correctly exempt. Banking them with `--baseline` grandfathers them (exit 0); a further new `Badge.svelte` then fails on the new one alone. A missing `@poodle64/ui` exits 2 with a clear message, never a silent pass.
- A `has_frontend=false` stamp renders valid YAML with both design hooks cleanly absent.

## [2026.8.2] - 2026-08-10

### Added

- **The design-craft gate is now stamped into every `has_frontend` app, so a freshly stamped app carries it from birth.** `frontend/scripts/check-design-craft.mjs` wraps `impeccable@3.5.0` (an offline anti-pattern detector — no LLM, no API key, no network) in a baselined debt register and runs as a `repo: local` pre-commit hook (`design-craft`), gating on NEW hard findings against `frontend/.design-craft-baseline.json`. It catches the craft class every other gate is blind to — a nested card, a side-tab accent border, gradient-text, decorative slop — that compiles, renders, type-checks and passes its tests, and is only wrong once a human looks at the rendered page. `impeccable` joins the frontend dev dependencies and `pnpm lint:design` runs it by hand. Promoted into `rules-library/platform/canonical-app-shape.md` on 2026-08-10 on cadmus's measured record; until this stamp, the rule bound every app to the gate while nothing wired it — coverage outrunning implementation, the exact failure the household's secrets rule names elsewhere.
  - **Static mode only.** impeccable's `--live` browser sweep is deliberately not carried across: the rule makes only static mode binding, and a browser-driving pre-commit hook buys flakiness for no proven return. The script drops all of cadmus's live-mode machinery (browser resolution, route/viewport sweeps, the `live:` baseline namespace).
  - **Hard vs advisory split.** Hard findings fail the commit; advisory findings are reported, never fail, never baselined — roughly two thirds of what such a detector reports on a real app is noise, and a version without the split gets `--no-verify`'d within a week. The script honours impeccable's own `severity: "advisory"` classification directly (a decorative grid background, em-dash saturation), so a natively-advisory tell can never fail a commit — a correctness fix over the reference script, which enumerates those by hand.
  - **Empty app-local advisory set, on purpose.** Cadmus carries nine advisory suppressions; every one is either a live-mode finding a static gate never produces (`low-contrast`, `clipped-overflow-container`, `layout-transition` on the shared shell) or a cadmus-specific taste call (its single typeface, its own `app.css` atmosphere glows). None is both static-reachable and universal, so a fresh app inherits none — suppression is argued per app with a dated reason, never silently inherited.
  - **The baseline is app-owned:** stamped once empty and added to `_skip_if_exists`, so `copier update` never wipes the debt an app has banked. The script is template-owned and updates normally.
  - The hook is wrapped in `{% if has_frontend %}` (the shipped `.pre-commit-config.yaml` became a `.jinja` to allow the conditional), so a backend-only stamp never carries a gate it cannot run.
- **Proof — a real stamp driven both ways, not a copy-paste claim.**
  - A `has_frontend=true` stamp scans clean against the empty baseline: exit 0, zero findings, from both the pre-commit cwd (repo root) and `pnpm lint:design` (frontend/). The template's own generated markup trips nothing static, so nothing needed pre-populating and no template markup defect surfaced.
  - A real violation fails it: a side-tab accent border and a gradient-text heading added to the starter `+page.svelte` produced exit 1 naming `src/routes/+page.svelte [side-tab]` and `[gradient-text]`. Banking them with `--baseline` grandfathers them (exit 0); a further new side-tab in another file then fails on the new one alone; a natively-advisory grid background is reported under advisory and passes.
  - A `has_frontend=false` stamp renders valid YAML with the hook cleanly absent.

## [2026.8.1] - 2026-08-06

### Added

- **This repo's own root now carries a `.pre-commit-config.yaml`** (gitleaks + the household `check-pii` hook + standard file hygiene), separate from the `template/.pre-commit-config.yaml` stamped into scaffolded apps. Previously commits to `copier.yml`, `README.md`, and everything under `template/` carried no PII guard and no secret scan at all — only the apps this repo produces were protected, never the factory itself. Installed and driven both directions: a staged PII-shaped probe is blocked, a clean probe passes.
- **`template/.github/workflows/security.yaml.jinja`**: a thin caller of the master-project `security-checks.yaml` reusable (gitleaks, Python dependency audit, Trivy filesystem scan, CycloneDX SBOM — `node-dir: frontend` added only when `has_frontend`), so every scaffolded app inherits CI security scanning from day one. Previously the template shipped `canonical-shape.yaml`, `python-ci.yaml`, `frontend-ci.yaml` and `auto-label-issues.yaml` but no security workflow at all, and the reusable had zero callers estate-wide. Verified by a real `copier copy` in both `has_frontend` states — both renders parse as valid YAML and pass the correct `working-directory`/`node-dir` inputs the reusable actually declares.

### Investigated (not fixed — see rationale)

- **Gap 3, `.claude/hooks/master/check-pii.py` symlink provisioning**: `template/.pre-commit-config.yaml` references a path copier itself never provisions (no `.claude` in the template tree, no `_tasks` entry). Confirmed via a real `copier copy`: the symlink is genuinely absent from raw output. Left unfixed — the sanctioned entry point (`/scaffold-project`) already creates every governance symlink at step 3, strictly _before_ the copier stamp at step 4d, so the path always resolves by the time `pre-commit install` runs in practice. A `_tasks` entry would duplicate that already-correct logic, hard-codes the `repos/<name>/`-under-master relative depth copier cannot itself verify, and — because `_tasks` re-run on every `copier update`, not just `copy` — would execute against every existing scaffolded app's tree on its next update, a blast radius disproportionate to guarding against a raw `copier copy` invoked outside the documented flow. Reported for an operator decision rather than hacked in.

## [2026.8.0] - 2026-08-01

### Added

- The stamped `.vscode/settings.json` gains a `[markdown]` block (`esbenp.prettier-vscode` as default formatter, format-on-save on), and the stamped `extensions.json` recommends `esbenp.prettier-vscode` unconditionally — markdown exists in every stamp, frontend or not. This is the master-project#92 charter decision (master's own `.vscode` got the same block in master commit 6013509): the household markdown standard is `proseWrap: never` (one line per paragraph), declared in the master `.prettierrc` that cascades to every app nested under the master tree.

  Formatter resolution, verified rather than assumed: the stamped frontend's `package.json` does **not** carry `prettier` as a devDependency (only `eslint-config-prettier`, which silences ESLint rules and brings no formatter), and neither do the live apps. It would not help if it did — the extension resolves the `prettier` module walking up from the _file being formatted_, and root-level markdown (`README.md`, `DESIGN.md`) never sees `frontend/node_modules`. What actually resolves, for an app nested under the master tree, is the master root's own workspace install (`node_modules/prettier` + `prettier-plugin-svelte`, landed with master commit 6013509), which also sits beside the cascading `.prettierrc` so its svelte plugin loads. A standalone checkout outside the master tree falls back to the extension's bundled prettier with no cascading config — format-on-save still works, just without the household overrides.

## [2026.7.5] - 2026-07-31

### Changed

- **`db_mode` is gone — sync SQLAlchemy is the only mode.** Per the operator's ratified household standard (`rules-library/platform/canonical-app-shape.md`: the flagship app ran the async experiment and came back, and an agent workforce writes materially safer sync code), the `db_mode` copier question is removed and every `{% if db_mode == ... %}` branch in the template collapses to the sync path: sync `create_engine`, `psycopg2-binary`, a sync session factory, sync `alembic/env.py`, sync route handlers in the example domain. An existing app's `.copier-answers.yml` carrying `db_mode` is unaffected; `copier update` ignores answers for removed questions.
- **The stamped test suite is now hermetic.** `backend/tests/conftest.py` is rebuilt on the household pattern (`rules-library/stacks/python-testing.md` §Database Integration Tests, ported from mission-command `backend/tests/conftest.py`): an ephemeral `postgres:17-alpine` testcontainer per session (random password/port), a `<PROJECT>_TEST_POSTGRES_{HOST,PORT,USER,PASSWORD}` override quartet (all-or-none, with a loud warning on a partial set), assignment over ambient `POSTGRES_*` with `POSTGRES_DB` forced to `<package>_test`, and schema built via `alembic upgrade head` in a subprocess with a head-revision assertion; never `create_all`, never the shared dev instance. The existing identity-header client and savepoint-based rollback session fixtures keep working on top. `testcontainers[postgres]` joins the stamped dev dependency group.

### Added

- `backend/alembic/versions/` ships an initial migration creating `example_items`, so the hermetic harness's `alembic upgrade head` has a real schema to build. Previously the versions directory was empty, and the example domain's table only existed on the strength of a matching model definition.
- `services/fanout.py`: a bounded `ThreadPoolExecutor` helper (`run_fanout`) for an endpoint that genuinely fans out I/O inside the sync world: the concurrency valve `30-canonical-app-shape.md` names as the replacement for an app-wide async flip. Submits a list of callables, bounds workers, and captures each callable's exception on its own result; never a silent swallow. Covered by a stamped unit test.

## [2026.7.4] - 2026-07-31

### Added

Stamps the full scaffolding set so a new app copies nothing from a sibling (master-project#230 ruling 1, poodle64/full-stack-app-template#3). Previously `template/` stamped only `backend/`, `frontend/`, `config/`, `.vscode/`, `renovate.json` and the answers file; everything else was hand-copied from whichever app happened to be handy, which is how mission-command inherited a committed `.env.example` carrying a literal unrendered `{{ project_name }}` and how the six live apps drifted three different ways on the same files.

- `.pre-commit-config.yaml`, root `.envrc`, `.gitattributes`, `.gitignore`, and an empty `.mcp.json` — the convergent files every app needs and none should hand-author.
- `.github/workflows/canonical-shape.yaml`, `python-ci.yaml` and `auto-label-issues.yaml` (always; a public repo deletes the auto-label caller as a recorded deviation, since it cannot resolve the private reusable — `core/10-ci-workflow-standard.md`), `frontend-ci.yaml` (only when `has_frontend`, closing #1) — thin callers of the `poodle64/master-project` reusables, verified live on first push.
- The stamped `.gitignore` instantiates the canonical structure from `docs/master/templates/gitignore.md`, including the `.vscode` allow-list whose leading `!.vscode/` defeats a user-global `.vscode/` ignore — without it a freshly stamped app's `.vscode` files silently never reach git.
- `DESIGN.md` and `README.md` skeletons. Both are app-owned the moment they are stamped, so `copier.yml` now lists them in `_skip_if_exists`: `copier update` creates them once and never touches them again.
- The Docker/deploy set: `Dockerfile` (multi-stage — a frontend build stage only when `has_frontend`, a `uv`-native backend build, a non-root runtime), `compose.yaml` (a local image-build-and-smoke-test compose against the shared dev Postgres — not the production stack, which lives in the fleet repo), and `.dockerignore`. The canonical shape had no deploy story at all; this defines the household's first one.
- `+layout.svelte` now wraps every route in `@poodle64/ui`'s `AppShell` instead of a bare fragment, and `+page.svelte` drops its own `<main>` now that the shell supplies one. Hand-rolling the shell per app was the recorded gap master-project#230 Finding 5 flagged; this is the template's own migration off it.

### Fixed

- `backend/pyproject.toml`'s `db_mode` conditional left indented whitespace-only lines in every rendered app regardless of which branch fired, tripping pre-commit's `trailing-whitespace` hook on the very first run. Found and fixed while building the round-trip verification for the additions above.

## [2026.7.3] - 2026-07-29

### Security

- The embedded MCP surface is now authenticated. The template mounted `/mcp` with **no gate at all**, so every app stamped from it shipped that machine surface reachable by anything on its network, and nothing in the scaffold signalled that it mattered. This is the failure mode `rules-library/core/73-verification.md` §Behaviour vs Appearance describes exactly: an open surface builds, type-checks and renders perfectly, so no existing gate could have caught it. Only driving a request at it proves anything.

  `/mcp` now sits behind the household's canonical Authentik bearer gate, lifted verbatim from the flagship app (`mcp/http_auth.py` and `mcp/actors.py` are byte-identical to the copies in the flagship app and seshat, and name no service, so they stamp unmodified and stay carbon copies). Each `/mcp` HTTP request must carry an Authentik OAuth2 bearer that validates against the OIDC userinfo endpoint; the gate is the sole writer of `x-client-id`, stripping any client-supplied value, so a caller cannot self-declare an identity.

  `mcp/auth.py` resolves that identity to an Actor through `config/actors.yaml` and the scaffold's `health_check` tool calls it, so the allow-list is load-bearing rather than decorative. Both halves are needed: Authentik serves one instance-wide userinfo endpoint that accepts a valid token from any application on the instance, so the bearer check proves identity alone and the allow-list is what restores the app boundary.

- The `local-console` principal is refused over HTTP. `ActorRegistry` seeds that identity unconditionally as the trusted in-process caller, so it is registered even when `config/actors.yaml` omits it. Combined with the instance-wide userinfo endpoint above, a token minted for _any_ application whose identity claim happened to equal `local-console` would otherwise have resolved to the `principal` actor, regardless of the allow-list. The transport check now reserves it for genuine stdio callers. This is closed in the template's own `mcp/auth.py`; the shared `actors.py` stays a byte-identical carbon copy, and the same hardening for the five apps already running the gate is raised separately (see the report accompanying this release).

### Added

- `config/sections/mcp.py` (`MCPSettings`), composed onto the root `Settings`, giving a stamped app four runtime-driven variables prefixed with its own name: `<APP>_OIDC_USERINFO_URL`, `<APP>_OIDC_IDENTITY_CLAIM` (default `preferred_username`), `<APP>_OIDC_RESOURCE_METADATA_URL`, and `<APP>_ACTORS_CONFIG_PATH` (default `config/actors.yaml`). Pointing an app at a different identity provider is a config change, never a rebuild.
- An **unset userinfo URL fails closed**: every `/mcp` request 401s. That is the shipped default, so a fresh stamp runs locally with no identity provider and its machine surface is shut rather than open. `create_app()` logs a warning naming the variable, so the closed state is never a mystery.
- `config/actors.yaml`, seeded with the `local-console` principal and the household's shared `mcp-service` gateway consumer.
- `tests/test_mcp_auth.py`: fourteen tests that _drive_ the gate rather than import it, faking the userinfo endpoint so none of them needs a live identity provider. Covers no-token, provider-rejects, provider-unreachable (503, never open), unset-URL fail-closed, valid-token-passes with identity injected, client-supplied `x-client-id` stripped, `sub` fallback, and allow-list refusal. Five integration tests drive the real mount through a full MCP handshake to an actual `tools/call`: one proves a **registered** identity reaches the tool, one proves an identity whose bearer **validates** but which is absent from `actors.yaml` is refused there, one proves the `local-console` principal is unreachable over HTTP, one proves an unauthenticated request never gets that far, and one proves the human surface's `x-authentik-*` headers do not open the machine surface.

  The suite was mutation-checked rather than assumed: reverting the mount to the raw app (the exact defect this release fixes) turns four of them red, and making the allow-list silently default an unknown identity turns the allow-list test red. A test that cannot fail is not a gate.

- `pyyaml` as a backend runtime dependency (the actor-registry loader), and a comment on `httpx` recording that the gate's userinfo client is what needs it.

### Fixed

- `cp .env.example .env`, the template's own documented dev path, made a stamped app refuse to start. The root `Settings` model read that file under pydantic-settings' default `extra="forbid"`, and `.env.example` ships nothing _but_ section-owned keys (`POSTGRES_*`, and now the MCP auth block), so every one came back as "Extra inputs are not permitted". Sections now read the shared `.env` themselves and ignore keys they do not own, which is what a composed-settings model needs: the root owns the unprefixed keys, each section owns its prefix, and a key belonging to a sibling is not an error. This is the shape the flagship app already runs. Found while driving the new `<APP>_OIDC_*` variables, which landed in the same trap.
- Settings and the SPA directory now resolve from the module rather than the working directory, via a new `config/paths.py`. `uvicorn` starts in `backend/` in dev (`.envrc`, `launch.json`'s `cwd`) and at the repo root in a container, so a relative path finds the target in one case and silently not the other. `_FRONTEND_BUILD` had exactly that defect: launched from `backend/`, `frontend/build` did not resolve, so a stamped app logged a warning and served no SPA at all.

### Changed

- `main.py` mounts the **gated** app while chaining the lifespan from the **raw** one. `raw_mcp_app` carries the FastMCP lifespan (the streamable-HTTP session manager's task group lives there), so wrapping the wrong one either leaves the session manager unstarted or leaves `/mcp` open. The gate's userinfo `httpx` client is closed on shutdown so its connection pool does not leak across app-factory lifecycles; a failure to close it is logged rather than raised, because an exception from a `finally` block replaces the one propagating out of the `try` and would hide the startup error that matters.
- The human surface is untouched and stays a separate concern. A machine caller does not traverse the human proxy, so trusting `X-authentik-*` on `/mcp` would be a bypass (`rules-library/platform/proxy-delegated-auth.md` §Scope). The sibling apps confirm browser-side auth is genuinely per-app, so it stays out of the template. `vite.config.ts` now says so at the proxy entry that made it look otherwise.

## [2026.7.2] - 2026-07-28

### Fixed

- The stamped `app.css` now imports `@poodle64/ui/styles.css`, so the shared components have a colour surface behind them. The scaffold declared the shadcn semantic names (`--card`, `--popover`, `--muted`, `--accent`, `--input`, `--secondary`, and their `-foreground` pairs) as plain custom properties in a `:root, .dark` block. That makes the variable exist but never tells Tailwind v4 they are theme colours, so `bg-card`, `bg-popover`, `bg-muted`, `bg-accent`, `bg-secondary` and `border-input` compiled to no CSS rule at all: no build error, no lint hit, no failing test, just classes in the DOM with nothing behind them. Every app stamped from this template inherited it — dropdowns with no hover state, inputs with no border, cards and popovers with no surface colour (`poodle64/design-system#3`).

### Changed

- The per-app shadcn alias block is deleted. `@poodle64/ui@2026.7.2` ships that whole surface itself, mapping _and_ Tailwind registration, so an app writing its own would only fight it. A stamped app now differentiates its palette through `--ds-color-*` alone. Sidebar and chart colours stay per app: the package ships no sidebar or chart component, and chrome hue is genuinely an app's own decision, so the scaffold still declares and registers those.
- The block's five `--status-*` convenience aliases go with it. Nothing in the scaffold read them, and `@poodle64/design-tokens` already registers `--color-status-*`, so `bg-status-success` and friends were always the working path.
- `@poodle64/ui` and `@poodle64/design-tokens` version specs raised to `^2026.7.2`.

## [2026.7.1] - 2026-07-28

### Added

- The shared `@poodle64/ui` component package is now the scaffold's component system, replacing the vendor-per-app pattern. The stamped layout imports `Toaster` from `@poodle64/ui/sonner`, and `app.css` carries a Tailwind v4 `@source` line pointing at the package's `dist/` so its classes are scanned. Without that line the shared components render unstyled, with no build error and no lint hit. WP-51 Lane WP (`master-project#174`).
- Stylelint rules covering Tailwind v4's at-rules and the household's unitless `oklch()` convention, so the standard config's CSS-spec defaults stop reporting the house style as errors.
- The README documents the tag-or-it-did-not-ship obligation: a template change pushed without a tag reaches zero apps, silently (`master-project#161`).

### Changed

- `clsx` and `tailwind-merge` are no longer declared by the stamped frontend; they now arrive through `@poodle64/ui`.
- `bits-ui` raised to `^2.18.1` to match the package's peer range, so the app and the package resolve one shared instance rather than two.

### Fixed

- ESLint no longer crashes on a fresh stamp. `eslint-plugin-tailwindcss` 4.2.0 dropped the `flat/recommended` export the config loaded, and its `no-arbitrary-value` rule is inoperative under Tailwind v4 regardless, with no `tailwind.config.js` to introspect. The plugin is removed; the binding raw-value gate is the grep gate in the master `frontend-ci.yaml` reusable.
- Stylelint now passes on a fresh stamp instead of failing on the scaffold's own `app.css`.
- `svelte-sonner` stays declared in the stamped `package.json`. It is an _optional_ peer of `@poodle64/ui`, so pnpm resolves it into that package's private tree, where app code cannot import it: the scaffold shipped a `Toaster` that a stamped app could not raise a toast into, and every gate stayed green because nothing in the scaffold called `toast()` yet.
- The seven inherited master governance symlinks are wired in this repo. All were absent, so master rules, commands, agents and skills did not load here and the `.claude/hooks/master` hooks could not resolve.

## [2026.7.0] - 2026-07-05

### Added

- First tagged release of the canonical full-stack-app template as a standalone copier source, extracted from `poodle64/master-project` with history preserved so that copier has a tagged VCS source of its own.

[2026.8.0]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.5...v2026.8.0
[2026.7.5]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.4...v2026.7.5
[2026.7.4]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.3...v2026.7.4
[2026.7.3]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.2...v2026.7.3
[2026.7.2]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.1...v2026.7.2
[2026.7.1]: https://github.com/poodle64/full-stack-app-template/compare/v2026.7.0...v2026.7.1
[2026.7.0]: https://github.com/poodle64/full-stack-app-template/releases/tag/v2026.7.0

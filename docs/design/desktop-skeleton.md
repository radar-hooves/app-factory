# Desktop skeleton

Thoth and Bragi stamp from one source, `skeletons/desktop/`, and take their shared code as kits (app-factory#1, rulings 1 and 2; built on the operator's ruling of 01/10/2026). A change made once here reaches both on their next converge.

## Layout

```text
copier.yaml                 one config; `skeleton` picks the tree (default web)
template/                   the web skeleton, where master's parity, converge and fleet tools read it
skeletons/desktop/          the desktop skeleton; a symlink into template/ where web and desktop share a file
kits/rust/desktop-shell     traffic lights, the tray guard, owner-only secret files, the main and Settings windows, the menus and the Dock icon
kits/rust/tauri-plugin-mcp-server     the app's own tools as a local MCP server; opt-in, so not stamped
skeletons/desktop/scripts/webkit-layout   headless WebKit layout harness and per-app view sweep (desktop-pitfalls.md)
```

Copier reads a git source's config from its root alone, so both skeletons answer one `copier.yaml`, and `_subdirectory` is rendered from the `skeleton` answer. A web app's answers file predates the question, takes the default, and renders byte-identical to before (proven against casefile's answers: 212 files identical, the answers file gains `skeleton: web`). `template/` becomes `skeletons/web/` in one move once master's canonical-app-migration tools read the path from `_subdirectory` instead of hard-coding `template/`.

A symlink copier follows is how the two skeletons share a source: the drift and craft lints, the stylelint and TypeScript configs, the dark-first seed, the test harness. The design-craft lint is the one shared file that differs by skeleton: a desktop app has no phone width. `app.html` is the desktop's own: a webview has no tab icon or web manifest, and no backend serves `/elements/`.

## What lives where

| | Kit (versioned, pinned per app) | Skeleton-owned (stamped, converged) | App-owned (first stamp, then the app's) |
| --- | --- | --- | --- |
| Rust shell | `desktop-shell`: `traffic_lights::setup(window)`, `guard_tray`, `secrets`, `window`, `menus`, `settings`, `dock`; `telemetry` and `tauri-plugin-telemetry`; `tauri-plugin-mcp-server` where the app offers tools to an agent | `src-tauri/src/main.rs` | `lib.rs` and every module; `Cargo.toml`; `build.rs` |
| Tauri config | | `tauri.windows.conf.json` (Windows Cargo, NSIS and WebView2 defaults) | `tauri.conf.json` (windows, CSP, bundle, updater key), `capabilities/`, app icons |
| Frontend shell | `@poodle64/ui`, `@poodle64/design-tokens` | `vite.config.ts` (the SvelteKit options, port from answers), `vitest.config.ts`, `tsconfig.json`, `components.json`, `.npmrc`, `src/app.html`, `src/routes/+layout.ts`, `src/lib/utils.ts`, `src/test/setup.ts` | `package.json`, `src/app.css` (palette), routes and components |
| Settings pane | the telemetry section: next, into `@poodle64/ui` once `@poodle64/ui/settings` lands | | the pane's other sections |
| CI | | `.github/workflows/change.yaml`, master's one caller copied unchanged (no `ci.yaml`, no `security.yaml`: the weekly scan is master's) | `release.yaml`: stamped with its gate, a green `change` run on the tagged commit, then the signed build and publish jobs, the app's to extend; `.claude/CLAUDE.md` |
| macOS signing | | `scripts/cargo-codesign.sh`: build/sign/verify; read-only final bundle verification; explicit local ad-hoc mode; releases/configured signing fail closed; execute the signed dev binary | `tauri.conf.json`: runner and local `signingIdentity: "-"`; build host declares `APPLE_SIGNING_IDENTITY` for both signers; `flake.nix`: `jq` |
| Updater | `@poodle64/ui/updater`; `tauri-plugin-telemetry`'s `report_update_check` | `scripts/publish-release.sh`, `scripts/tauri-release.sh` | `tauri.conf.json` (`plugins.updater`), `lib.rs`, `capabilities/`, `+layout.svelte`: `desktop-updater.md` |
| Lints and formatters | | `stylelint.config.js`, the drift and craft lints, `.pre-commit-config.yaml` | the lints' baselines |
| Version | | `scripts/bump-version.sh` | `package.json`: the one source `flake.nix` reads |
| Nix hashes | | `scripts/update-pnpm-deps-hash.sh`, `scripts/update-kit-hash.sh` | `flake.nix`'s `kitHash` and `pnpmDeps` hash |
| Repo | | `.gitignore`, `.gitattributes`, `.envrc`, `renovate.json`, `.vscode/extensions.json` | `flake.nix`, `README.md`, `CHANGELOG.md`, `docs/`, `.claude/` |

The owned set is what the skeleton renders minus copier's `_skip_if_exists`. An app customises by mounting (calling a kit where its own setup wants it), configuring (its answers: `frontend_port`, `bundle_identifier`, `dark_first`) and adding (its own modules, routes, workflows, and a `.gitignore` inside any directory only it has).

Known traps and their fixes: `desktop-pitfalls.md`.

## Signing verification — 08/10/2026

The signing runner's 28 contract tests pass, including the single host-declared `APPLE_SIGNING_IDENTITY` fingerprint, certificate-free local builds, fail-closed release/custom profiles, both Mac target artefact paths, effective Tauri configuration, controlled parse errors and Linux's no-op bundle preflight. The public tree pins no certificate; Tauri CLI 2.11.4 reads the same environment declaration for final bundle signing. A real Tauri release-bundle invocation with effective ad-hoc identity failed in the preflight with the intended policy refusal, before signing. A native Cargo fixture confirmed that neither `CARGO_PROFILE=release` nor a `build` alias selects release; CLI profile flags do. The factory self-test's full Python kit suites, rendered backend and frontend gates passed with CI's installs. A committed skeleton compiled on huginn using Bragi's existing lockfile inputs; fresh input downloads were blocked by Nix cache transport failures.

Huginn's existing `poodle64` identity (`104B085265F9E2BBE7BBFA15C289B55363E529E0`) has a software private key in `~/Library/Keychains/login.keychain-db`, not a PIV/signet key. Native Security queries found that keychain locked in SSH's security session and unlocked in the GUI login session. A temporary GUI launchd proof signed the compiled skeleton without unlocking a keychain or changing credentials, ACLs or trust. `codesign --verify --strict --verbose=2` returned **valid on disk** and **satisfies its Designated Requirement**; the requirement binds `com.example.signingproof` to that certificate leaf. The proof job was removed.

Yggdrasil's declared runner now uses a GUI user agent and the real user HOME for identity discovery, with explicit isolated Cargo/XDG data homes. GUI context alone was insufficient: the first runner attempt found no identity under its private HOME. [The second real huginn runner attempt](https://github.com/radar-hooves/app-factory/actions/runs/37732878586/attempts/2) passed on 08/10/2026: two changed Rust binaries through the actual factory Cargo runner, two strict verifications returning **valid on disk** and **satisfies its Designated Requirement**, different binary hashes and identical certificate-leaf designated requirements. The factory self-test's opt-in `macos-signing-identity` dispatch input retains that proof. Desktop CI on main honours the declared Cargo home rather than overriding it. A full `.app` build also remains unproved: the scratch install resolved JavaScript Tauri API 2.12.1 against native Tauri 2.11.6, and the CLI rejected that mismatch before signing. Privacy-grant survival still needs the apps' signed in-place-update drive test.

App-owned Mac release jobs run `bash scripts/cargo-codesign.sh verify-bundles "$BUNDLE_DIRECTORY"` immediately after bundling, once per architecture. This read-only step strict-verifies every `.app` and nested Mach-O file and checks the designated certificate leaf against `APPLE_SIGNING_IDENTITY`; absent bundles or failed checks fail the job. Successful checks stay in the job log. The skeleton's release job runs this one shared step, not another publisher or signer. Final signed app-bundle proof remains with each app's release job.

The proposed shared desktop layer is `desktop-layer.md`; no app adoption is included here.

## macOS, Linux and Windows releases

The skeleton supplies one tag-triggered `release.yaml` matrix. Each app owns that workflow after stamping so its rows can express domain toolchains and features. The Windows row targets `x86_64-pc-windows-msvc` on a self-hosted runner with the `household`, `windows` and `x64` labels. It uses the standard frontend lockfile and `pnpm tauri`; the existing macOS and Linux rows use their Nix devShell and the same draft and publisher. The Windows platform config is stamped and shared. App-owned Windows assets belong in the app's icon and resource configuration. [Desktop self-update](../development/desktop-updater.md)

Pass app-only bundle resources via `--config <app-owned JSON file>` in the Windows row. Place Tauri flags and app config before any `--` that forwards the rest to Cargo. The shared action puts the updater artefact flag before the matrix arguments for this reason.

### Windows runner need

On 08/12/2026 both current-main apps built their frontend on atlas with frozen pnpm dependencies and the factory's Windows config and Rust kits. The Tauri NSIS cross-build then failed in cargo-xwin 0.22.0 MSVC CRT setup: `unable to find x86_64 headers for Win11SDK_10.0.26100`. Rust did not compile and no installer was produced.

| App | Time to failure | Shared host 1-minute load, start → end |
| --- | ---: | ---: |
| Bragi `bf19a697` | 92 s | 67.49 → 60.00 |
| Thoth `a1baf283`, Parakeet without default features | 63 s | 62.08 → 56.82 |

The load is host-wide across 20 logical CPUs. The app commands ran serially with three Cargo jobs and no signing key. These are failure timings, with no native build or power measurement yet. [Tauri's NSIS cross-build guide](https://v2.tauri.app/distribute/windows-installer/#build-nsis-installers-on-linux-and-macos)

Yggdrasil needs one household x64 Windows VM, running one ephemeral job at a time. Start it on demand for a queued Windows release job and power it off on exit, including failed builds. Start at **4 vCPU, 16 GiB RAM and a 128 GiB thin disk** for Windows, Visual Studio Build Tools and the app's native build and target directories. Supply the MSVC x64 toolchain and Windows SDK, Rust MSVC target, Git Bash, `jq`, Node and the project's pinned pnpm. The app rows declare domain dependencies such as CMake, LLVM or the Vulkan SDK. The VM has no build GPU requirement. When off it reserves disk only. Build duration, peak RAM, disk and incremental host power need a first native run before accepting this sizing.

## Not built, and why

- **The telemetry settings section.** Both apps render the plugin's `get`/`set`/`probe` in different components. It belongs beside the settings page `@poodle64/ui/settings` is becoming, which another lane is building now.
- **A Nix kit.** Both flakes share a shape (a rust-overlay toolchain, `buildRustPackage` over `src-tauri`, `fetchPnpmDeps`) but little text; Thoth's carries CUDA, Bragi's mpv. A first stamp gets a devShell, plus a `packages.default` that evaluates once the app commits `pnpm-lock.yaml` and `src-tauri/Cargo.lock` (`cargo-tauri.hook`, `fetchPnpmDeps`); CUDA, mpv and the like are the app's to add.

## Version and hashes

`package.json` holds the version. `scripts/bump-version.sh X.Y.Z` copies it to `src-tauri/Cargo.toml`, `Cargo.lock`'s entry for the app and `tauri.conf.json` (`release.yaml` compares the tag to that one); `--check` fails when a copy differs. `flake.nix` reads `package.json`, so it holds no fourth copy.

The kit crates (`desktop-shell`, `telemetry`, `tauri-plugin-telemetry`, `tauri-plugin-mcp-server`) are git dependencies of this one repository. `flake.nix` derives their `outputHashes` keys from `Cargo.lock` and gives every one `kitHash`; after a kit bump, `scripts/update-kit-hash.sh` sets it to the source tree of the revision `Cargo.lock` pins. `pnpmDeps`'s hash is `update-pnpm-deps-hash.sh`'s. The change pipeline runs each script's `--check` in a branch's legs when a file that decides its hash moves (the cargo leg for `kitHash`, the root pnpm leg for `pnpmDeps`), so a stale hash is red before it reaches main.

## Updating a stamped app

Bragi and Thoth have `.copier-answers.yml` and `.template-parity.json`. Run `copier update` against the factory release on a clean tree. For a desktop app without an answers file, start with `copier copy --data skeleton=desktop --vcs-ref=<factory tag> --overwrite gh:radar-hooves/app-factory .` and supply the app's existing identity and port.

Review the diff, apply required changes to app-owned files from the factory CHANGELOG, and refresh `Cargo.lock` and `kitHash` when upgrading the Rust kits. The update's own task records the new stamp in `.template-parity.json`. Record lasting sanctioned variants in `variants.yaml` and temporary tracked exceptions with an expiry in `.canonical-exceptions`. Run the app's own gates.

Thoth is public and cannot call master's private pipeline, so its parity gate runs from the committed manifest alone (radar-hooves/master-project#460).

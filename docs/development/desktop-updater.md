# Desktop self-update

A desktop app stamped from `skeletons/desktop/` installs new versions of itself from its own signed GitHub releases. The pieces, each in the factory and consumed through its own API:

| Piece | Where |
| --- | --- |
| Check, download, install, relaunch, six-hourly re-check, toasts | `@poodle64/ui/updater` (`startUpdateChecks`, `checkForUpdate`, `getUpdaterState`, `downloadAndInstall`) |
| Outcome of each check as telemetry | `tauri-plugin-telemetry`'s `report_update_check` (in `telemetry:default`; the webview supplies two booleans, no text) |
| Plugin registration, capabilities, endpoint | the skeleton's `lib.rs`, `capabilities/default.json`, `tauri.conf.json` |
| Signed build, `latest.json`, draft | the skeleton's `release.yaml` (`tauri-action`) |
| Publish: `latest.json` carries every signed artifact of the tag with its signature, notes from `CHANGELOG.md`, `latest` unless an older tag | `scripts/publish-release.sh` (stamped) |

The skeleton's layout starts the checks. An app shows the check in its own Settings pane from `getUpdaterState()` and a button calling `checkForUpdate()`. Every window shares that state, so a Settings window shows what the main window found; its capability needs `core:default`, `telemetry:default`, `updater:default` and `process:allow-restart`.

## Each app mints its own keypair

The updater verifies a download against the public key in `tauri.conf.json`; a leaked private key signs updates for that app alone.

1. Mint it on a trusted machine, never in a session: `pnpm tauri signer generate -w <a file outside the repo>`. It asks for a password. Never print, commit or paste the private key.
2. Put the private key's contents and the password in the repository's secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, then delete the key file.
3. Put the `.pub` file's contents in `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`.

The release's first step refuses a build with the key empty or either secret missing. A lost private key strands every installed copy: they can never be updated to a build signed by another key, so keep the key where the operator keeps backups.

## Cutting a release

`latest.json` carries the version in `src-tauri/tauri.conf.json`, never the tag's, so an app whose config says `0.1.0` publishes a release every installed copy calls up to date. The release's build job fails when the pushed tag (`v2026.11.1`) is not `v` plus that version. Before tagging, set the version with `scripts/bump-version.sh`, give `CHANGELOG.md` a `## [<version>]` section (the release's notes; publishing refuses a tag without one), and merge it. The signed macOS bundles are verified by `scripts/tauri-release.sh` before `tauri-action` uploads anything.

## What an existing app changes

Every file below is app-owned (`_skip_if_exists`), so `copier update` does not touch it. Copy the skeleton's lines.

- `package.json`: `@poodle64/ui` `^2026.11.12`, `@tauri-apps/plugin-process`, `@tauri-apps/plugin-updater`; refresh the lockfile.
- `src-tauri/Cargo.toml`: `tauri-plugin-updater = "2.14"` and `tauri-plugin-process = "2"` under the non-mobile target table, and move `tauri-plugin-telemetry` to this release (version 0.2.0). A Nix-built app refreshes its `outputHashes` (`kits/rust/README.md`).
- `src-tauri/src/lib.rs`: register both plugins under `#[cfg(desktop)]`. Delete any `report_update_check` command of its own, and any updater store or telemetry call the app had.
- `src-tauri/capabilities/default.json`: `updater:default`, `process:allow-restart`.
- `src-tauri/tauri.conf.json`: `plugins.updater` with the app's pubkey and endpoint `https://github.com/<owner>/<repo>/releases/latest/download/latest.json`. Do not set `bundle.createUpdaterArtifacts`: the release passes it, so a local build needs no private key.
- `src/routes/+layout.svelte`: `onMount(startUpdateChecks)` from `@poodle64/ui/updater`. Import the store's functions from there in the Settings pane; delete the app's own `updater` store.
- `.github/workflows/release.yaml`: copy the skeleton's Windows row and OS-specific frontend install and action runner into the existing release matrix. Keep the app's platform features and publish job. `copier update` brings `tauri.windows.conf.json`, `scripts/tauri-release.sh` and `scripts/publish-release.sh`. Keep `tauri-action`, the two existing secrets, `updaterJsonPreferNsis: true`, and `--config '{"bundle":{"createUpdaterArtifacts":true}}'`. `scripts/publish-release.sh "$GITHUB_REF_NAME" [notes footer]` publishes the draft with all installer signatures in `latest.json`.

An app already shipping an updater (Thoth) keeps its public key and secrets, so installed copies keep updating; it changes only to the kit calls above.

## macOS, Linux and Windows

- **macOS**: the updater replaces the `.app` with the release's `.app.tar.gz`. Before upload, the signing runner verifies the bundle against `APPLE_SIGNING_IDENTITY`. Confirm Microphone and Accessibility grants with a signed in-place update.
- **Linux**: the updater installs whichever bundle the app was installed from: an AppImage in place, a `.deb` with `dpkg -i` and an `.rpm` with `rpm -U`, both through pkexec, which asks for the user's password (tauri-plugin-updater 2.14's `install_deb`, `install_rpm`). The skeleton builds `.deb` and `.rpm` on the NixOS runner, where linuxdeploy cannot make an AppImage; `latest.json` carries `linux-x86_64-deb` and `linux-x86_64-rpm` (Bragi 2026.11.1's does). A Nix-store install is read-only and never self-updates.
- **Windows**: use the x64 NSIS `*-setup.exe`. `tauri.windows.conf.json` selects the current user and downloads the WebView2 bootstrapper when needed. The passively run updater installs the same per-user package from `windows-x86_64` in `latest.json` and hands off restart to NSIS. This uses the existing app updater key. The first installers ship without Authenticode, so a user may see SmartScreen and need to select **More info**, then **Run anyway**.

### Authenticode options

- Microsoft Artifact Signing Basic costs **US$119.88 for 12 months** at US$9.99/month before overage and tax. Public Trust requires Microsoft's identity validation and regional eligibility. [Azure retail prices](https://prices.azure.com/api/retail/prices?%24filter=serviceName%20eq%20%27Trusted%20Signing%27)
- Sectigo advertises a code-signing certificate from **US$536.25/year on a five-year plan**, with a FIPS-compliant token and identity validation. [Sectigo pricing](https://sectigo.com/ssl-certificates-tls/code-signing)

## Verified, and not

Verified here: the kit's tests, a fresh stamp's frontend `check` and `build`, and its Rust `cargo check`. Not verifiable without the app's secrets and a published release: a signed build, `latest.json`, and an installed copy updating itself. The first release of an adopting app is that drive: install the previous build, publish the next, check from the Settings pane.

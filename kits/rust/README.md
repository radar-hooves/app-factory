# kits/rust

Shared Rust app code, versioned and consumed as a Cargo git dependency — never copied into an app. The skeleton this repo's `template/` stamps stays thin; a kit is born when a second app in a language needs the same code.

## Crates

- [`telemetry`](telemetry) — the household's one Rust telemetry call (moved here from the standalone `telemetry-rs` repo, with its history).
- [`tauri-plugin-telemetry`](tauri-plugin-telemetry) — the Tauri 2 plugin wiring it in with one `.plugin(...)` call.
- [`tauri-plugin-mcp-server`](tauri-plugin-mcp-server): a Tauri 2 app offers its own functions to an agent as a local MCP server by declaring tools.
- [`desktop-shell`](desktop-shell): the shell around a desktop app's own code: `traffic_lights::setup` gives the window an empty unified toolbar so AppKit centres the macOS window buttons in a 52-point header, `menus::bar` and `menus::tray` build the Mac menu bar and the tray menu around the app's own items, `settings::open` shows the one settings window (the front end's `/settings`), `dock::show` drops the Dock icon while no window is open if the app asks, `window` manages the main window, and `guard_tray` keeps a failed or panicking tray from taking the app down. Each app calls them from its own setup; the desktop skeleton (`skeletons/desktop/`) stamps the dependency.
- [`mac-example`](mac-example): a small Mac app consuming `desktop-shell`. With the `kits/typescript/packages/ui` harness served on port 4180, `cargo run -p mac-example` here (`MAC_EXAMPLE_DOCK=0` starts it out of the Dock). `drive.swift` checks its bundle through the accessibility API; usage is in its header, and CI runs it on macOS.

## Depending on a kit

```toml
[dependencies]
telemetry = { git = "https://github.com/radar-hooves/app-factory", tag = "v2026.10.37" }
tauri-plugin-telemetry = { git = "https://github.com/radar-hooves/app-factory", tag = "v2026.10.37" }
tauri-plugin-mcp-server = { git = "https://github.com/radar-hooves/app-factory", tag = "<factory release>" }
```

No `path` key: Cargo traverses a git repository's whole file tree looking for the named crate's `Cargo.toml`, so a uniquely-named crate resolves regardless of where in the tree it lives. Pin `tag` to whatever release tag the change you need landed in — this repo's own calendar tags (`vYYYY.M.x`), never a crate-internal version.

**A Nix-built app refreshes `kitHash` after a kit bump.** The stamped `flake.nix` derives each kit crate's `outputHashes` key (`"<crate>-<version>"`) from `Cargo.lock` and gives every one `kitHash`; after `cargo update -p <crate>`, `scripts/update-kit-hash.sh` sets it (`--check` for CI).

## Building this workspace

`cargo fmt`/`clippy`/`test` need a Rust toolchain, and on Linux, GTK3 + WebKitGTK development headers — `tauri`'s own Cargo.toml makes `gtk` an unconditional Linux dependency, not something `tauri-plugin-telemetry`'s `default-features = false` can turn off. `flake.nix` carries both:

```console
$ nix develop
$ cargo test
```

CI's Linux job (`.github/workflows/kit-rust.yaml`) and `.github/workflows/security.yaml` enter the same devShell; the macOS job uses the runner's rustup.

## What `copier copy` never touches

`kit/` is not part of `template/`. A `copier copy` of this repo stamps only the skeleton; nothing here reaches a scaffolded app except through the dependency line above.

# An outside collaborator on a stamped app: bragi, walked 07/12/2026

The need (master, for nephalemsec, the operator's word of 07/12/2026): on any stamped app, a collaborator without a household machine clones, builds, commits through the hooks, opens a pull request that CI checks, and the next dependency bump breaks none of it.

## Answer

| # | Step | Wall | Owner | Now |
| --- | --- | --- | --- | --- |
| 1 | `nix build` | ``hash mismatch in fixed-output derivation bragi-pnpm-deps.drv: specified sha256-XIpWNx… got sha256-I5vdw9…`` | factory (no check), master (Renovate), bragi (the hash) | the pipeline checks both flake hashes on a branch; a Renovate branch refreshes the pnpm hash once master takes the change below; bragi main's hash was fixed by another lane today |
| 2 | `git commit` | ``Executable `household-precommit-pii` not found`` (also `-history`, `-rules-fence`) | factory | each says it did not run, and passes |
| 3 | open a pull request | his fork's pull request planned nothing and `change` read green | factory | the plan fails a fork's pull request and says to push the branch; he has write on bragi since 15:55 |
| 4 | CI on any pull request | no CI runs the household gates: `precommit` runs only where `CHANGE_PRECOMMIT=true`, and no runner carries the commands | master and yggdrasil (master-project#516) | unchanged; the gates bind only on a household machine |
| 5 | a web app's `uv sync` | `401` from the household index for `api-common`, `redactyl-core` | yggdrasil | open |

The dev loop itself works for him: `nix develop`, `pnpm install` (the `@poodle64/*` packages are public on npmjs), `pnpm check` 0 errors, 497 JS and 403 Rust tests pass.

## How it was walked

A clean environment on atlas: `env -i` with `HOME` a fresh directory, `PATH` a directory of 46 links to git, nix, bash and coreutils from the system profile, nothing else. No `household-*` command, no `~/.netrc`, no broker identity; the Nix daemon's own config names only `cache.nixos.org` and no netrc. bragi is public, so the clone needed no credential.

| Step | Result |
| --- | --- |
| `git clone https://github.com/radar-hooves/bragi` (main `4ef141d`, factory v2026.12.12) | works |
| `nix build .#packages.x86_64-linux.default` | wall 1, after 54 s |
| `scripts/update-pnpm-deps-hash.sh` | sets `sha256-I5vdw9SiOZIik8iFFDzfHVy8RghDlFBEUw59hF1SOCU=`; the script is in bragi, nothing ran it |
| `nix build` again | passes |
| `nix develop -c pnpm install --frozen-lockfile` | works, 5.7 s |
| `pnpm check` | 0 errors, 6 warnings |
| `pnpm test:run` | 53 files, 497 tests pass |
| `cargo test --locked` in `src-tauri` | 403 pass |
| `nix run nixpkgs#pre-commit -- install`, commit the hash | wall 2 |
| same commit, the factory's new `.pre-commit-config.yaml` copied in | passes; the household hooks pass without running |
| `pnpm tauri dev` | not run: a headless box has no display |

The `specified` hash is the one the 24/11 walk (master's collaborator-first-hour research record of 23/11/2026) found stale, so bragi's `nix build` was broken for two weeks before Renovate's weekly major upgrade (`7e9a2cd`) moved the lock again.

## What CI did with his pull requests

- **bragi#13** came from his fork (`nephalemsec/bragi`): he has `read` on bragi, so he cannot push a branch there. The plan never checks out a fork's code on a household runner, planned nothing, and every leg skipped; `change` read green. The plan now fails with: "pull request from the fork nephalemsec/bragi: a fork's code never runs on a household runner, so nothing checked it. Push the branch to radar-hooves/bragi and open the pull request from there (a collaborator without write access asks for it)." Master gave him write on bragi at 15:55; he already had it on thoth and claudette.
- **bragi#16** (a Rust change, an in-repo branch) was checked. Run 47750004235 ran `check src-tauri` on atlas-test-4, `cargo check --locked --all-targets`, green. The rows reading `SKIPPED` in the pull request's checks are the matrix jobs' unexpanded placeholders; a branch run checks and main's run tests (the 04/12 change pipeline). Its `precommit` was skipped because bragi does not set `CHANGE_PRECOMMIT`.
- **Replayed plan** on #16's commits with this branch's `plan.sh`: one leg, `src-tauri`, as the real run.

## What the factory changed

1. **Household hooks** (template and desktop skeleton): each entry is

   ```sh
   bash -c 'command -v "$0" >/dev/null || { echo "$0 is not on this machine, so this gate did not run"; exit 0; }; exec "$0" "$@"' household-precommit-pii
   ```

   On a household machine nothing changes: with the commands on PATH, check-pii still refused a staged mobile number. pre-commit prints a passing hook's output only with `-v`, so on his machine the five read `Passed`. No CI runs them for him: the `precommit` job runs only where `CHANGE_PRECOMMIT=true`, and no runner carries the commands. A default job that ran only these gates was tried and withdrawn, as on every runner it skipped all five and read green.
2. **A fork's pull request fails the plan** (above).
3. **Both flake hashes are checked on a branch.** The root pnpm leg runs `update-pnpm-deps-hash.sh --check` when `flake.nix`, `flake.lock`, `package.json` or `pnpm-lock.yaml` moved since the plan's base (about 71 s, a forced fetch); the cargo leg runs `update-kit-hash.sh --check` when `flake.nix`, `flake.lock` or `src-tauri/Cargo.lock` moved. Both fetch the base when the shallow leg lacks it. This is what `desktop-ci.yaml`'s `pnpm-deps-hash` job did until `f16469b5` deleted the workflow as uncalled; the job was lost with it. It no longer pushes a correction: the caller grants `contents: read`, and a push from the workflow token starts no run, which would leave the corrected head unchecked.

Proof, on bragi branches whose caller named a factory proof branch carrying this code (both deleted after):

| Run | Commit | Result |
| --- | --- | --- |
| 47753661246 | correct hash, a `flake.nix` comment | green: `check bragi` read "The hash is correct." |
| 47754304544 | the stale hash put back | red: `check bragi` "The hash is stale: recorded sha256-XIpWNx…, actual sha256-I5vdw9…", `change` red |
| 47766125529 | at `@main`: the lock moved (`prettier` 3.8.0), the hash refreshed in Renovate's image | green: `check bragi` read "The hash is correct." for `sha256-YlgGXM…` |

The `kitHash` check was proved by hand on a bragi copy: correct, then stale after a wrong value, then skipped with nothing moved.

## Keeping the pnpm hash current with nobody

**Eliminating it.** nixpkgs has no pnpm fetcher without a fixed-output hash: `fetchPnpmDeps` always takes one (`pkgs/build-support/node/fetch-pnpm-deps/default.nix`), the manual says so, and its one open successor, `fetchPnpmCache` (NixOS/nixpkgs#531657, updated 06/12/2026), keeps a hash to avoid import-from-derivation. The lockfile is YAML, which Nix cannot parse without IFD. The one maintained lockfile-derived fetcher found, Scrumplex's `importPnpmLock.nix` (lockfile v9 only, last commit 22/09/2026, two stars on its GitHub mirror), fetches each tarball by the integrity the lock records and built bragi whole in 11 minutes with no hash. It costs a single-maintainer flake input in every desktop app's build, IFD at every evaluation, and a hand hash for any git or tarball dependency; `nzbr/pnpm2nix-nzbr` predates lockfile v9 and dream2nix has no pnpm module. Not taken: nobody else in the field builds on it, and nixpkgs is moving the other way.

**Renovate refreshes it.** A Renovate branch that moves `pnpm-lock.yaml` runs the app's own `scripts/update-pnpm-deps-hash.sh` as a post-upgrade task. Measured in Renovate's own image (`ghcr.io/renovatebot/renovate:44`, which `renovatebot/github-action` v46.3.14 runs), as its user 12021, on a bragi clone whose lock moved:

| Nix in the container | Result |
| --- | --- |
| containerbase's (`installTools: { nix }`) | not viable: its store is relocated off `/nix/store`, so no binary cache answers and the script's build wants 596 derivations from source; killed at 25 min |
| the host's daemon: `/nix/store` read-only, the daemon socket, the host's `nix` at `/home/ubuntu/bin/nix`, the host's `nix.conf` | the hash refreshed in 52 s, one line of `flake.nix`; `nix build .#default.pnpmDeps` passes on it |

Renovate runs `postUpgradeTasks` on every branch whose files changed, lock file maintenance and groups included (`execute-post-upgrade-commands.ts`; `matchFileNames` reads a package file's lock files, so `pnpm-lock.yaml` matches both). thoth's own `.github/workflows/nix-check.yaml`, which pushes a corrected hash with the workflow token, goes at its copier update: a push from that token starts no run, so the head it makes is never checked, and the pipeline's check and Renovate's refresh do its job.

## Needs for other owners

- **master and yggdrasil: the household gates on a runner** (master-project#516). Every runner lacks `household-precommit-*` (mcp-servers' and api-clients' runs today name all five skipped), and atlas's wrappers exec a script under the operator's home checkout, which a runner user cannot read. Until a runner carries them, no CI enforces PII, history, rules-fence or handoff-tracking for anyone, him included.
- **master: `rules-library/core/pre-commit-config.md`** says check-pii is "never skipped". On a machine without the command it now passes, saying it did not run; the rule should say where it runs.
- **master: Renovate refreshes the hash.** Until this lands, a Renovate branch moving a desktop app's lock arrives red at `check <app>` and waits. Three changes:
  - `default.json`, a packageRule after the weekly rules (`postUpgradeTasks` does not merge, so a later rule's block replaces an earlier one's):

    ```json
    {
      "description": "A desktop app's pnpmDeps hash in flake.nix is a fixed-output hash of pnpm-lock.yaml: a branch that moves the lock refreshes it with the app's own script, against the host's Nix daemon.",
      "matchRepositories": ["radar-hooves/bragi", "radar-hooves/thoth"],
      "matchFileNames": ["pnpm-lock.yaml"],
      "postUpgradeTasks": {
        "commands": ["bash scripts/update-pnpm-deps-hash.sh"],
        "fileFilters": ["flake.nix"],
        "executionMode": "branch"
      }
    }
    ```

    A repository list, as the factory-update rule keeps one: a command that tolerated a missing script would need Renovate's shell executor.
  - `renovate.yaml`, `RENOVATE_ALLOWED_COMMANDS` gains `"^bash scripts/update-pnpm-deps-hash\\.sh$"`.
  - `renovate.yaml`, a step before Renovate writes `NIX_BIN=$(readlink -f /run/current-system/sw/bin/nix)` and `NIX_CONF=$(readlink -f /etc/nix/nix.conf)` to `$GITHUB_ENV`, and `docker-volumes` gains `/nix/store:/nix/store:ro; /nix/var/nix/daemon-socket:/nix/var/nix/daemon-socket; ${{ env.NIX_BIN }}:/home/ubuntu/bin/nix:ro; ${{ env.NIX_CONF }}:/etc/nix/nix.conf:ro`. It needs a Nix daemon on every runner the job's `[self-hosted, household, linux]` reaches, which was not checked runner by runner.

  Proved in the container, not yet on a Renovate run; the first lock file maintenance after it lands is the test.
- **yggdrasil: the private index for a web app.** A web stamp pins `api-common` and `redactyl-core` to the household index, which answers him `401` (probed today, no credential). bragi and thoth do not touch it.
- **bragi (its own README):** "Checks before a pull request" names neither `pre-commit install` (he needs `nix run nixpkgs#pre-commit -- install`) nor pushing a branch.

## Estate wiring he meets

What works only on a household machine, in bragi's public tree; master's umbrella machinery, left in place.

| Thing | What it is | Cost to him |
| --- | --- | --- |
| `.claude/commands/master` → `../../../../.claude/commands/master` | master's command set | dangles: no `/master:*` commands |
| `docs/master` → `../../../docs/master` | the governance tree | dangles: any doc link into `docs/master/` is dead |
| 16 under `.claude/skills/` → `../../../../skills-library/<name>`: allocate-port, clean-cruft, code-audit, design-core, design-frontend, git-issue, handoff, mcp-feedback, observability, product-definition, rate-limit-pause, reference-material, second-read, security-assess, video-digest, work-package | shared skills | all dangle: a Claude Code session there has none of them; a reader sees 16 broken links |
| `.claude/settings.json` `allowedMcpServers`: core-memory-agent, earworm, foreman, github, jellyfin, loki, tempo | the estate's MCP fleet | none reachable without the master `.mcp.json` and the gateway; harmless |
| the five household hooks | PII, history, rules-fence, handoff | before: block every commit. Now: pass with a line |
| `.canonical-exceptions`, `.template-parity.json` | the parity gate's records | inert for him: the gate is a household command no hook of bragi's calls |
| `.github/workflows/change.yaml` | the change pipeline, on household runners | works for a branch in the repo; a fork now reads red |

`.claude/CLAUDE.md` assumes no estate host; its one estate fact (the `@poodle64/*` packages are public) holds.

# An outside collaborator on a stamped app: bragi, walked 07/12/2026

The need (master, for nephalemsec, the operator's word of 07/12/2026): on any stamped app, a collaborator without a household machine clones, builds, commits through the hooks, opens a pull request that CI checks, and the next dependency bump breaks none of it.

## Answer

| # | Step | Wall | Owner | Now |
| --- | --- | --- | --- | --- |
| 1 | `nix build` | ``hash mismatch in fixed-output derivation bragi-pnpm-deps.drv: specified sha256-XIpWNx… got sha256-I5vdw9…`` | factory (no check), bragi (the hash) | the pipeline checks both flake hashes on a branch; bragi main's hash was fixed by another lane today |
| 2 | `git commit` | ``Executable `household-precommit-pii` not found`` (also `-history`, `-rules-fence`) | factory | the hooks pass with a line where the command is absent |
| 3 | open a pull request | his fork's pull request planned nothing and `change` read green | factory | the plan fails a fork's pull request and says to push the branch |
| 4 | CI on any pull request | `precommit` ran only where `CHANGE_PRECOMMIT=true`; nowhere does a runner carry the household commands | factory (job), master and yggdrasil (commands on runners) | the job runs on every run; it enforces once runners carry the commands |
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
| same commit, the factory's new `.pre-commit-config.yaml` copied in | passes; the household hooks print their line and pass |
| `pnpm tauri dev` | not run: a headless box has no display |

The `specified` hash is the one the 24/11 walk (master `docs/research/2026-11-23-collaborator-first-hour.md`) found stale, so bragi's `nix build` was broken for two weeks before Renovate's weekly major upgrade (`7e9a2cd`) moved the lock again.

## What CI did with his pull requests

- **bragi#13** came from his fork (`nephalemsec/bragi`): he has `read` on bragi, so he cannot push a branch there. The plan never checks out a fork's code on a household runner, planned nothing, and every leg skipped; `change` read green. The plan now fails with: "pull request from the fork nephalemsec/bragi: a fork's code never runs on a household runner, so nothing checked it. Push the branch to radar-hooves/bragi and open the pull request from there (a collaborator without write access asks for it)." He has `write` on thoth and claudette; claudette#57 is still a fork pull request.
- **bragi#16** (a Rust change, an in-repo branch) was checked. Run 47750004235 ran `check src-tauri` on atlas-test-4, `cargo check --locked --all-targets`, green. The rows reading `SKIPPED` in the pull request's checks are the matrix jobs' unexpanded placeholders; a branch run checks and main's run tests (the 04/12 change pipeline). Its `precommit` was skipped because bragi does not set `CHANGE_PRECOMMIT`.
- **Replayed plan** on #16's commits with this branch's `plan.sh`: one leg, `src-tauri`, as the real run.

## What the factory changed

1. **Household hooks** (template and desktop skeleton): each entry is

   ```sh
   bash -c 'command -v "$0" >/dev/null || { echo "$0: not on this machine; a household machine or CI runs it"; exit 0; }; exec "$0" "$@"' household-precommit-pii
   ```

   On a household machine nothing changes: with the commands on PATH, check-pii still refused a staged mobile number. pre-commit prints a passing hook's output only with `-v`, so on his machine the five read `Passed`.
2. **CI runs the household gates on every run.** The `precommit` job no longer waits for `CHANGE_PRECOMMIT`: by default it runs only the household hooks, on the light pool (28 s on bragi); with the variable `true` it runs every hook, as before. A repo with no config passes with a note.
3. **A fork's pull request fails the plan** (above).
4. **Both flake hashes are checked on a branch.** The root pnpm leg runs `update-pnpm-deps-hash.sh --check` when `flake.nix`, `flake.lock`, `package.json` or `pnpm-lock.yaml` moved since the plan's base (about 71 s, a forced fetch); the cargo leg runs `update-kit-hash.sh --check` when `flake.nix`, `flake.lock` or `src-tauri/Cargo.lock` moved. Both fetch the base when the shallow leg lacks it. This is what `desktop-ci.yaml`'s `pnpm-deps-hash` job did until `f16469b5` deleted the workflow as uncalled; the job was lost with it. It no longer pushes a correction: the caller grants `contents: read`, and a push from the workflow token starts no run, which would leave the corrected head unchecked.

Proof, on bragi branches whose caller named a factory proof branch carrying this code (both deleted after):

| Run | Commit | Result |
| --- | --- | --- |
| 47753661246 | correct hash, a `flake.nix` comment | green: `check bragi` read "The hash is correct.", `precommit` named the five household gates skipped |
| 47754304544 | the stale hash put back | red: `check bragi` "The hash is stale: recorded sha256-XIpWNx…, actual sha256-I5vdw9…", `change` red |

The `kitHash` check was proved by hand on a bragi copy: correct, then stale after a wrong value, then skipped with nothing moved.

## Needs for other owners

- **master and yggdrasil: the household gates on a runner.** Every runner lacks `household-precommit-*` (mcp-servers' and api-clients' runs today name all five skipped), and atlas's wrappers exec a script under the operator's home checkout, which a runner user cannot read. Until a runner carries them, no CI enforces PII, history, rules-fence or handoff-tracking for anyone, him included. `check-handoff-closed-trailer` is a commit-msg hook, which CI never runs; whether it needs a CI form is master's.
- **master: `rules-library/core/pre-commit-config.md`** says check-pii is "never skipped". On a machine without the command it now passes with a line; the rule should say where it runs.
- **master (org access): write on bragi for nephalemsec**, and that he pushes branches rather than forks; a fork's pull request now reads red everywhere.
- **master: a Renovate bump carries the new hash.** Renovate runs in a Docker image with no Nix (`.github/workflows/renovate.yaml`), so a lockfile bump in bragi or thoth now arrives red and waits. Either Renovate's post-upgrade task runs `scripts/update-pnpm-deps-hash.sh` (Nix in its container, and the command in `RENOVATE_ALLOWED_COMMANDS`), or someone runs the script on the red branch.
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

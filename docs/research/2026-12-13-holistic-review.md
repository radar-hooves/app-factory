# Holistic review: app-factory, 13/12/2026

| | |
| --- | --- |
| Repo | app-factory |
| Date | 13/12/2026 |
| Commit reviewed | 0868953d5db2c684f4899f4beaba9c3d1733435c |
| Issue | radar-hooves/app-factory#248 (and #57's four questions) |
| Read by | purpose: Fable, Gemini; elegance: Fable, Gemini; census, dependencies, fleet: Sonnet; checked by the orchestrating lane |
| Previous review | docs/research/2026-11-04-holistic-review.md |

This repo is public, so this file carries the verdict, the answers and the decisions. Every figure's command and the checked findings (F1 to F22) are in [the evidence comment on #248](https://github.com/radar-hooves/app-factory/issues/248#issuecomment-7670551583).

## Verdict: Refactor (thin in place), proposed

**Is the factory still vanilla?** The apps are close to one shape. The factory around them is not.

- **The apps.** Of the 10 web apps, 6 take the full render, 3 drop only the agent slice, and portcullis is the outlier. Every app is 1 to 13 tags behind; 9 of the 12 are 4 behind (F1).
- **The repo.** Its choices have grown since 04/11:
  - copier questions rose from 25 to 30;
  - `{% if %}` blocks in `template/` rose from 10 to 105. 101 of the 105 test `headless` or `omitted_slices`, both added after 04/11 (F5);
  - two answers have no user at all, `headless` and `healthcheck_path` (F2);
  - 27 variants stand against your 06/11 no-variants ruling (F3);
  - two apps have not fallen in line: pebblestone (109 exception lines) and thoth (34 undated ones) (F6).
- **Where the faults are.** Three mechanisms the PRD never names carry 62 of the month's 148 fixes: the layout gate 26, the estate's change pipeline 22, the desktop skeleton 14 (F10).

Is the growth bolt-ons from the apps? By commit, gross:

- 20 commits (+550 −121) render for just one or two apps;
- 103 commits (+5,523 −1,633, about half of `template/`'s gross growth) were asked for by one or two named apps but render for every app;
- 85 commits (+5,343 −1,602) name no app.

Whether other apps use what those 103 commits added is unchecked, and so is the split itself (F13).

**What it costs.**
- Proposal P1: one factory release removes about 207 lines, and no app has to change.
- Proposal P2: one lane on the layout gate, then one fleet-wide re-judge.
- Proposal P3: a PRD edit, on your word.
- Decisions D3 and D4 are work in portcullis and pebblestone, which their own repos would size.

Not retire: keeping the factory costs about 123 adoption merges a month. Retiring it hands 263,137 lines to the apps, plus up to 996 hand ports a month. Not rebuild: the stamp works, and the gate catches edits to owed files. The exceptions are pebblestone's 109 excepted lines and thoth, which no gate measures (F9).

## Decisions that are his

| Id | Decision | Choices and cost | State |
| --- | --- | --- | --- |
| D1 | The verdict | Refactor (thin in place) as above, or carry on. Carry on leaves the choice count where it is. | Open |
| D2 | The rule for when a difference earns a copier answer | Today `P01:24` turns any app's right difference into an answer or a slice. That is how 0- and 1-app answers got in. **Recommended:** an answer only when a second app needs it or you rule it; otherwise the app falls in line, or raises it as it does today. Costs a PRD edit. | Open |
| D3 | portcullis, which omits 9 slices and holds 20 variants (13 "ratified by master … for veto at the next sitting") | **Recommended:** govern it on its console only, as `canonical-app-shape.md` §Applicability already allows for "a repo whose product is something else". Its variants and the five declaration-only slice choices then go. The alternatives are ratifying the 20, or making it take slices a one-operator broker has no use for. | Open |
| D4 | pebblestone (diegoseagull's), which holds 109 exception lines; 99 cite pebblestone#784 and roll every 30 days | **Recommended:** converge by a date set on #784, or stop claiming the stamp. Rolling re-dates are a fork with paperwork. | Open |
| D5 | `headless`, your ask of 06/11 (#101), with no user among 12 apps | It costs 24 conditional blocks, two self-test renders and a latent update fault (F16), and #134 asks to add a no-database mode on top of it. **Recommended:** cut it, unless you name a service that needs it. A stateless proxy uses the shared libraries directly, not the stamp. | Open |

## Answers to #248

1. **The vision.**
   - **P01 still states your purpose:** one source, a fix lands once, a gate fails an edit, no per-app variants.
   - **Its principle 2 (`P01:24`) worked against it.** After your 06/11 ruling, every app difference became a factory answer instead of the app falling in line (D2).
   - **P09 holds that ruling on paper, but not in practice:**
     - `variants.yaml` keeps 27 entries (F3);
     - P01, P08 and P09 omit the android skeleton, the layout gate, the change pipeline, and five slice choices (F10);
     - `P01:33` contradicts `release.yaml` (F15).
2. **The census.** Each place an app may differ: who asked, how many of the 12 apps use it, and what it costs.

   | Choice | Asker (commit) | Date | Apps using (of 12) | Lines it costs |
   | --- | --- | --- | --- | --- |
   | `omitted_slices`, 12 choices | library, portcullis, #80, master-project#445 (b8d01c90) | 04/11/2026 | 4: casefile, library, core-memory, portcullis | 77 blocks (598 lines), 29 `_exclude`, `slices.yaml` 110, copier 23 |
   | `headless` | the operator, #101 (6cd04339) | 06/11/2026 | 0 | 24 blocks (663 lines, mostly kept as the one shape), copier 11, test 39 |
   | `healthcheck_path` | portcullis, #148 (03d027b0) | 18/11/2026 | 0 | 38 |
   | `run_mode` | master-project#445 (5cf599ef) | 04/11/2026 | 2: caspo, godswood | copier 10, test 23; nothing in `template/` reads it |
   | `github_repo` | master-orchestrator, master-project#335 (5af3e7db) | 14/11/2026 | 2: caspo, pebblestone | copier 6, 1 block, test 16 |
   | `layout_gate_viewports` | master-project, for eight (c22f8c91) | 21/11/2026 | 0 differ from the default | copier 6 |
   | `team_name` | caspo, master-project#380 (afef2d7d) | 18/10/2026 | 0 differ from `project_title` | copier 15 |
   | `model_module` | eight, library, pebblestone, master-project#368 (9eb993d7) | 03/10/2026 | 2: eight, godswood | copier 6 |
   | `dark_first`, `density` | an app's hand edit of `app.html` (986a7cd9) | 07/09/2026 | 5 dark-first; 1 compact (pebblestone) | about 40 together |
   | `runner_labels` | pebblestone (e96c8a05) | 29/09/2026 | all 10 web apps answer the same non-default value | copier 6 |
   | `skeleton` desktop, android | Thoth and Bragi (4726825d); rootstock (d0e86c6c) | 01/10, 14/11/2026 | 2 desktop; rootstock's android modules | `skeletons/` 3,387 |
   | Kits | — | — | 9 kits | — |
   | Variants | — | — | 27, 20 of them portcullis's | — |
   | Exception lines | — | — | 160, of which pebblestone 109 and thoth 34 | — |

   Each asker's sha was checked with `git show -s` and `git log -G'^<answer>:' -- copier.yaml`. Line costs are the census lane's, except `healthcheck_path`, `team_name` and `layout_gate_viewports`, which I measured. Per-app rows are on #248.
3. **The growth since 04/11.**
   - **Totals:** 442 commits; `template/` 207 files, +10,138 −2,078 (F12).
   - **Common shape** (rendered for every app, net by file): +5,513.
   - **Factory-only tests:** +2,716.
   - **Slice-owned:** +1,909.
   - **Accommodation** (renders for one or two apps): 20 commits, +550 −121 gross.
   - **Named one app as asker but render for all:** 103 commits, +5,523 −1,633 gross (F13).
   - **Choice machinery** (the conditional blocks themselves): about 1,250 lines new since 04/11.
4. **The subtraction.**
   - **Cut:** the obsolete `_migrations`, `team_name`, `layout_gate_viewports`, and the `elements` and `system` slice choices (P1).
   - **Fold:** `healthcheck_path`, so every app probes its real health route (P1).
   - **His call:** `headless` (D5), portcullis's five declaration-only slice choices and 20 variants (D3), pebblestone's exceptions (D4).
   - **Keep:**
     - `omitted_slices` for agent, feedback, alerts, files and chores: they really leave the render and four apps use them;
     - `dark_first` (5 apps);
     - `density`, until the skin ruling in #171;
     - `model_module`: renaming two apps' modules buys nothing;
     - `run_mode` and `runner_labels`, as host facts;
     - the desktop skeleton (2 apps);
     - the android skeleton (rootstock).
   - **Apps that change:** none for P1. portcullis under D3, pebblestone under D4.
   - **Lines removed:** about 207 for P1, plus D5's `headless` cost if cut.
5. **Dependencies (Python 3.15).**
   - Nothing on the Python side lags: the whole set resolves on 3.15 with wheels only, with no caps and no forks (F19).
   - Four npm packages have had no release in 12 months, all still imported: mode-watcher, esm-env, html-to-image, @phosphor-icons/core. No cited replacement.
   - Held majors, each with a recorded reason: typescript <7, impeccable <4, @tanstack/table-core <9, keyring <4, sysinfo <0.40.
   - Nothing blocks master-project#538.
6. **#57's four questions**, today's figures (fleet lane; tags re-read by the checker):
   1. **Tag distance:** 12 stamped apps, not 9. pebblestone is 1 tag behind v2026.12.28, nine apps are 4, bragi 6, thoth 13. Every manifest matches its pin.
   2. **The parity gate's share of issues:** 0 of 81 issues since 13/11 are faults in the gate.
      - In 6 (7.4%), the gate refused an app's local patch to a factory defect and the app raised it upstream, which is the route you describe (F18).
      - In a wider class of 14 (17.3%), an app also carries a parity exception. That count is the lane's and unchecked.
   3. **Cost to keep current:** 123 adoption commits across 12 apps in 30 days (about 10 per app) for 78 tags, so 1.6 merges per release across the fleet. Factory lanes ran 16.3 h in W49 and 34.8 h in W50. Lane-hours per adoption were not measured this run.
   4. **Retire against keep:**
      - **Keep:**
        - 123 adoption merges a month in the apps;
        - the factory's own 335 commits a month;
        - about 51 lane-hours a fortnight.
      - **Retire:**
        - the apps take over their owed files: 263,137 lines across 2,201 resolved files. The other 258 of 2,459 paths did not resolve and are unmeasured.
        - up to 83 template fixes a month become hand ports in up to 12 apps, at most 996 a month.
      - **Result:** keeping is cheaper in merges. Hours per port are unmeasured.

## Since the last review

The 04/11 review set no key targets.

| Previous id | Finding | State now | Evidence |
| --- | --- | --- | --- |
| D1 | Refactor narrowly: slice membership, one update move | Both delivered, not ruled | 44ef519a; a901993b, a63e73eb, 564fc064 |
| D2–D4 | Slice declaration; #80; #42 | Ruled 06/11; moot; closed by the factory agent | P09:22; #80; #42 |
| K1–K4, K6, K8–K12 | Update path, superset, self-test hooks, fastmcp floor, loopback compose, #77, #78, exact pins, #70, no-manifest pass | Fixed | thread on #248 |
| K5, K16 | Route walk; leftovers | Partly fixed | `test_route_walk.py.jinja:80,83` |
| K7, K13, K14, K15 | Rate-limit bucket; three update routes and the "normaliser" comment; no security profile; two screen faults | Open | `security.py.jinja:42`; `.pre-commit-config.yaml.jinja:147`; `chat/+page.svelte:39-42` |

## The numbers

Delivery keys, fixes against cause class, the 148-commit list and the hotspots are in the evidence comment on #248.

- Fixes outran features in 9 of the last 11 weeks; W50 so far has 37 fixes to 14 features.
- 77 of the 148 fixes are design faults.
- Eight mechanisms were fixed three or more times in 30 days. The first three are the layout gate 26, the change pipeline 22 and the desktop skeleton 14.
- The slices themselves are quiet: agent had 8 commits since 04/11. The churn is in tests and gates: `conftest.py.jinja` had 18 (F14). So the 04/11 "no kit migration now" still holds.

## Findings

All are checked on the evidence comment. These are the ones the verdict rests on:

| Id | Lens | Finding | State |
| --- | --- | --- | --- |
| F2 | Purpose | `headless` and `healthcheck_path` have no user. The asker of the health check kept its own variant. | open |
| F3 | Census | 27 variants, against the 06/11 ruling | open, D3 |
| F5 | Census | Choices up from 25 to 30 questions, and about 10 to 105 conditional blocks, since 04/11 | open, P1 and D2 |
| F7 | Purpose | A lean render with a frontend fails its own contract test, and the self-test never runs pytest on it (#224) | open, package |
| F9 | Purpose | Nothing runs the parity gate on the desktop skeleton | open, package |
| F10 | Purpose | Three mechanisms outside the PRD carry 62 of 148 fixes | open, P2 and P3 |
| F11 | Elegance | The layout gate computes `frameOverflow` and never checks it | open, P2 |
| F16 | Elegance | A headless app at its own root fails its update task | open, D5 |
| F22 | Elegance | A stamped copy of the colour-surface gate runs beside the kit's | open, package |

Unchecked, so they carry no weight here:
- F8: the minus-agent render failing its contract test;
- F20: `get_settings` omitting `agent`;
- F21: ui widgets with a single consumer;
- the census lane's growth split.

## Proposals

| Id | Need it serves | Replaces or adds (file:line) | What stays | Decision doc |
| --- | --- | --- | --- | --- |
| P1 | Your 13/12 words. P01:30, no per-app variants. | **Cuts:**<br>• `copier.yaml:353-472` `_migrations` (every app is past v2026.11.2) and `tests/migrations/test_retired_files.py` (146 lines)<br>• `team_name` `:537-551` (15 lines; `+layout.svelte.jinja:126` reads `project_title`)<br>• `layout_gate_viewports` `:564-569` (6 lines; the value becomes a constant)<br>• the `elements` and `system` choices `:692,694`<br>**Folds:** `healthcheck_path` `:615-624`, `compose.yaml.jinja:83-87` and `tests/template/test_healthcheck_path.py` (38 lines) into every app probing `api/system/router.py.jinja:27`. Portcullis's reason (a static schema answered 200 for 42 hours with the engine dead) holds for every app.<br>**About 207 lines.** | `omitted_slices` for the five slices that leave the render; `dark_first`; `density` until #171 | Follows P01:30 and P09:22 |
| P2 | 26 layout-gate fixes in 30 days; #187; #243 | Measure deterministically what can be measured (capped text, short sections, and the unread `frameOverflow` at `layout-gate.spec.ts:408`). One regression rule replaces the two at `check-layout-gate.mjs:120-141`. The judge is named once, not again at `layout-gate.mjs:340`. Adds a P09 decision for the gate. | The judge for what no measure covers, the record, the pipeline refusal | P09 is silent on the gate; follows core's "checks are mechanical first" |
| P3 | D2. The PRD tells the next agent what the factory is. | P01:24 reworded per D2. P01 and P08 name the three skeletons, the change pipeline (serving the estate, not only the stamp) and the layout gate. P09 rows for chores, mcp_auth, elements, run_mode, dark_first, density and runner_labels. P01:33 to match `release.yaml`. | Every other P01 promise | Argues with P01:24; on your word |

Packages that need no decision:
- F7 (#224): the self-test runs pytest on the lean render and on the minus-agent render.
- F9: wire the parity gate into the desktop skeleton.
- F22: delete the stamped colour-surface copy.
- The 04/11 review's open K7, K13, K14 and K15.

## Next review's targets

| Key | Starts from | Target |
| --- | --- | --- |
| Fixes per week | 37 (W50, partial) against 14 features | at or under features |
| Mechanisms fixed 3+ times in 30 days | 8 | 2 or fewer |
| Red main runs per week | 1 (W50) | 0 |
| Copier questions | 30 | 27 or fewer after P1 |
| `{% if %}` blocks in `template/` | 105 | 81 or fewer if D5 cuts `headless` |
| Variants | 27 | as D3 rules |
| Exception lines across the apps | 160 | 60 or fewer |

## Reads

On #248, each a foreman outcome comment:
- purpose: Fable (20261213T095341Z-b05863eb) and Gemini carbon (20261213T095355Z-306492e5);
- elegance: Fable (20261213T095412Z-468455aa) and Gemini carbon (20261213T095427Z-96840d37);
- census: Sonnet (20261213T094948Z-c3748686);
- dependencies: Sonnet (20261213T095015Z-28863fb6);
- #57's questions: Sonnet (20261213T095031Z-8702e684).

All four judgement reads proposed Refactor.

# Closing week: app-factory, 15/12/2026

New scope is frozen. **Proposed exit: at most one open issue in the Bug class**, down from eight. Finish work already in flight and check each fix on the path its consumer uses. Count a mixed package once and keep its additions frozen.

## Baseline

On 15 December, GitHub showed **63 open issues** out of 171 issues across both states. Zero open issues carried the `bug` label. Reading the issues and their comment threads identified eight bug trackers, several covering more than one defect.

| Completed ISO week (UTC) | Opened | Closed |
| --- | ---: | ---: |
| 2026-W47 · 16–22 November | 24 | 36 |
| 2026-W48 · 23–29 November | 9 | 5 |
| 2026-W49 · 30 November–6 December | 1 | 0 |
| 2026-W50 · 7–13 December | 20 | 14 |

The last completed week in which closures met openings began **16 November 2026**. One issue carrying the bug label, #98, was open then. That gives the proposed exit number of **1**. For this closing week, use the reviewed Bug rows to measure progress because the label alone would already show the target met.

Run the same command from the factory checkout for the before and after counts.

```sh
gh issue list --state all --limit 1000 --json number,createdAt,closedAt,labels
```

The baseline used GitHub MCP because the CLI was signed out. The read paginated all 171 issues, counted creation dates, checked each week's closures with `closed:START..END` and reconstructed the historical bug count from the creation and closure dates of issues carrying `label:bug`. Pull requests and this plan are outside the baseline.

## Work in flight

- Shared rate-limit counters for radar-hooves/master-project#540 reached main. The branch `foreman/wt-63cedb7c` and main both pointed to `896aa5fc`. Stamped apps take the change through the factory release. [Self-test on that commit](https://github.com/radar-hooves/app-factory/actions/runs/49484637076)
- The dispatcher confirmed the Vegeta booking for the ultrawide “At a glance” column and portcullis forms. The handoff also records shared forms, SQL traces, layout baseline review and Docker-free backend test rollouts. [Handoff](../../HANDOFF.html)
- Eight PRs were open. #252 covers the settings panel width, #227 and #225 cover core-memory stamp changes, and #215 depends on runner readiness. Renovate holds #207, #204, #179 and #178. The two other branches without PRs were `foreman/wt-a52b1e58` (dashboard research on main) and `foreman/wt-e1920866` (Windows desktop cross-build on NixOS). [Branches](https://github.com/radar-hooves/app-factory/branches) · [Pull requests](https://github.com/radar-hooves/app-factory/pulls)

GitHub supplied the branch and PR state. The local agent list showed only this read at the outset. Foreman's live list required interactive approval, so the dispatcher's booking is the source for scheduled work.

## Order

1. Close the four verified readings and 35 superseded trackers with the evidence below. A superseded tracker passes its outstanding acceptance to the named package. Its closure records consolidation.
2. Accept the booked work on #251 and portcullis forms, recheck settings in consuming apps for #231 after #252, and finish the startup and parity checks on #239. Follow the shared-counter rollout through radar-hooves/master-project#540.
3. Once the operator settles the exit and order, start with chore recovery and the lean stamp (#238), then MCP errors and the person gate (#245). Fix layout checks (#243 and #85) before relying on them for the phone shell (#240) and table (#241) regressions.
4. Coordinate the stamped mypy split (#181) with radar-hooves/master-project#543. Verify the installed desktop releases and record the remaining platform counts (#247). Recount after each acceptance and stop at the agreed number.
5. Hold all additions, including the new features inside mixed packages. The remaining design work in #242 depends on #241. The design notes in #246 wait for their consumer triggers.

## Sort

| Class | Issues |
| --- | ---: |
| Closes on a reading | 4 |
| Overtaken | 35 |
| In flight | 3 |
| Bug | 8 |
| New scope | 9 |
| His question | 4 |
| **Total** | **63** |

| Issue | Class | Finding or remaining acceptance |
| --- | --- | --- |
| #253 | Closes on a reading | User-arranged dashboards shipped in v2026.12.29. The consumer confirmed the live Spending dashboard with UI kit 2026.12.15. |
| #248 | Closes on a reading | The review answered the six questions. The 13 December ruling settled D1–D5. Layout work continues in #243. |
| #115 | Closes on a reading | AppShell binds `[` to fold and unfold the sidebar and leaves editable fields alone. The issue left the key choice to the factory. |
| #114 | Closes on a reading | Fresh stamps pin all three external base images and enable Renovate digest updates. |
| #228 | Overtaken | #238 carries the alert-only rehearsal and a fresh alert when the cause changes. |
| #224 | Overtaken | #238 carries the lean schema failure and the missing self-test run. |
| #223 | Overtaken | #238 requires recovery from cancellation during a claim and loss of the lock connection. |
| #208 | Overtaken | #247 holds the remaining installed desktop checks and platform counts. |
| #195 | Overtaken | radar-hooves/master-project#548 covers the factory brand under the estate-wide ruling. |
| #187 | Overtaken | #243 covers clipped text and sections that stop short of the page. |
| #184 | Overtaken | Attestation is cached. #249 holds the outstanding broker timeout decision. |
| #183 | Overtaken | #240 covers shortening the breadcrumb on narrow screens. |
| #173 | Overtaken | #241 covers the optional StatusBadge icon. |
| #166 | Overtaken | #244 covers listing standing alerts by key prefix. |
| #165 | Overtaken | #240 checks toast placement against the shell controls. |
| #164 | Overtaken | #240 covers the phone aside sheet. |
| #163 | Overtaken | #240 covers the phone breadcrumb and primary action. |
| #132 | Overtaken | #244 covers offering attachments per asker. |
| #130 | Overtaken | Quota and export share the server timezone. #249 holds frontend exposure. |
| #124 | Overtaken | #241 carries the shared SPA form options export, including retention after a failed save. |
| #123 | Overtaken | #241 covers columns that disappear silently when space runs out. |
| #119 | Overtaken | Commit `8f50505e` added machine-network listeners independently of proxy trust. #239 retains the startup proof. |
| #117 | Overtaken | #241 covers secondary text on palette items. |
| #113 | Overtaken | #244 covers the frontend client's 401 redirect policy. |
| #104 | Overtaken | #245 covers grading machine callers through the app's own registry. |
| #99 | Overtaken | Commit `8f50505e` added `relay_fetch` and its tests. #239 retains the parity check. |
| #96 | Overtaken | #241 carries missing formatters and enum labels in factory code. |
| #95 | Overtaken | #241 covers RecordList phone row actions and flags. |
| #94 | Overtaken | #240 covers the switcher and segmented control collision at 390px. |
| #93 | Overtaken | #241 covers unreachable toolbar chips on a phone. |
| #91 | Overtaken | #242 carries the combined run, transcript, facts and document view. |
| #89 | Overtaken | #242 carries the shared chart frame. |
| #88 | Overtaken | #242 carries the Australian date input. |
| #84 | Overtaken | #240 covers naming the record in the middle of a breadcrumb. |
| #83 | Overtaken | #242 carries the richer controls, actions and status in the top bar. |
| #79 | Overtaken | radar-hooves/master-project#543 holds the host prerequisite and the fresh-stamp hook proof. |
| #74 | Overtaken | #244 carries the Vite development plugin extension point. |
| #69 | Overtaken | #245 requires typed error details to reach an actual MCP caller. |
| #57 | Overtaken | #248 answered the four cost and adoption questions and recorded the verdict. |
| #251 | In flight | The booked ultrawide work must prove the column split at the consumer's reported width. |
| #239 | In flight | The server changes shipped in v2026.12.29. The stamped start log and consumer parity checks remain. [Passing descendant self-test](https://github.com/radar-hooves/app-factory/actions/runs/49451437647) |
| #231 | In flight | PR #252 addresses panel width. Recheck settings in consuming apps against their prior passing layouts. |
| #247 | Bug | Verify the macOS update, Windows play/pause and Bragi's first window on installed releases. Record the platform counts. |
| #245 | Bug | MCP loses typed error details and the person-gate test mishandles a graded registry. Hold the identity and admin additions. |
| #243 | Bug | The gate misses clipped content and flags snippet cell widths. Prove both paths on fixtures and a stamped page. |
| #241 | Bug | RecordList and toolbar content becomes unreachable. Hold additional kit interfaces and formatters. |
| #240 | Bug | Phone controls overlap or hide the primary action. Check the 390px shell and toast placement. |
| #238 | Bug | Chores can wedge after cancellation or lock loss. The lean stamp fails a schema contract outside self-test. Hold the rehearsal feature. |
| #181 | Bug | Stamped mypy still runs locally and in CI. Prove the agreed split on a fresh stamp with radar-hooves/master-project#543. |
| #85 | Bug | #243 covers snippet widths. The chat timeout and navigation mock still need separate checks on the stamp. |
| #246 | New scope | Design notes for document reading, stateless apps and a matrix wait for consumer triggers. |
| #244 | New scope | Hold new Vite plugins, 401 policy, per-asker attachments and alert listing. |
| #242 | New scope | Hold new kit components and the item-by-item Spending and Transactions review until after #241. |
| #185 | New scope | Keep the Transactions list until #242 separates shipped items from remaining needs. |
| #182 | New scope | Retiring the shared actor depends on every stamped app dropping that declaration. |
| #162 | New scope | Keep the Spending list until #242 checks the remaining items individually. Find has shipped. |
| #87 | New scope | Delegation and wider administration need the identity design in #245 and a decision on shared admin functionality. |
| #71 | New scope | Machine-owned agent sessions depend on the shared ownership design and delegation claim. |
| #3 | New scope | Shared typed document reading needs an adopting consumer and the design note in #246. |
| #249 | His question | Settle the remaining configurable timeout and frontend timezone requests together. |
| #171 | His question | Choose whether every app takes the proposed shared visual design. |
| #134 | His question | Decide whether a stateless proxy needs a stamp after the removal of the headless render. |
| #90 | His question | Decide whether the net-worth map needs a shared two-way table. |

## His questions

Recommended answers appear first. Any new work waits for the freeze to lift.

1. **#171 · Yes / No.** Should every app take the Deepvue look, keeping the sidebar and each app's accent? Yes means one factory release and updates across the ten web apps. No keeps the current kit. [Design, examples and costs](2026-12-08-deepvue-skin.md)
2. **#134 · Libraries / Stamp.** Should the stateless proxy use the shared libraries directly, or should the factory design a stamp without a database?
3. **#90 · Defer / Matrix.** Should the shared table wait, or should the net-worth map show assets by owner with totals on both edges?
4. **#249 · Neither / Timeout / Timezone / Both.** Which additions should stay on the list? Eight already caps how long its command waits for the broker. Timeout would make the factory wait configurable. Timezone would make the frontend follow the app's configured zone. All known consumers use Brisbane.

## Closes

#253 | `git merge-base --is-ancestor 258203f2 v2026.12.29` exited 0. The consumer verified the live Spending dashboard with UI kit 2026.12.15 in https://github.com/radar-hooves/app-factory/issues/253#issuecomment-7711572602.
#248 | `git show 46a90778:docs/product/P01-product-intent.md` shows principle 2 requires a second app or the operator's ruling. D1–D5 were settled in https://github.com/radar-hooves/app-factory/issues/248#issuecomment-7672099315.
#115 | `git grep -n -F "e.key === '['" 896aa5fc -- kits/typescript/packages/ui/src/lib/components/ui/app-shell/app-shell.svelte` returned line 571 with the shared sidebar shortcut. The issue left the key to the factory.
#114 | `.venv/bin/python -m pytest -q tests/template/test_dockerfile_tail.py::test_every_base_image_is_pinned_to_a_digest tests/template/test_renovate_preset.py::test_empty_github_repo_renders_no_app_preset tests/template/test_renovate_preset.py::test_github_repo_answer_renders_the_app_preset` reported 3 passed on fresh stamps.
#228 | #238 takes both the alert-only rehearsal and a fresh alert when a failure changes cause.
#224 | #238 includes the lean schema contract and requires pytest on that render in the factory self-test.
#223 | #238 requires reproductions for cancellation during a claim and loss of the lock connection.
#208 | #247 takes the outstanding macOS update, Windows media play/pause and platform counts after the Windows installation checks.
#195 | radar-hooves/master-project#548 explicitly includes the factory in the estate branding package.
#187 | #243 takes the clipped-text and short-section measures and the stamped-page proof.
#184 | #249 records the existing cached attestation and owns the remaining configurable timeout request.
#183 | #240 takes the short breadcrumb on narrow screens and its 390px check.
#173 | #241 carries the optional icon beside the StatusBadge label in the state colour.
#166 | #244 carries standing-alert listing by key prefix for machine callers.
#165 | #240 takes toast placement and the phone check against the shell controls.
#164 | #240 takes the phone aside sheet and its 390px proof.
#163 | #240 takes the visible breadcrumb and primary phone action.
#132 | #244 carries the attachment control per asker.
#130 | 8f50505e unified the quota and export timezone. #249 carries the remaining frontend request.
#124 | #241 takes the shared SPA form options and retention of typed values after failed saves.
#123 | #241 carries the requirement to show or flag columns that do not fit.
#119 | 8f50505e added LISTEN_NETWORKS and bind tests without extending proxy trust. #239 holds the startup check.
#117 | #241 takes the secondary text field for palette items.
#113 | #244 takes the frontend client's declared 401 redirect policy.
#104 | #245 takes the person-gate test for an app grading machine callers through its registry.
#99 | 8f50505e added relay_fetch and tests for success, re-attestation and refusal. #239 holds the consumer parity check.
#96 | #241 takes the axis, trip range and weekday formats and factory-owned enum labels.
#95 | #241 takes both phone row actions and RecordList flags.
#94 | #240 takes the RecordSwitcher and Segmented overlap at 390px.
#93 | #241 takes the phone toolbar chip overflow and its consumer render.
#91 | #242 takes the composed agent run view with steps, transcript, facts and document.
#89 | #242 takes the shared chart frame, formatting and states.
#88 | #242 takes the date input with Australian display and ISO form values.
#84 | #240 takes the dynamic middle breadcrumb label.
#83 | #242 takes the extended top bar controls, action states and status.
#79 | radar-hooves/master-project#543 carries the host gate prerequisite and the fresh-stamp pre-commit proof.
#74 | #244 takes the Vite development plugin extension point.
#69 | #245 requires typed error details to reach the MCP caller and a test on that surface.
#57 | #248 absorbed all four cost and adoption questions and settled the verdict on 13 December. The figures are in https://github.com/radar-hooves/app-factory/issues/57#issuecomment-7670577711.

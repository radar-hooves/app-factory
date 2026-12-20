# Android skeleton

Rootstock's suite apps stamp from `skeletons/android/`, a third skeleton beside web and desktop (the operator's ruling, 14/11/2026: every app "cut from the same cloth"). Need and design: rootstock's app-stamp research record of 14/11/2026.

```text
app-factory  skeletons/android/            14 thin files, one copier.yaml
     │  copier copy --data skeleton=android gh:radar-hooves/app-factory apps/<name>
     ▼
rootstock    apps/<name>/                  a Gradle module, with its own .copier-answers.yml
               build.gradle.kts            plugins { id("rootstock.app") }
                                           └─ the Android knowledge: rootstock's convention
                                              plugin and core modules, never factory kits
```

## Stamp and update

From a rootstock checkout's root:

```sh
copier copy --data skeleton=android gh:radar-hooves/app-factory apps/<name>   # asks project_name (= <name>) and project_title
copier update apps/<name>                                                     # one app; its siblings are untouched
```

Each app is its own copier destination, so it keeps its own answers file and `copier update` needs no flag. Neither needs `--trust`. `project_name` must equal the module's directory, because `rootstock.app` derives the namespace from that directory and the sources' package from the answer. `android_package` (hyphens stripped) and `class_prefix` (each word capitalised) are derived from it. The validator holds the name to lowercase letters and hyphens, starting with a letter, at most 35 characters.

A stamp writes only inside the module. rootstock's `rs-01-new-app` makes the shared-tree edits: the `settings.gradle.kts` include, the module intent and sweep config, the `suite.json` entry, the launcher glyph and the Settings roster row.

## What lives where

| | rootstock (one copy) | Skeleton-owned (converged) | App-owned (first stamp, then the app's) |
| --- | --- | --- | --- |
| Build | `rootstock.app` and the plugins it applies | | `build.gradle.kts` |
| Shell | core/design-system, core/preferences (`SuiteTheme`), core/appsettings, core/observability | | `AndroidManifest.xml`, `src/main/kotlin/` |
| Resources | | `mipmap-anydpi-v26/ic_launcher.xml` (the frame, reading `@drawable/ic_launcher_background`) | `drawable/` (the glyph and the launcher background, `ic_launcher_background.xml`, which rootstock's generator writes), `values/strings.xml`, `values/themes.xml` |
| Tests | the test stack, via `rootstock.app` | | `src/test/kotlin/` |

The owned set is the render minus `_skip_if_exists`. It is one file because what every app shares already lives once, in rootstock. The background is a drawable, not a colour, so a generated value lands in the app-owned `drawable/` with no copier answer to go stale; the skeleton ships `#2E7D49` as the first-stamp default. `themes.xml` stays the app's, because Saul's overlay window is translucent.

## Proof

The skeleton's templates use `{{answer}}` alone, so rootstock's `:stamp` renderer and copier cannot disagree (`tests/template/test_android.py`). Copier's render for `tuner` matched rootstock's renderer on all 14 files. rootstock's `:stamp` leg builds the skeleton and runs its gates, pinned to a factory tag, so this repo's CI needs no Android SDK. Factory CI only renders it (`factory-selftest.yaml`).

## Drift

An Android app is not covered by the factory's parity mechanism, by decision (21/12/2026). The stamp writes no `.template-parity.json` (copier's manifest task runs for `web` and `desktop` only) and ships no `.github/template-parity.py`; a manifest in an `apps/<app>` module is dead weight, read by nothing, and a consumer stamps with `copier` alone. Drift is held at the consumer instead: the suite's `:stamp` leg renders the skeleton at the pinned factory tag and builds it, and the owned set is the factory's `_skip_if_exists`. The Android module sits inside a Gradle project with no Python gate of its own, so a second, hash-based check would add a mechanism where the render comparison already answers the question.

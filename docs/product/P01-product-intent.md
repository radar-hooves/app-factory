---
template-version: "2026-07-17"
---

# App Factory: Product Intent

## Problem Statement

Apps built from one shape drift apart quietly. Every variant compiles, type-checks and passes its tests, so no gate sees it. Measured 14/08/2026 across ten apps: 125 files that should have been 13 carbon copies were 62 distinct versions (README).

## Value Proposition

One copier source for every household full-stack app: FastAPI backend, SvelteKit SPA and embedded MCP surface, shipped as one container. A fix lands once here and reaches every app. A gate fails an app that edits what the factory owns, and an app that must differ argues it in `.canonical-exceptions`.

## Who consumes it

- **Stamped apps.** Each app is a `copier copy` of a tagged release, then converges on later ones.
- **Desktop apps** (Thoth, Bragi) stamp the desktop skeleton (`skeletons/desktop/`) and take shared code as kits.
- **Android suite apps** (rootstock) stamp the android skeleton (`skeletons/android/`) into their own module.
- **The estate's change pipeline** (`change.yaml`, `change-pipeline.yaml`) is the one CI every repo calls, stamped apps and the rest alike.
- **The layout gate** (`template/frontend/tests/layout/`) renders a web app's changed pages, measures them and leaves their pictures, failing on a measured fault; it is part of the stamp, not of the change pipeline.
- **Master-project's tools** (parity gate, converge) read this repo's `template/`, `slices.yaml` and `variants.yaml`.

## Core Principles

1. **Law, executed.** `rules-library/platform/canonical-app-shape.md` states the shape; this repo is its executable form, and the two move together.
2. **The app falls in line.** A difference earns a copier answer or a slice only when a second app needs it, or the operator rules it; otherwise the app takes the shape as it is, or raises it with the factory. Never a per-app file.
3. **A fix lands once.** An app that cannot take it records the exception, dated, with a reason.
4. **Shared code is a kit, not a copy.** Versioned, pinned, consumed through its own API.

## Non-Goals

- **Per-app variants.** The operator ruled 06/11/2026 for no template variants (P09).
- **Domain code.** An app owns its models, routes and views; the factory owns the shape under them.
- **Onboarding documentation.** Docs are written for the next agent here; the file tree, copier questions and dependency list are not transcribed.
- **A hand-cut tag.** `release.yaml` is the one publisher: at most once a day, when main's shipped paths changed and the self-test is green. A branch never tags.

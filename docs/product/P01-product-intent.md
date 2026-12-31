---
template-version: "2026-07-17"
---

# App Factory: Product Intent

## Problem Statement

A household app is mostly the same app: sign-in, tenancy, an agent surface, scheduled work, a frame, pages for all of them. Copied into each app, that shared code was 1,071 files and 109,128 lines across ten apps (31/12/2026). One shared change rewrote about 50 files in each, and every app's own need pulled the shared copy in another direction.

## Value Proposition

Shared app code as versioned packages an app mounts, and a starter that a new app is given once and then owns.

- An app takes a shared fix or feature by moving a version. No file in it is rewritten, and an app that does not use the part is not touched.
- An app that wants something of its own builds it in the app and asks nothing of the factory.

## What it ships

- **Packages**: `app-slices` and `agent-common` (Python, the private index), `@poodle64/ui`, `@poodle64/librarian` and `@poodle64/design-tokens` (npm), and the Rust kits a desktop app takes by tag.
- **Starters**: a web app, a desktop app and an Android module, stamped by copier.
- **The change pipeline** (`change.yaml`): the one CI every household repo calls, stamped or not.

## Who consumes it

- **Web apps** mount the packages behind a FastAPI backend, a SvelteKit single-page app and an embedded MCP surface, shipped as one container.
- **Desktop apps** take the Rust kits, the tokens and the components.
- **Android apps** take a starter; their shared code is their own suite's.

## Core Principles

1. **The app wins.** A package offers a part; the app mounts it, leaves it out or puts its own in its place, in its own code.
2. **Shared on the second need; a difference is the app's own code; a part too wide to replace is split.** Something becomes shared when a second app needs the same thing. What one app wants differently it writes itself, and the package never grows an option for it. If it cannot, because replacing the part would mean rewriting most of it, the part is cut smaller.
3. **One package per job, none for its own sake.** What FastAPI, SvelteKit, Alembic, pytest or a registry already does is not built again here.
4. **A part is proven where it lives.** The package tests the part; an app tests that its own wiring holds.
5. **A release leaves the last one working.** On the tables it changed, and beside the page or API released apart from it.

## Until the last part has moved

Chores, rate limiting, settings, the palette and dashboards are packages. The other parts are still copied from `template/`, so the parity gate, the slice map and the exceptions list still hold for them, and each goes with the part it serves. Order and sizes: [`docs/design/shared-parts.md`](../design/shared-parts.md).

## Non-Goals

- **Domain code.** An app owns its models, routes and views.
- **A second copy.** A starter is never re-applied to an app it has already started.
- **Record keys other than UUIDs** (P09).
- **A hand-cut tag.** `release.yaml` is the one publisher.

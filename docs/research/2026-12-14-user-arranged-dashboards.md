# User-arranged dashboards (#253, for godswood#1027)

**Decision to make:** build the dashboard as the factory's own code. That means a grid component in `@poodle64/ui`, a `dashboards` slice in the Python `app-slices` kit, and one `dashboards` MCP tool. Use no grid library. Copy the data model from Deepvue and react-grid-layout, and the layout algorithm from react-grid-layout (MIT), as Grafana is doing now.

**What it costs:**
- About 5–8 kB gzip in the kit (an estimate). The measured spike grid was 1.6 kB; the rest of the estimate is the ported layout maths (2 kB) plus keyboard, touch and the phone fallback.
- No new runtime dependency.
- In the Python kit:
  - one table: a dashboard as one JSONB document with a `version`;
  - one router and one MCP dispatcher;
  - two declarations an app makes: its components and its presets.
- In the template:
  - a seeded migration and one exemption line in `db/registry.py`;
  - an opt-in slice, so an app that wants no dashboard carries none of it.

**What breaks:** nothing existing. Every app gains an optional slice. godswood is the first consumer.

**Whose code:** ours, including about 350 lines of react-grid-layout's compaction maths, ported with its MIT notice. A parity test checks the port against the npm package, which is a test-only dev dependency (Grafana's method).

Status: a research finding, OPEN for the operator. No kit code is written; the build follows his word.

## The premise, tested

The need is real for the page godswood named. He wants to "play around with different dashboards" and to have an agent compose one with him. A fixed page answers neither.

The alternative is a curated page with section toggles: components in a fixed order, each with a span, which a person can hide or show. Experienced builders moved toward that shape:

- **Home Assistant** dropped masonry for a regular grid where cards have order and size but no coordinates. They found "masonry, multiple screen sizes and drag and drop rearrangement cannot co-exist" ([blog, 04/03/2024](https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/)).
- **Grafana 12** made *Auto grid* (order plus a column count, no manual placement) the default for new dashboards. It kept the coordinate *Custom* grid beside it ([blog, 08/05/2025](https://grafana.com/blog/2025/05/07/dynamic-dashboards-grafana-12/)).
- **Datadog** carries both modes in one model: `reflow_type: auto` stores no coordinates, `fixed` stores `x, y, width, height`.

So the coordinate grid is the wrong answer:
- for a page that is read in order (a workflow, a report, a ledger);
- for a page with a handful of components, where hide and show is all the choice there is;
- for a page several people must see the same way.

For those, the app draws a fixed page and the kit needs nothing new.

It is the right answer where people compose their own screen from many small parts: a spending overview, a trading screen, a home status board. Deepvue, Grafana's custom grid and Metabase all sit there.

The design keeps the cheaper shape reachable. A preset is an ordinary layout, so an app that only wants toggles ships presets and hides the edit button.

What builders report about these grids in production:

- **Grafana** is replacing react-grid-layout with "a custom grid of our own" ([grafana#136413](https://github.com/grafana/grafana/issues/136413), opened 29/10/2026). The new grid ports react-grid-layout's compaction, move and resize maths, and a fuzz test asserts identical results ([#136417](https://github.com/grafana/grafana/issues/136417)). Its end-to-end rule: drive real pointer moves and assert the end state, never mid-drag visuals.
- **Grafana and Metabase both turn editing off on narrow screens**: Grafana at 768 px and below, Metabase below 752 px, where it shows one column. Nobody we read ships drag on a phone grid.
- **Only Grafana and Deepvue lock against concurrent writes**, both with a `version` integer. Metabase, Home Assistant and Datadog take the last write. Here two writers are normal (the person in the browser and the agent over MCP), so we need the lock.
- **Every product keys the rendered card by a stable item id** and writes `x, y, w, h` only when they change (Grafana Scenes, Metabase). That is what keeps a move from re-rendering a card.

## The stack, measured

Survey: [libraries.md](2026-12-14-user-arranged-dashboards/libraries.md), read from each maintainer's own pages. Spike: [spike-results.md](2026-12-14-user-arranged-dashboards/spike-results.md).

| | gridstack 14.1.1 | snapgrid 0.13 (+ dnd-kit 0.5) | our own grid (spike, 92 lines) |
|---|---|---|---|
| Licence, owner | MIT, mature, about 1M downloads a week | MIT, one maintainer, 0.x, 43 stars | ours |
| Svelte 5 fit | imperative and owns the DOM; no Svelte wrapper upstream | runes-native, headless | native |
| Drag rendered by | `left/top` | `translate` for the dragged card; siblings `left/top` plus a 150 ms animation | `transform` for all cards |
| Keyboard | none (Esc only cancels) | move (Enter, arrows, Enter); resize on the handle | arrows move, Shift+arrows resize |
| Page JS, gzip | 47.9 kB (grid 27.6) | 68.4 kB (grid 45.2, of which dnd-kit about 42) | 21.9 kB (grid 1.6) |
| Drag at 1× CPU: worst frame, frames over 20 ms | 16.8 ms, 0 | 33.3 ms, 1 | 16.8 ms, 0 |
| Drag at 4× CPU: p99, worst frame, frames over 20 ms | 66.6 ms, 66.7 ms, 10 | 33.4 ms, 166.6 ms, 3 | 16.8 ms, 16.8 ms, 0 |
| Resize at 4× CPU: p99, frames over 20 ms | 50 ms, 5 | 16.8 ms, 1 | 16.8 ms, 0 |
| Card renders and fetches during a gesture | flat | flat | flat (once a remount bug was fixed, below) |

How the spike was measured:
- Hardware and software: 14/12/2026 on titan, Chromium 148 headless shell, no GPU, 1440×900, Svelte 5.61, Vite 8 production build.
- Page: 30 cards on 12 columns, each drawing a 200-point SVG.
- Gestures: 120 awaited pointer moves per gesture. Five runs at 1× CPU, three at 4× (CDP throttling).
- The figures are the median of each statistic across runs.
- Headless frames are locked to 60 Hz, so a frame over 20 ms is a dropped frame.
- With no GPU, the edge a transform has over `left/top` is understated, not overstated.

Rejected candidates, each for a reason stated on its maintainers' own pages:
- svelte-grid: marked "NOT MAINTAINED", Svelte 3.
- svelte-grid-extended: Svelte 4 only, last commit 10/2024, no keyboard.
- Muuri: unmaintained since 2022.
- Swapy: GPL-3.0.
- Sortable.js and svelte-dnd-action: they reorder lists, with no 2-D placement and no resize.
- react-grid-layout: React. We keep its algorithm and model, and its framework-free `react-grid-layout/core` imports nothing.

Why our own grid wins:
- It is the only candidate with no dropped frame at 4× CPU, the best stand-in we have for a mid-range phone or laptop.
- It is the only one with keyboard move and resize together.
- It is 26–47 kB lighter than the alternatives.
- It is the route Grafana took after years on a library.

What we give up is what gridstack and snapgrid already do and the spike does not:
- touch long-press;
- auto-scroll while dragging;
- min and max size per card;
- screen-reader announcements.

Those are known, bounded pieces (pointer capture, `touch-action`, an ARIA live region), and they account for most of the 5–8 kB estimate.

Two traps the spike hit, and the kit must engineer them out:

1. **A move re-ran every card's data loader.** Passing `id={it.id}` from a keyed `{#each}` over objects that the layout engine replaces each frame took the counters from 60 renders and 30 fetches to 450 and 420 in one drag. The fix is structural, not a convention: the grid keeps placement and content in separate stores, Grafana v2's `layout` and `elements` split. A card receives only its own `config` object, whose identity never changes on a move.
2. **Compaction resolved from the live layout drifts.** A card swept over others stays pushed down. Resolve every frame from the layout captured at pointer-down, as react-grid-layout does.

## The model to copy

Read in full: [products.md](2026-12-14-user-arranged-dashboards/products.md).

| | Deepvue | Grafana | Metabase | Home Assistant | Datadog |
|---|---|---|---|---|---|
| Columns | 36 | 24, 30 px rows, 8 px gap | 24 | 12 per section, 56 px rows | 12 |
| Item | `id`, `type`, `points {x,y,w,h}`, `constraints`, config flat | `gridPos {x,y,w,h}` (v2: `layout` points at an `elements` entry) | `row, col, size_x, size_y`, `card_id` | order plus `grid_options {columns, rows, min/max}` | `layout {x,y,width,height}`, `definition` |
| Write | whole widget list with `version` | whole dashboard; 412 / 409 on a stale `version` | whole replace, last write wins | whole config, last write wins | whole replace, last write wins |
| Per person | yes; presets global | no | no | no | no |
| Presets | 14, cloned with fresh widget ids | imported JSON | copy endpoint | generated by strategies | none to clone |

Deepvue is the closest fit to his ask: per person, curated presets cloned into an editable copy, a `version`, and an MCP surface already driven by our own server. We copy it, with three changes:

- **24 columns, not 36.** 24 divides into halves, thirds, quarters, sixths and eighths, as Grafana and Metabase use. A keyboard step of one column is still meaningful, and on 36 columns it is not.
- **Rows of 32 px plus an 8 px gap.** This fits the 4 px rhythm and the 34 px panel header strip of the skin research ([2026-12-08](2026-12-08-deepvue-skin.md)). It is cheap to change until the first app saves a layout.
- **The server never compacts.** Deepvue's server stores what it is given and its SPA repacks on render. Grafana says the same: compaction "is the layout engine's job, not stored". One layout engine in TypeScript, not a second copy in Python. The server checks bounds and places an added card below the lowest card. The client compacts on render and saves the compacted layout on the next edit.

## Persistence

```
dashboards                         one row per saved dashboard of one person
  id          uuid
  user_id     uuid NOT NULL        personal-subject: an arrangement OF one person;
                                   merging two members onto one row breaks the feature
  surface     text                 the app's page that hosts it ("spending"), so an
                                   app can offer dashboards on more than one page
  name        text
  position    int                  order in the person's switcher; the first opens by default
  layout      jsonb                {"items": [{"id", "component", "config",
                                               "x", "y", "w", "h", "pinned"}]}
  version     int                  +1 on every write
  created_at, updated_at
```

- **Write:**
  - `PUT /api/dashboards/{id}` carries the whole `layout` plus the `version` it was read at.
  - The update is `… WHERE id = :id AND version = :expected`. When no row matches it returns 409 with the current dashboard.
  - The browser saves on drop (pointer-up or keyboard commit), never per frame.
  - On a 409 the browser takes the server's copy and says so in a toast.
- **Seeing the agent's edits live:**
  - While the page is visible and nothing is being dragged, the browser asks every 2 s whether the version moved: `If-None-Match: "<version>"`, answered 304. That is one indexed lookup.
  - An agent composing with him therefore shows its work on his screen without a reload.
  - A push channel would need an event stream the template does not carry, and it saves nothing at one person's scale.
- **Toggle off removes the item; toggle on adds it again** in the first free slot (Metabase's scan). No hidden flag, no remembered position.
- **Pin** is react-grid-layout's `static`: other cards flow around a pinned card and never push it.
- **Presets are declared in code** by the app, where its components live, the way `declare_setting` works.
  - A person's first visit to a surface clones the surface's default preset into their own row, with fresh item ids (Deepvue's clone).
  - "Reset to preset" replaces the layout from the preset.
  - A preset is never edited in place, so a factory or app release can improve one without touching anyone's copy.
- **Cards and data:** a card's `config` refers to the app's data by id. The card reads it through the app's own workspace-scoped routes, so the dashboard row carries no workspace and no data. A card whose referenced row the person cannot see renders empty.

## The component contract

```
backend  api/<domain>/dashboards.py           frontend  lib/dashboard-components.ts
  declare_component(                            registerComponent("spending.total",
    key="spending.total",                         TotalCard)   // a Svelte component
    title="Spend this month",
    description=…,                  key joins the two; the server declaration is the one list
    size=(6, 4), min=(3, 2), max=(12, 8),
    config_schema=<JSON Schema>)
  declare_preset(surface="spending", key=…, title=…, items=[…])
```

- **The server declaration is the one source** of what exists. The MCP tool and the palette both read it, so an agent and a person see the same list, with titles, sizes and a config schema the agent can fill.
- **The frontend only maps a key to a Svelte component.** A kit test fails an app that declares a key with no registered renderer.
- **The grid owns placement and nothing else.** It renders `<Component config={…} />` inside a stable `{#each}` keyed by item id, from the content store, which a move never writes (trap 1 above).
- **The component loads its own data** in its own effect, keyed by its `config`. A move, a resize or a save cannot re-run it. Resize changes only the box; a chart that needs its width reads it from a `ResizeObserver` and redraws without refetching.
- **Acceptance test** (the spike's counters, kept): render and fetch counts stay flat across a drag, a resize and a keyboard move, and layouts stay free of overlaps.

## The MCP surface

One dispatcher tool, `dashboards`, under the template's rule of one tool per noun with an `action=`. It adds one tool to an app's count, well inside the 20-tool ceiling. It acts for the person behind the exchanged token, on that person's dashboards. A machine actor with no person has none, and is refused.

| action | needs | does |
|---|---|---|
| `components` | `surface` | the declared components with title, description, sizes and config schema (Deepvue has no equivalent because its widget types are fixed; ours are per app) |
| `list` | `surface` | the person's dashboards: id, name, version |
| `get` | `dashboard_id` | the whole layout and its version |
| `create` | `surface`, `name`; optional `preset` | empty, or cloned from a preset |
| `add` | `dashboard_id`, `component`, `config`; optional `x, y, w, h`, `expected_version` | config validated against the component's schema; placed below the lowest card when no position is given |
| `move` | `dashboard_id`, `item_id`; any of `x, y, w, h, pinned`; `expected_version` | move and resize in one action, as in Deepvue |
| `remove` | `dashboard_id`, `item_id`, `confirm=True` | |
| `replace` | `dashboard_id`, `items`, `confirm=True` | the whole layout at once, for an agent that composes in one go |
| `delete` | `dashboard_id`, `confirm=True` | |
| `presets` | `surface` | the app's declared presets |

The design points of Deepvue's tool we keep:
- destructive actions need `confirm=True`;
- every write returns the whole dashboard with its new `version`, so writes chain;
- a stale `expected_version` is an error naming the current version, never a silent retry.

One change from Deepvue: its add, remove and move check the version they read inside the same call, so its documented "omit to skip" does nothing. Ours skip the check only when `expected_version` is omitted.

## Phone fallback

Below 768 px:
- one column, cards in reading order (by `y`, then `x`);
- each card full width at its own height in rows;
- no editing. Grafana and Metabase both do this, and nobody we read ships a phone drag grid that people praise.

A person edits on a wider screen; the agent can edit from anywhere.

## Build order, once he says yes

1. The kit grid and its parity-tested layout port, with the counter test and a Playwright drag test driven by real pointer moves.
2. The `dashboards` slice: table, routes, the `declare_*` pair, the MCP dispatcher, and the template's migration and opt-in.
3. godswood's Spending as the first surface: its components, one preset, its own end-to-end test.

Nothing in steps 1–2 depends on godswood's content.

## Reference material

- [libraries.md](2026-12-14-user-arranged-dashboards/libraries.md): every candidate's licence, release, size, keyboard support and drag rendering, with sources.
- [products.md](2026-12-14-user-arranged-dashboards/products.md): the Deepvue, Grafana, Metabase, Home Assistant and Datadog models, with sources.
- [spike-results.md](2026-12-14-user-arranged-dashboards/spike-results.md): configuration, method, full results and the spike grid's source.

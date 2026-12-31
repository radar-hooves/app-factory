# Changelog

All notable changes to this package are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/); versioning is CalVer (`YYYY.M.x`).

## [2026.12.40] - 2026-12-31

Need: an app takes a change to a shared page, or a new one, by moving its manifest and lock (consumer: a household app).

### Added

- **`@poodle64/ui/chores`** exports `ChoresPage`, the page the factory template used to stamp, and `choresPages`, the part's settings pages by path.
- **`@poodle64/ui/pages`**, the types of a settings page and of what an app hands it (`apiRoot`, `fetch`, `can`, `onunauthorized`). A page builds its URLs from `apiRoot`.
- **`@poodle64/ui/errors`**, `extractApiError` / `describeApiError` / `formatErrorDetails`.

### Fixed

- **`PaletteEditor` sends the session to an API on another origin**, as the pages do.

### Consumer must change

- Nothing for an app that keeps its own pages. To take the package's: spread the groups of the parts it mounts into one registry, serve `settings/[...page]` from it (keyed on the path, handing each page `apiRoot`), build the nav rows from it, and delete `settings/chores/` (a route of the app's own wins over the package's).
- An app taking the template release imports the error helpers from `@poodle64/ui/errors` or `#lib/api/index.js`: `src/lib/api/error.ts` is gone.

## [2026.12.39] - 2026-12-31

Need: the cards on a dashboard stand clearly apart (consumer: a household app).

### Changed

- **`Dashboard` and `DashboardGrid` leave 16 px between cards**, and a row is 28 px (`gap` and `rowHeight`, were 8 and 32). Saved layouts are in cells and keep their arrangement. A card two rows tall keeps its height and each row beyond adds 4 px. No app changes beyond taking the version.

## [2026.12.38] - 2026-12-27

Need: an app whose product names differ from its setting keys heads a settings group in its own words (consumer: a household app, app-factory#312).

### Added

- **`SettingsPage` takes `groupLabels`**, a heading per dot path (`{ intelligence: 'Reading' }`); `settingsLayout` takes the same map second. Without one, a group reads as before.

## [2026.12.37] - 2026-12-26

Need: a record picker in the bar reads as the trail's last step, and a phone ledger row's own controls can be tapped (consumer: a household app).

### Changed

- **`RecordSwitcher` takes the breadcrumbs' separator** and their spacing, and sits directly after the trail. In the bar, a `context` control follows its tabs.
- **A `context` snippet that renders nothing takes no gap** in the shell bar.

### Fixed

- **`Ledger` on a phone:** the paperclip and "Not as printed" are above the row's own button, and at a coarse pointer the paperclip takes a 44px tap.

### Consumer must change

- Nothing beyond taking the version.

## [2026.12.36] - 2026-12-25

Need: one Find for a list's heavy pages as well as its simple ones (consumer: a household app).

### Added

- **`Find`:** `views` / `onview` (one of the list's own views, always on, with counts), `fields` / `onfield` (a many-valued field picked from a searchable list), `applied` / `onunapply` (filters no other control shows, in words), `children` (conditions the page draws), `FindSaved.active`, `onrename`, and a second `onsave` argument naming the saved search being replaced. See the README, "Find".
- **`Segmented`:** an option may carry a `count`.

### Changed

- **`Find` asks before calling `onremove`.**
- **`Find` says a name already saved replaces that search**, and calls `onsave` with the saved name's own spelling and its id.
- At a coarse pointer Find's search box, chips and saved rows are 44px.

### Consumer must change

- `pnpm update @poodle64/ui`.
- A page with `onsave` overwrites the saved search in `replaces` rather than adding a second.
- A page that asks before deleting a saved search removes its own question.

## [2026.12.35] - 2026-12-25

Need: a figure looks the same wherever the kit draws it (consumer: a household app).

### Changed

- **`ArcGauge`'s percentage, `BarRow`, `FactGrid` (`numeric`), `SearchResults` (the result count and relevance score) and the facet rail's counts** draw figures in the text face with tabular numerals, as `KeyFigures` and the lists do. They were monospace.
- Monospace stays on what is read as a string: identifiers, entitlement keys, hashes, paths, code and keyboard hints.

### Consumer must change

Nothing. A value passed to `FactGrid` with `numeric` that is really an identifier loses its monospace; drop `numeric` from it.

## [2026.12.34] - 2026-12-25

Need: a list row's menu sits beside the row on a phone, and a list ends where the section above it does (consumer: a household app).

### Fixed

- **`RecordList` on a phone** draws a row's `actions` beside its title and lines, not on a line under them. A set too wide to leave the title 10rem still takes its own line. A row's note or flags may wrap in the narrower column.
- **`Ledger` on a phone**: a tap on the title column's `actions` reaches them; the row's own button took it. They sit between the title and the amount.
- A phone row's buttons and links are 44px at a coarse pointer, in both lists.
- **`RecordList` and `Ledger`** no longer end their cards short on the right by the scroll bar's width.

### Consumer must change

Nothing. An app's own 44px rule for a row's menu can go.

## [2026.12.33] - 2026-12-25

Need: a desktop app's Settings says what the app knows about updates (consumer: a household desktop app, whose Settings read "Not checked" with an update on offer).

### Fixed

- **`@poodle64/ui/updater`** shares its state between the app's windows over Tauri events, so a Settings window opened after the check shows the offer without checking again. A failed check does not withdraw an offer already made, with one window open or several.
- **`downloadAndInstall`** works from a window that did not make the check: it fetches the update itself, then installs.
- The six-hourly re-check no longer waits on a check still marked in flight.

### Consumer must change

Nothing in code. A window that shows or installs an update needs `core:default`, `telemetry:default`, `updater:default` and `process:allow-restart` in its capability.

## [2026.12.32] - 2026-12-25

Need: a long value, a failed read, a wide list and a long record name all stay usable (consumer: a household app, after a review of every page at 390, 1440 and 3360px).

### Added

- **`ErrorState`** takes `onretry` and `retryLabel` ("Try again"): it draws the button and holds it while a returned promise is pending. `action` is unchanged and sits beside it.

### Fixed

- **`SelectTrigger`** ends a long value inside its box with an ellipsis, and the open list wraps it inside the window. Its children now sit in one `data-slot="select-label"` element.
- A `tool` page with an aside no longer caps a **`RecordList`** or **`Ledger`** at 84rem, which cut its last columns off on an ultrawide screen.
- **`RecordSwitcher`**: a long record name truncates instead of pushing the top bar past a phone's edge.

### Consumer must change

Nothing. A hand-written retry button becomes the prop: replace

```svelte
<ErrorState message={failure}>
	{#snippet action()}<Button variant="outline" onclick={load}>Try again</Button>{/snippet}
</ErrorState>
```

with `<ErrorState message={failure} onretry={load} />`. A style that reached a trigger's child with a direct-child selector reaches it through `data-slot="select-label"`, and a test that focused the trigger by finding its text focuses the button instead.

## [2026.12.31] - 2026-12-25

Need: a page has one level-1 heading, and its actions sit with the bar's right-hand controls (consumers: two household apps, app-factory#293).

### Fixed

- **`AppShell`** leaves out its hidden `<h1>` while a `PageHeader` with a `title` is on the page, so the page's own title is the one heading. A page without one is as before.
- **`AppShell`**: the page's actions (`ShellActions`) sit beside the right-hand controls from `sm` up, instead of sharing the bar's free space with them.

### Consumer must change

A test that finds a titled page's heading by `data-testid="ds-page-heading"` asks for the level-1 heading role instead.

## [2026.12.30] - 2026-12-24

Need: the Settings window of two desktop apps looks and behaves the same (consumer: the household's Tauri apps).

### Added

- **`@poodle64/ui/settings-window`**: `SettingsWindow` (`tabs: readonly SettingsTab[]`, `actions?`) and `SettingsGroup` (`title?`). A 52px draggable header of icon tabs over a scrolling body; `location.hash` picks the tab, the last one is remembered, and Escape closes the window unless something open in it took the key. A `SettingsRow` inside a group takes the window's row rhythm. It needs `@tauri-apps/api` and the `core:window:allow-close` and `core:window:allow-start-dragging` capabilities.

### Consumer must change

Nothing.

## [2026.12.29] - 2026-12-24

Need: the command palette answers with an app's own content, not only its pages and account commands (consumer: a household app whose API already searches its records).

### Added

- **`CommandPalette` `search`, declared as `ShellData.paletteSearch`**: `(text, signal) => Promise<PaletteGroup[]>`. It is called with the trimmed text once typing pauses, and `signal` aborts when the text changes or the palette closes. Its rows are drawn beneath the palette's own, in the order given and never filtered, and only for the text now typed. The palette says when it is searching, when nothing matches and when the search failed (a rejection; `failedText`).
- **`PaletteItem.detail`**: a second line under a row's label, in `groups` and in a search's answer alike.

### Consumer must change

Nothing; take `^2026.12.29` to declare a search.

## [2026.12.28] - 2026-12-24

Need: an app places its own item in the header without editing the shell (consumer: a household app, app-factory#280).

### Added

- **`ShellData.barItem`**: one component of the app's own, for the frame to draw in the bar between the report button and the alerts.

### Consumer must change

Nothing; take `^2026.12.28` with the factory's `app-frame.svelte`, which draws it.

## [2026.12.27] - 2026-12-24

Need: a pressed filter chip can be told from an unpressed one by sight (consumer: a household app, app-factory#285). A pressed `info`, `success` or `neutral` chip was the same muted text as the rest.

### Changed

- **`DataTableToolbar`'s pressed chip is filled, outlined and heavier.** Its text is full strength; `warning` and `error` keep their status colour. The outline marks it on a card, which has the fill's own colour. Text on the fill is at least 5.04:1 on the default palette, light and dark.
- Every chip has padding and a keyboard focus ring, so a row of chips is wider: on a phone two groups that shared a line may take two.

### Consumer must change

Nothing; take `^2026.12.27`. An app that styles the pressed chip itself deletes that override. A page with this toolbar looks different, so the layout gate judges it again.

## [2026.12.26] - 2026-12-24

Need: a form in `AppDialog` takes typing as soon as it opens, so an app can move its hand-composed dialogues onto the frame (consumer: a household app).

### Changed

- **`AppDialog` opens on the body's first field**: an input, textarea, select, contenteditable, or a kit select, combobox, checkbox, switch, radio or slider; one marked `autofocus` wins. It opened on Close, or on the `info` tip. With no field in the body it opens on Close, never the tip or a footer action. A body whose fields arrive after opening also opens on Close.
- **On a phone**, a dialogue with no text field focuses nothing that raises the keyboard. One whose first field is a text field focuses it; whether the keyboard then rises is the browser's call for focus set by script (not measured on a device).

### Consumer must change

Nothing; take `^2026.12.26`.

## [2026.12.25] - 2026-12-23

Need: the feedback widget hands its report to an app's own intake route, so an app whose reports must pass a redactor and a triage step before anything is stored keeps that path while using the widget (consumer: a household app, app-factory#281).

### Added

- **`ReportWidget` `toBody` and `toId` props.** `toBody(report)` reshapes the report into the body the app's intake takes; `toId(reply)` reads the reference shown from its reply. `endpoint` already names the route. Unset, the body and the `id` reply are unchanged.

### Consumer must change

Nothing; take `^2026.12.25` to use the props.

## [2026.12.24] - 2026-12-20

Need: `sr-only` text anywhere in a page inside the app shell must not grow the shell's scroll height (consumer: a household app's inbox page scrolled 10,000 to 21,000 px of empty space and clipped a line on phones). The shell's own scroll container was already `relative`; the cause is a nested `overflow` scroller with no position, whose absolutely positioned hidden text escapes its clip and adds its offset to the shell.

### Changed

- **Every `overflow-auto|scroll` (and `-x-`/`-y-`) scroller is a containing block**: a zero-specificity `position: relative` in `@layer base`, so any `absolute`, `sticky` or `fixed` utility still wins.

### Consumer must change

Nothing; take `^2026.12.24`.

## [2026.12.23] - 2026-12-20

Need: an app's own settings page, judged ship on v2026.12.24, does not regress under the frame (consumers: two stamped apps; app-factory#231). The judge faulted an app's `/settings`, `/settings/profile` ("two short fields stretch across the whole pane") and `/settings/integrations`, and another's `/settings/account` (two panes spanning about 2,400 px for one short record).

### Changed

- **A `panel` page's block holds the panel measure whatever the app sets on it.** The cap is `!important` and `--ds-page-panel` is declared on the frame, not `:root`, so an app block's `max-w-none` or a `:root` retune (`200rem`) no longer stretches a short record across an ultrawide. A table's block is still the frame's width.
- **A Panel's description wraps `text-pretty`**, so a two-line intro no longer leaves a one-word tail.
- **Settings rows flow into columns only from six rows.** A section of fewer (a profile's two fields) keeps the panel measure, centred, as the layout rule §4 says; the 86rem two-column flow is for a section long enough to fill it.

### Consumer must change

Nothing; take `^2026.12.23`. An app's `max-w-none` on a panel-page block and a `--ds-page-panel` override are now inert, so delete them when next in the file; re-judge the routes they widened.

## [2026.12.22] - 2026-12-16

A tool page's aside keeps about a 30% share beside the 84rem content on ultrawide windows: `--ds-page-aside-tool` now clamps to 36rem, not 28rem, so 2550px reads 70/30 and 1728px is unchanged at 24cqi (godswood#970/#1008, app-factory#251).

## [2026.12.21] - 2026-12-16

The shell bar's right group wraps only on a phone, so a wide `identity` (one that fills its width) no longer drops to a second row on a desktop bar (portcullis, #240 follow-up).

## [2026.12.20] - 2026-12-16

A panel page with a pane beside an aside no longer overflows its frame: the content's minimum width now leaves room for the pane, the pane stays flush against the rail, and the content and aside follow it (godswood, radar-hooves/master-project#567).

## [2026.12.19] - 2026-12-16

A tool page's content stops at 84rem when an aside stands beside it, and the pair is centred on ultrawide windows, so a short page reads as one region (portcullis, radar-hooves/master-project#567).

## [2026.12.18] - 2026-12-15

RecordList keeps actions reachable on phones, condenses flags and lets narrow lists scroll to every selected column. Toolbar chips wrap (godswood and wordhoard, #241).

## [2026.12.17] - 2026-12-15

Phone headers show the last two breadcrumbs and the primary action. Shell controls wrap and toasts open below the header (godswood and eight, #240).

## [2026.12.16] - 2026-12-15

Need: validate saved data entry in shared kit forms (consumer: stamped apps, radar-hooves/master-project#567).

Report feedback through Superforms with a Zod schema and inline server validation, retaining unsent drafts and retry.

Consumer must change: provide the Formsnap and Superforms peers when mounting the feedback widget.

## [2026.12.15] - 2026-12-15

Phone dashboard cards fit their content so godswood Spending can show its chart sooner (radar-hooves/app-factory#253). Pass `phoneHeights={{ waterfall: 240 }}` to `Dashboard` or `DashboardGrid` to set a 240 px total card height for the `waterfall` component on phones.

## [2026.12.14] - 2026-12-15

Need: a page people arrange themselves from an app's own components, which an agent can also lay out over MCP (consumer: godswood, Spending, godswood#1027; the operator's ruling of 14/12/2026 on radar-hooves/app-factory#253).

### Added

- **`@poodle64/ui/dashboard`**: `Dashboard` (the connected surface over the factory's `/api/dashboards` routes: a switcher, Arrange, a palette of declared components, pin, remove, reset to preset, new dashboard; saves on drop with the version, takes the server's copy with a toast on 409, polls every 2 s with `If-None-Match` while idle) and `DashboardGrid` (the pure 24-column grid). react-grid-layout's compaction, move and resize maths, ported under its MIT notice and fuzz-tested against the npm package. Placement and card content are separate stores, so a drag, resize, save or poll never re-renders or refetches an unchanged card. Arranging shows a dot grid; cards light up on hover, focus and drag; others slide aside by transform; drops snap and compact. Arrow keys move, Shift+arrows resize, touch arms on a long press, the page auto-scrolls near an edge, per-card min and max hold, and a live region announces each step. Below 768 px of its own width it is one column with no editing.

### Consumer must change

Nothing; an app that wants a dashboard takes `^2026.12.14` with the factory release that carries the `dashboards` slice.

## [2026.12.13] - 2026-12-13

Need: a stamped app compares two versions of a screen side by side for weeks and keeps the winner, with no per-app copy of the switch (consumer: godswood, on the operator's word 13/12/2026).

### Added

- **`@poodle64/ui/feature-flag`**: `featureFlag({ key, label, options, default, owner, until })` returns a reactive `value` typed from `options`, kept per browser (`ds-flag:<key>`) and opened by `?flag.<key>=<value>`, and `overdue` once the local date is past `until`. `FeatureFlagSwitch` draws it as a `Segmented` for the page's `ShellControls`, with key, owner and end date on hover and an "Overdue" mark past the date.

### Consumer must change

Nothing; take `^2026.12.13` to use it.

## [2026.12.12] - 2026-12-13

Need: the factory's settings pages pass the layout judge in a stamped app (consumers: pebblestone and core-memory, via master-project; radar-hooves/app-factory#231). The judge faulted Application's repeated heading, flat headings, 95-character help lines and left-anchored band, and Colours' indistinct Readability pane.

### Changed

- **`SettingsPage` takes no `title`**: the bar names the page, so it renders only its byline, then a "Settings" Panel with its icon and "N declared · M changed".
- **A `SchemaForm` Group is a section with a heading**, one step under a Panel title, never a Panel nested in one. A control's help text holds about 65 characters a line (`max-w-sm`), and a number field stops at 20rem.
- **A `panel` page with no pane and no aside centres its content** in the frame, as a page with a column aside already centred its pair.
- **`PaletteEditor`'s Readability** marks each check passing or failing with an icon and a screen-reader word, and its Panel carries an icon.

### Consumer must change

Take `^2026.12.12`. Drop any `title` passed to `SettingsPage`. A `panel` route with no pane and no aside moves to the centre of its frame; re-judge it.

## [2026.12.11] - 2026-12-13

Need: a settings page must be able to carry its own supporting pane without the layout judge counting three navigation panes (consumer: every stamped app, via master-project; radar-hooves/app-factory#231, settings pages judged for an empty band). The app rail and SettingsShell's PagePane were two navigation columns.

### Changed

- **`SettingsShell` inside an `AppShell` puts its sections in the rail**, in place of the app's `nav`, under one row "Back to {brandTitle}" (a link to `homeHref`, "Back" with no `brandTitle`). It registers no `PagePane` and renders only its children, so the page's own `PagePane` and `PageAside` are free. The bar reads "Settings › {section}" as before. Routed (`currentPath`) and state-driven (`selected`, `onSelect`) modes both work. Outside a shell it draws the same `panel` frame as before.
- **`PaletteEditor` draws each colour as a `SettingsRow`** (so the page's rows flow into columns on a wide screen) puts its Readability panel in a `PageAside`, and draws its first block as an untitled toolbar, one `Mode` row with Reset / Discard / Save after the Segmented, so no heading competes with the colour groups. "Shipped" is rendered only on an edited colour (it reserved space with `invisible`).
- **A `panel` page with a column aside is a centred pair**: its content takes its own width (never under the panel measure) and the pair centres in the frame, so a wide screen's spare width goes to the outer margins; a Panel's title in any page's aside is one type step under a Panel title in the content.
- **`PageSlots` gains `rail`** (`PageRailRegistration`): what the rail shows instead of `nav` while set, withdrawn when its page unmounts. `AppNav` gains a `lead` snippet, one row ahead of its groups.

### Consumer must change

Take `^2026.12.11`. The sections sheet and its bar action (`ds-page-pane-open`) are gone from settings pages: the phone drawer carries the sections. An app that read `.ds-page-pane` on its settings page drops it.

## [2026.12.10] - 2026-12-12

Need: the factory's Colours page must pass an app's layout gate (consumers: caspo, earworm, core-memory; radar-hooves/master-project#533). The judge faulted the page's repeated heading, a byline of 93 to 105 characters, faint "Shipped" labels and a label squeezed to one word at 411 px.

### Changed

- **`PaletteEditor` draws no heading**: the bar names the page. The `title` prop is gone; `subtitle` stays.
- **`PageHeader`'s byline stops at `46ch`** (was `max-w-4xl`, about 105 characters), the reading measure of `layout.md` §4.
- **`PaletteEditor`**: a colour row wraps its controls under the label on a phone; the hex field is `w-24`; "Shipped" is hidden, not disabled, on a colour that has not been edited.

### Consumer must change

Take `^2026.12.10`. An app that passes `title` to `PaletteEditor` drops it. An app whose `PageHeader` byline needs more than 46ch sets its own `max-w` through `class`.

## [2026.12.9] - 2026-12-12

Need: a form field must meet WCAG 1.4.11 (3:1 for a control's boundary) and 1.4.3 (4.5:1 placeholder text) on the kit's own page (consumer: godswood, Inventory design lane, 12/12/2026). Every app takes it by version bump.

### Changed

- **`border-input` is `--ds-color-border-strong`** (it was `--ds-color-border`): the field border on the light page goes from 1.56:1 to 3.12:1, and on the dark page from 2.46:1 to 4.63:1. Input, Textarea, Select, InputGroup, EditableTable, Button (outline, dark) and the Switch's unchecked track take it.
- **`bg-field`**, a new colour (`--field`, default `--ds-color-border`), is the dark field's tint, so the stronger border does not lighten the fill the placeholder sits on. The components' `bg-input/N` fills become `bg-field/N` and paint exactly as before.
- Placeholder: with `@poodle64/design-tokens` 2026.12.2 the dark placeholder is 4.87:1 worst case (was 4.09:1); light is 5.03:1 on the page.

### Consumer must change

Take `^2026.12.9` with design-tokens `^2026.12.2`. An app that writes `bg-input/N` of its own for a field fill writes `bg-field/N` to keep the old tint.

## [2026.12.8] - 2026-12-12

Need: the operator wants to edit his app's colours himself, light and dark, from the page ground to the grid lines, seeing each change on the page he is looking at with no deploy (consumer: godswood, via master-project).

### Added

- **`PaletteEditor`** (`@poodle64/ui/palette-editor`). Each colour is labelled by what it paints; a pick repaints the page through the one palette stylesheet (`<link id="ds-palette">`), and every text-on-fill pair's contrast shows live, with Save refused below 4.5:1 for a pair he edited. The app adds its own colours with `extra`. Stored by `app_slices.palette`, mounted at `/api/palette`.
- **`EditableTable.startAdd()`**, reachable through `bind:this`, for a page's own Add button: opens the foot row for editing on its first editable column, focused and scrolled into view; a no-op without `onCreate` (consumer: godswood's Shops page).
- `.ds-no-transition`, the rule the editor uses to read the shipped colours without anything being seen to move.

### Consumer must change

Take `^2026.12.8` and the factory release that carries `app_slices.palette`, `app.html`'s `ds-palette` link and the Colours settings page. An app's own colours move from page-local declarations to `:root` and `.dark` and are listed in `frontend/src/lib/settings/palette.ts`.

## [2026.12.7] - 2026-12-12

Need: about twenty godswood tables of the household's own records each hand-built an edit dialog; the operator ruled on 12/12/2026 that such tables edit in place, as the standard for every app (consumer: godswood, via master-project; prior art: pebblestone's Tier A `DataTable`).

### Added

- **`EditableTable`** (`@poodle64/ui/editable-table`). Click a cell and type; the row's cells become editors (`text`, `number`, `money`, `date`, `select`, `checkbox`) and save once, as one `onUpdate(row, values)`. Enter or Tab off the last cell saves, Esc cancels, arrows, Tab and Shift+Tab move between cells. A blank row at the foot adds (`onCreate`). Right-click, long-press, Shift+F10 and the row's ⋯ open Edit, Duplicate and Delete (confirmed) from one `ContextActions`. Saves are optimistic; a refusal (a rejected promise, or a required or non-numeric value) puts the editors back with what was typed and the reason under the row. One instance per table: one delegated handler each for keys, clicks and focus, one menu.

### Consumer must change

Nothing: take `^2026.12.7`. See the README for moving a table off its own edit dialog.

## [2026.12.6] - 2026-12-12

Need: right-clicking something that has actions (a row, a cell, a calendar entry, an empty day) should open the app's own Edit / Add new / Delete menu; the operator ruled it a factory feature for every app on 12/12/2026 (consumer: godswood's year planner, via master-project).

### Added

- **`ContextActions` and `ActionsDropdown`** (`@poodle64/ui/action-menu`). One `MenuAction[]` drives both the right-click menu and the row's ⋯ dropdown. Opens on right-click, touch long-press, and the ContextMenu key or Shift+F10 on the focused element. Sub-menus, separators, disabled items, and a `destructive` item that confirms in an `AlertDialog` before it acts. A link, an editable field or selected text keeps the browser's menu.
- **`context-menu`** (`@poodle64/ui/context-menu`), the bits-ui `ContextMenu` primitive in the kit's tokens, light and dark, beside `dropdown-menu`.

### Consumer must change

Nothing: take `^2026.12.6`. An app with its own right-click handler or a second action list for the menu replaces both with one `MenuAction[]`.

## [2026.12.5] - 2026-12-09

Need: on a phone a sighted reader saw no page name on a bar with a context control, because 2026.12.4 hid the trail (consumer: portcullis, via master-project).

### Fixed

- **`AppShell`'s phone bar always shows the trail.** Below `sm` the trail takes a row of its own under the bar's first row (menu, brand, right-hand cluster), at least 7rem wide, with the context control beside it or wrapped below when too wide. It is never hidden or clipped to a fragment. From `sm` up nothing changes.

### Consumer must change

Nothing: take `^2026.12.5`. A phone bar with a trail is one row taller: with the menu, the mark and four icon buttons, 89px where it was 61px (the buttons still hold one row; at 360px they leave the trail about 24px, too little for a name).

## [2026.12.4] - 2026-12-09

Need: at phone width (411px) the top bar left a clipped fragment of the current page's name between the brand mark and the controls, and the layout gate's judge marked every route `fix` for it (consumer: portcullis, radar-hooves/portcullis#373, via master-project).

### Fixed

- **`AppShell`'s bar shows the trail on a phone only while it has 7rem.** A context control (a store switcher) or the page's controls beside it left the trail a few pixels, so the bar drew "Ov". Below 7rem the trail is hidden; the page's `h1` in the bar still names the page. From `sm` up nothing changes.

### Consumer must change

Nothing: take `^2026.12.4`. An app with a layout-gate record carrying the "clipped fragment" finding re-runs its gate to clear it.

## [2026.12.3] - 2026-12-03

Need: the Ledger's columns could not be resized, and the operator wants to drag widths as he does in PocketSmith, kept across reloads (consumer: godswood, Spending > Transactions).

### Added

- **`Ledger` columns resize.** Drag a head's right edge (or focus it and use the arrow keys; double-click restores the module's width). The widths ride `LedgerPreferences.widths` (pixels by column key), emitted once on release through `onPreferencesChange`; the consumer persists them as it does the rest. Reset clears them.

## [2026.12.2] - 2026-12-03

Need: a page's lead read as generated, a kicker above a headline sentence narrating the figures beside it ("feels very AI"; "a headline is supposed to be a title, and then a byline has a little bit more detail", the Principal, 03/12/2026). Consumer: eight; every app with a `PageLead` or `PageHeader`.

### Changed

- **`PageLead` is a title and a byline.** `title` (the `h2`) and `byline`, one line of a little more detail, then the page's figures after it; `icon` and `meta` stay.
- **`PageHeader`'s `subtitle` is `byline`.** `SettingsPage` and `DocumentReader` keep their own `subtitle` prop and pass it on.
- The faces are the platform's own (`@poodle64/design-tokens` 2026.12.1); the harness checks the resolved families against the new stacks.

### Removed

- `PageLead`'s `lead` (the answer sentence), `eyebrow`, `subtitle` and `data-answer`; `PageHeader`'s `eyebrow`.

### Consumer must change

- `<PageLead lead=… eyebrow=… subtitle=…>` becomes `<PageLead title=… byline=…>`: a short title, never a sentence restating the figures, and one line under it. Drop the eyebrow.
- `<PageHeader subtitle=…>` becomes `byline=…`; drop `eyebrow`.

## [2026.12.1] - 2026-12-02

Need: an interactive component inside a `not-prose` wrapper on a markdown reading page still took `.ds-prose` heading margins and table styling, dropping Panel titles below their icons, and the layout gate failed the page; and the `DocumentReader` contents list could leave one word alone on a line (consumer: caspo, /education lesson pages).

### Changed

- **`.ds-prose` honours `not-prose`.** Every element rule (headings, `p`, lists, `a`, `code`, `pre`, `blockquote`, `hr`, `table`, `th`, `td`, `img`) skips an element inside `.not-prose`, as Tailwind Typography does, at unchanged specificity.
- **`DocumentReader`'s contents links balance their wrapped lines** (`text-wrap: balance`), so a heading no longer strands a single word.

### Consumer must change

- An app that worked around `not-prose` (resetting heading margins or table rules inside its wrapper) deletes the workaround. caspo: take 2026.12.1 and drop it from `MarkdownDocumentPage`.

## [2026.11.27] - 2026-11-30

Need: a page built on `RecordList` whose rows run on below its box still reads as finished, and the layout gate's judge calls /property/property-managers and /spending/categories-and-rules `fix` for it, three samples on two runs, on 2026.11.25, which already carried 2026.11.23's fade (consumer: godswood's panel session, 30/11/2026). Measured in Chromium (`?surface=records&long=1`, 1728 wide): the 2026.11.23 veil is `--background` over a textured, tinted ground, so the cut last row shows no cue; the mask fades that row into whatever the ground is.

### Changed

- **A list's foot cue is a mask, not a veil.** `.ds-foot-fade` (`RecordList`, `Ledger`) fades the last 1rem of its box to transparent while there is more below, driven by the scroll position, gone at the end and on a list that fits. A 2rem fade washed out the last visible row, so the depth is 1rem. The shell's own fade is unchanged.

### Consumer must change

- Nothing. An app that added its own mask or `data-rec-more` action to `RecordList` deletes it.

## [2026.11.26] - 2026-11-27

Need: six from the operator's screen walk of godswood on his phone (411px) and desktop (consumer: godswood via master-project, radar-hooves/godswood#958). Measured in Chromium (`drive.mjs`, 411, 360 and 1440 wide): the bar holds the menu and four icon buttons on one row (61px; two rows, 113px, before); a phone's `RecordList` and `Ledger` grow to their rows and the page's scroller carries them, a 800-row ledger staying windowed (19 to 28 rows in the DOM); the column's sections fold and the folds survive a reload; a touch checkbox is 24px painted, 45px to hit.

### Added

- **`Find`** (`@poodle64/ui/find`): the one Find, a titled section of the context column with a search box, filter chips (`filters`, each `{key, label, active, count?}`, reported through `onfilter(key)`), saved searches (`saved`, `onapply`, `onremove`, and `onsave(name)` for "Save this search") and `onclear`. The page owns the query, the filters and the saved list. It never takes focus, so the phone's sheet opens on the filters with no keyboard. `ContextColumn`'s `find` takes its props directly (`find={{ query, onquery, filters, ... }}`); a snippet still works.
- **Every titled section in a page's aside folds.** `Panel` and `StatList` in an aside (a `ContextColumn` list form, or any `PageAside`) carry a chevron that folds the body, remembered per viewer in `localStorage` under the aside's name and the section's title. A record page's opened item does not fold; `Panel` takes `foldable={false}` for any other section to keep open. The column is still the page's aside, so a slide-out panel (the chat assistant) can take its place in the sheet or beside it.

### Changed

- **`AppShell` bar: the trail no longer has a 10rem floor on a phone.** It truncates to what the icon buttons leave, so the bar is one row at 411px (and 360px) however many icons it carries.
- **A phone's `RecordList` and `Ledger`, the last block of a tool page, scroll with the page.** Below 480px the list takes its rows' height (the rows box is `overflow: visible`), so the header, summary and filters scroll away above it and an opened row's editor has the page's width. `Ledger` windows its rows against the page's scroller. A wide list, and a list outside a tool page, scroll in their own pane as before.
- **`Checkbox` on a touch screen (`pointer: coarse`) is 24px with a 48px skirt**, in place of a 16px box with an invisible skirt. Unchanged with a mouse.
- **The harness's drive script no longer waits on scroll-driven animations** (the shell's foot fade, 2026.11.22), which never finish: the drawer checks timed out on them, red on main since 27/11.

### Consumer must change

- Remove a page's own search box, "Find" pill, Filters button or filter sheet, and pass `find={{ ... }}` to `ContextColumn`. A hard-coded Find stays working, and its sections fold only if built from `Panel` or `StatList`.
- The ledger's status-icon column (`lead`, `leadHead`) is 2026.11.25's.

## [2026.11.25] - 2026-11-27

Need: a `Ledger` row's status icons (a transfer mark, a flag) sit in a narrow column left of the date or title, as in the PocketSmith table being replaced, and an opened row's editor lines up under it (consumer: godswood via master-project, radar-hooves/godswood#958).

### Added

- **`Ledger` `lead` snippet, `leadHead` string.** `lead={(row) => ...}` draws each row's icons in a fixed 2.5rem column between the gutter and the first text column (the date, or the title when rows group by day), with a blank head or `leadHead`. It is part of the grid `template`, so group heads and the head card line up, and `LedgerOpenContext.column('lead')` gives its grid line (0 when absent); every other column's line moves right by one when it shows. It is not in the Columns menu, and not drawn on a phone. Name each icon (`role="img"` with `aria-label`, or a `title`).

- **`ContextColumn` list form takes a `find` snippet**, rendered above the stat card in the same column (search, filter chips, saved searches). It stays out of the sheet-title logic, as `detail` does. Consumer: godswood#958, the Transactions search above "This list".

### Consumer must change

- Nothing. A consumer that hard-codes a column line number past the gutter reads `ctx.column(key)` instead when it passes `lead`.

## [2026.11.24] - 2026-11-27

Need: in a `Ledger` row, the attachment paperclip stays with the end of the payee however it wraps (consumer: godswood via master-project, radar-hooves/godswood branch `foreman/wt-c6801716`; at 411px it floated beside a wrapped payee). Measured in Chromium (`drive.mjs`, `?surface=ledger&longclip=1`, 411 and 1440 wide): the icon's centre sits inside the payee's last line box, 4px from its last word.

### Changed

- **The `Ledger` paperclip is inline in the payee text**, joined to its last word by a no-wrap span, in the wide and the phone row. A row with an attachment shows its whole payee instead of clamping at two lines, since a clamp would hide the paperclip with the cut words; rows without one are unchanged.

### Consumer must change

- Nothing.

## [2026.11.23] - 2026-11-26

Need: 2026.11.22's shell fade is inert on a list that scrolls inside its own box, so a `pageType: 'tool'` list page still ends cut mid-row with no cue and the layout gate's judge still calls /property/property-managers `fix` (consumer: godswood via master-project, radar-hooves/godswood#985). Measured in Chromium (`drive.mjs`, `?surface=records&long=1`, 411 and 1728 wide): the fade's opacity is 1 at the top of the overflowing list and 0 at its end.

### Changed

- **`RecordList` and `Ledger` show the same foot fade while there is more below.** Their scroller carries `.ds-foot-fade`, which shares the shell's rule (sticky pseudo-element, scroll timeline, no DOM or hit-testing change, `--background`, not drawn on paper); a list that fits shows none, and the sticky head and rows are untouched.

### Consumer must change

- Nothing.

## [2026.11.22] - 2026-11-26

Need: the layout gate's judge calls a list or table cut mid-row at the foot of the shell's scroll pane `fix`, because nothing says there is more below (consumer: godswood via master-project, radar-hooves/godswood#985; /property/property-managers at 1728 and 411, /spending/categories-and-rules on a phone). Measured in Chromium 156 (`drive.mjs`, 411 and 1728 wide, light and dark): the fade's opacity is 1 at the top of a long pane and 0 at its end.

### Changed

- **The shell's scroll pane shows a foot fade while there is more below.** A 2.5rem fade to `--background` is pinned to the pane's bottom edge and eases away over the last 2.5rem of scroll; a pane that fits shows none. It is a pseudo-element of `.ds-shell-main` (no DOM, no hit-testing), driven by a scroll timeline, so a browser without scroll-driven animations shows no cue rather than a permanent veil. Not drawn on paper.

### Consumer must change

- Nothing to take it.

## [2026.11.21] - 2026-11-25

Need: two from the operator's look at godswood's Transactions in production, PocketSmith's ledger his exemplar (consumer: godswood, radar-hooves/godswood#958). Grouped by day with no ticks, the ledger's leading gutter held nothing, so the Payee column, its head and every day heading started 48px in from the card's edge and the headings read as "floating randomly to the right"; and an opened row sat 8px from the rows either side, so it was not plain which it belonged to. Measured in the harness at 1440px (`drive.mjs`): by day and by none with no ticks, the head, the rows and the day headings now start 16px inside the card, together; grouped by month with no ticks 48px, and with ticks 64px, as before; an opened row 16px clear of the cards above and below, its edge the accent.

### Changed

- **A `Ledger` gutter with nothing to hold is the card's inset alone.** By day or none, with no `bulkActions`, the leading track is 0.5rem, so with a cell's own padding the first column, the column heads and the day headings start 1rem inside the card, a Card's inner padding. A gutter holding the group chevron (month, week, year) or the tick boxes is unchanged, and so is a phone. Column numbering is unchanged: the gutter is still line 1, so an `editor` placed with `column()` and `template` moves with the columns.
- **An opened `Ledger` row stands apart.** It has 1rem of room above and below (was 0.5rem), counted in the height the window measures, and its edge is the accent (`border-primary`), as PocketSmith marks the row being edited. Its surface, radius and shadow are unchanged.

### Consumer must change

- Nothing to take it. An `editor` that drew its own leading space to clear the 2.5rem gutter (godswood's header line sits 1rem in) now lines up with the columns without it.

## [2026.11.20] - 2026-11-23

Need: three godswood routes the layout gate's judge refused after 2026.11.19 (consumer: godswood via master-project, radar-hooves/godswood#965 slice 1): an empty `RecordList` judged fix for blending into the page, `/settings/integrations` judged fix for ink and grey with no service icons, and a phone's search box stopping short of the row's edge. Judged on the factory's scratch app (google/argon, 3 samples a route, 2550, 1728 and 411 px, godswood's own markup for the empty state, the toolbar and six rows): before, empty list fix x3 (major legibility: no surface or border; major colour-and-icons), six rows fix x3 (major colour-and-icons); after, empty list on a card fix, fix, ship with only the colour-and-icons finding left, the same list with an icon on its `EmptyState` ship x3, six rows with `icon` ship x3.

### Changed

- **An empty `RecordList` sits on a card of its own**, under the head card, whether it draws the default `EmptyState` or the consumer's `empty` snippet; it stood bare on the page ground. The default `EmptyState` takes the list's `icon`.
- **`SettingsRow` takes `icon`**, a mark before the name (a service's glyph, a kind of setting), in the kit's accent tone. A state beside the control is already a `StatusBadge` child, which carries the kit's tone: a row that reads grey has been given `neutral`.
- **`ListToolbar`'s search box grows to the row's end on a phone**, never under 14rem, so the placeholder stays whole. Any `InputGroup` placed in the toolbar's controls does so; an app's `max-sm:flex-1` is no longer needed.

### Consumer must change

- Nothing to take it. An app's own `empty` snippet gets its icon by passing `icon` to its `EmptyState`: the judge still reads a card with no mark as flat. A `SettingsRow` list gains `icon` where each row is a thing with a glyph, and `StatusBadge` `warning` or `info` where a state wants a tone.

## [2026.11.19] - 2026-11-23

Need: a page built on `RecordList` passes the layout gate's judge at 2550, 1728 and 411 px with no `max-w-none` on the page; a settings section of two rows does not draw an empty third column. Consumer: godswood via master-project (RecordList on /admin, /admin/users, /networth/ownership; /settings with two `SettingsRow`s). Judged on the factory's scratch app (google/argon, 3 samples a route): two- and six-column lists, flat and grouped, and profile sections of two, three and six rows; verdicts in the factory CHANGELOG.

### Changed

- **A wide `RecordList` flows its rows into lanes.** The 96rem cap is gone. From 1200px the list cuts its groups (ungrouped, its rows) in order into side-by-side lanes, each with its own head, as many as hold a lane's minimum: 40rem, or 24rem and 9rem a column past the name for a list of many columns, and never a lane of under four rows. A name and one value is three lanes of about 46rem at 2550px and two at 1728px; a list of five value columns keeps one lane until the frame is twice its minimum; a short list, a phone and a narrow list are one lane as before. A group is never split between lanes, so its count and totals stay true; a list read down a lane and then the next, as a newspaper is. Full width left a name and its value 100rem apart and a capped list a band beside it; GitHub and Stripe hold a table to a measure, Linear and Notion run it full width with the gap, and neither read as finished to the judge or the owner.
- **A settings section never has more columns than rows.** The grid's tracks are `auto-fit`, so two rows are two columns across the page and the third track is dropped, where they filled two of three with the rules running on past the last value.
- **`ListToolbar`'s controls stay on the title's line on a phone** when they fit, right-aligned as on a wide list, and drop together to a line of their own only when they do not; 2026.11.18 forced them to a line of their own always.

### Consumer must change

- Nothing to take it. A page that put `max-w-none` on a `RecordList` page to get past the cap may drop it: the cap is gone, and the list is no longer one wide table at 2550px.

## [2026.11.18] - 2026-11-23

Need: a settings page with a short list of rows passes the layout gate's judge at 2550, 1728 and 411 px with no per-app patching. Consumer: godswood via master-project (radar-hooves/godswood#965 slice 1); its /settings/integrations (six `SettingsRow`s in one `Panel`) was judged fix in 9 of 9 samples on the 52rem column. Judged on the factory's scratch app with three shapes of that page (a Panel with icon, title and subtitle; a PageHeader over an untitled Panel; a Panel with title and description), google/argon, 3 samples a route: before fix, fix, fix on each (a width major at 2550 and 1728, and a truncated subtitle at 411); after ship, ship, ship on each. The factory's own /settings (Members) judged ship, ship, ship before and after.

### Changed

- **A section of settings rows fills a wide `panel` page.** From 86rem of frame, a block whose body is `SettingsRow`s takes the frame's width and its rows flow across it, in as many 30rem columns as fit (one at 1440 px, two at 1728, three at 2550), a rule under each row. Narrower, nothing moves: the 52rem measure and one column. GitHub, Linear and Vercel hold a short settings list in a centred column and leave a band; the judge and the owner read the band as empty, and rows are the one thing here that reads the same in columns.
- **`SettingsRow` sits on the panel's own edge.** It lost its `px-4`, so its label shares the Panel title's left edge, and its rule is under it (the Panel's closing rule is dropped for a body of rows). Its control keeps to the right when it wraps below the label on a phone.
- **`PageHeader`'s subtitle wraps** where it ended in an ellipsis at 411 px.
- **`ListToolbar`'s controls start on a line of their own, at the left, on a phone**, so wrapped rows share one left edge instead of a ragged right-aligned stack.

### Consumer must change

- Nothing to take it. A hand-built row list (bordered cards, `space-y-3`) becomes `SettingsRow`s in a `Panel pad={false}` to get the wide layout.

Checked on 2026.11.17 and not changed: the phone breadcrumb ("Settings > Short A" whole at 411 px) and `RecordList`'s edge (heading and cards on `PageLead`'s edge, 16px) are already right. `RecordList` has no row selection; adding it is not small (a leading checkbox column on the grid and the phone rows, a selection bound to the consumer, a bar of actions over the list, group-level select and keyboard) and is left for godswood to file as a need.

## [2026.11.17] - 2026-11-23

Need: the layout gate's judge passes a phone's top bar, a key-figures row and a list's left edge. Consumer: godswood via master-project-4e (radar-hooves/godswood#965). Rendered on the harness at 2550, 1728 and 411 px before and after; the judge itself was not run (see the factory CHANGELOG).

### Changed

- **The phone top bar keeps its trail legible.** At phone widths the breadcrumb trail has a 10rem floor, so a crowded bar wraps its actions to a second row rather than squeezing the trail to "> P" or "Cate…".
- **A `StatCard` status glyph sits beside its label**, as its doc says, not at the far edge of a wide cell (a `KeyFigures` cell at 411 px).
- **A `RecordList` aligns with `PageLead` and `KeyFigures`**: its heading and cards sit on the page's content edge, not 8px inside it, and it stops at 96rem rather than leaving 1,900 px between a row's name and its value at 2550 px (`max-w-none` restores the full width).
- **A grouped `RecordList`'s column heads are labels on a hairline**, not a pill detached above the first group heading.

## [2026.11.16] - 2026-11-23

Need: a page built only from the kit passes the layout gate's judge. Consumer: godswood via master-project-4e. Its /spending/categories-and-rules (PageLead and RecordList only) was judged fix three times ("entirely flat ink-and-grey text with no icons or palette colour"; "'Categories' heading matches the 14px table row text size"), and a tile a row added to answer it was judged a tell ("identical bordered tag-icon tile down the full height"). Its /admin was judged fix on "three oversized, mostly empty stat tiles each carry a tiny decorative user icon", with no kit row for key figures. Judged on the factory's scratch app, kit-only copies of both pages at 2550, 1728 and 411 px, by the gate's own prompt (f4fca20a5936) on google/carbon, sol being at its usage limit: the categories page ship, ship, ship and the key-figures page ship, ship, ship in light, as the gate recorded them; one dark sample each, ship. godswood's own record before (google/argon, 22/11): fix, fix, fix and ship, fix, fix.

### Added

- **`KeyFigures`** (`@poodle64/ui/key-figures`): a page's key figures in one row under its lead, a `StatCard` each, as wide as its figure, a hairline between two and none starting a line, no icon of its own.
- **A group that is a kind carries its mark.** RecordList's `group` (and a grouping's) may return `{ label, icon, tone }`: the kind's icon before its heading, once a group, in the accent's tone, or in a status ink where the kind means one. Groups still key by label.

### Changed

- **A list's headings are on the type scale.** A RecordList's and a Ledger's group heading is a subsection's (`text-body`, semibold, in the foreground ink, 15px), and a list's title (`ListToolbar`) a section's (`text-section`, the display face, 20px), so the title, its groups and its 13px rows never read as one size.
- **A tool page whose last block is a RecordList or a Ledger runs it to the frame's foot**, so the window's edge cuts the rows that wait below. Cut over the frame's 1.75rem band of ground, the judge read the list as clipped with no cue that more follows (a major in 1 of 3 samples in light and 1 of 1 in dark), and a Mac's or a phone's scroll bar shows only while scrolling.
- **A page's lead balances its lines** (`text-wrap: balance`) and holds its icon beside the first, so a two-line lead breaks between phrases.
- **`cn` merges the type scale's keys as sizes.** `text-display`, `text-section`, `text-heading`, `text-body` and `text-stat` read to tailwind-merge as colours, so `cn('text-foreground text-body', …)` dropped the colour.

### Consumer must change

- Nothing to take it. A list of kinds marks them on its groups (`group: (r) => ({ label, icon })`); one tile repeated down every row (RecordList `icon` in a list with no photos) is the look the judge refuses. A page's key figures are `KeyFigures` under its `PageLead`, never Cards in a grid.

## [2026.11.15] - 2026-11-22

Need: the factory's `/settings` reads as designed at 2550, 1728 and 411 px, so every app's layout gate stops judging it `fix`. Consumer: master-project, from the v2026.11.67 fleet sweep (casefile, earworm, wordhoard and portcullis, majors at 2550 and 1728 px). openai/sol, 3 samples, on the factory's own scratch app: before `fix, fix, fix` (a members block held at 832 px in a ~2050 px pane, and no rule under the last member row); after `ship, ship, ship`, the two majors gone at all three widths.

### Changed

- **A `panel` page's block that holds a table takes the frame's width.** The panel measure (`--ds-page-panel`, 52rem) caps prose and forms, as before; a block with a `[data-slot='table']` in it is tabular, and no longer stops at the width a paragraph reads at.
- **A flush `Panel` (`pad={false}`) closes with a rule under its body**, since a table's last row carries none.

## [2026.11.14] - 2026-11-21

Need: a page built from the kit's defaults is not flat and text-based. The operator on eight's /rounds redraw: "very flat and text based … it could use more of the colour palette and more icons to help with the visual acuity and flair" (22:20 21/11/2026). Every state was the same grey-worded dot, a section heading took no icon, and an icon passed to a section or a figure was grey. Consumer: master-project's orchestrator (master-project-bb); every stamped app takes it by version bump.

### Added

- **`StatusIcon`** (`@poodle64/ui/status`): a state's own glyph in its status ink (success a check, warning a triangle, error a cross, info an `i`, neutral a minus, `primary` a circle), so states differ in shape as well as hue. `.ds-status-icon` sizes it at 1.125em; `.ds-ink-primary` joins the status inks.
- **`PageSection` takes `icon`**, a household icon drawn before the heading.
- **`.ds-icon-accent`**: an icon's tone layer in the app's accent, the rail's treatment.

### Changed

- **Status is a glyph and a word.** `StatusBadge`, `StatCard`'s `status` and `StatList`'s item `status` draw the state's `StatusIcon` in place of the dot; `pulse` breathes the glyph. `.ds-dot` stays for `Scorecard`'s row.
- **An icon in the content wears the accent.** `PageSection`'s, `Panel`'s, `StatCard`'s and `PageLead`'s icons take `.ds-icon-accent`; `PageHeader`'s was already accent.

### Consumer must change

- Nothing to take the glyphs. An app that selected `.ds-dot-<status>` inside a chip, card or list (a test, a style) selects `[data-status="<status>"]` or `.ds-status-icon`.

## [2026.11.13] - 2026-11-21

Need: every household app reads to the operator as AI-generated ("our icons are shit", 21/11/2026), because the kit wore shadcn's stock look, the one the AI app builders generate (radar-hooves/app-factory#171). Consumer: eight, relayed by master-project's orchestrator; every stamped app takes it by version bump.

### Added

- **The household icon set, `@poodle64/ui/icons/<name>`**: every Phosphor glyph (MIT) in its duotone weight, one component per glyph, generated at build from `@phosphor-icons/core` (`scripts/generate-icons.mjs`; `src/lib/icons/` is gitignored). Two paths a glyph, an outline over a `.ds-icon-tone` layer that a surface may tint (`--ds-icon-tone`, `--ds-icon-tone-opacity`); `size` (default `1em`), any SVG attribute, `aria-hidden` by default, and a `ds-icon-<name>` class.
- **`ds-icons-from-lucide`**: rewrites an app's `@lucide/svelte/icons/<name>` imports to the household names (`bin/lucide-to-household.json`, every name the estate imported) and drops `strokeWidth` from those tags.
- **`.ds-label`**, the one label style (13px, medium, the muted ink, sentence case), and the `text-heading` type step (1.0625rem) an open section's heading takes.

### Changed

- **Sections are open, never a bordered card each.** `Panel`, `StatList` and `StatCard` draw no border, radius, surface or shadow: a heading over a hairline, and a footer over a hairline. `Card` and `DetailPanel` are a tonal surface with no ring or border. `EmptyState` and `ErrorState` lose their box and the circle behind the icon. `.ds-edge` and `--ds-card-edge` are gone.
- **No small caps.** Every eyebrow, column head, fact caption and rail group name takes `.ds-label` (was `text-2xs tracking-eyebrow uppercase`); `PageHeader` and `PageLead` eyebrows are muted, not the accent.
- **Status is a dot and a word.** `.ds-chip` has no tinted pill: warning and error colour the word as well as the dot, success, info and neutral keep the muted ink.
- **`PageLead`'s answer is the largest type on the page** (`text-display`, was `text-xl`), its subtitle 1rem.
- **Tabs are underlined** (a hairline under the list, the active tab's 2px rule in the accent), not a tinted track with a raised pill.
- **`AppShell` `texture` defaults to `none`**: a plain ground. `grid` stays for an app that names it.
- **The rail's icons carry the accent** in their tone layer; `Badge` and the nav count are a 3px-radius tag, not a pill; `StatCard`'s figure is set in the display face.
- **The kit's own icons are the household set**, and `@lucide/svelte` is no longer a dependency.

### Consumer must change

- An app's own `@lucide/svelte` imports: run `pnpm exec ds-icons-from-lucide src`, check the names it lists as unmapped, then drop `@lucide/svelte`.
- An app relying on `.ds-edge` or the dot grid by default: name `texture="grid"` on `AppShell` to keep the grid; `.ds-edge` has no replacement.

## [2026.11.12] - 2026-11-15

Need: a desktop app installs new versions of itself from its signed releases, built once for every Tauri app (radar-hooves/app-factory#133). Consumer: bragi, from thoth's holistic review.

### Added

- **`@poodle64/ui/updater`**: `startUpdateChecks`, `checkForUpdate`, `downloadAndInstall`, `getUpdaterState` over `tauri-plugin-updater`, lifted from thoth's store. Optional peers `@tauri-apps/api`, `@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`. The download percentage now reads the total from the `Started` event; thoth's read a field `Progress` never carries.

## [2026.11.11] - 2026-11-14

Need: wordhoard's Words page offers three groupings ("Group by letter", "Group by replacement", "None") and the Columns menu printed them over each other and clipped the selected one; godswood's ledger adopts the same menu. Consumer: wordhoard, through master-project's orchestrator (the operator, 14/11/2026).

### Changed

- **The Columns menu's Group by is one choice a row**, as the column ticks above it are, in place of a segmented strip: a label of any length wraps inside the menu and nothing overlaps or clips, at the popover's width and at phone width. The choices are a `radiogroup` named "Group by" (was a toggle group), selected by a tick.

### Added

- A grouping label that starts "Group by" logs a dev-time warning: the heading already says it, so name the grouping ("Letter").

## [2026.11.10] - 2026-11-14

Need: one place in every app where a list is reshaped (its columns, its grouping), lifted from godswood's ledger, whose Columns menu already groups its transactions; wordhoard's Words page groups every word under the replacement it becomes. Consumers: wordhoard and godswood, through master-project's orchestrator (the operator, 14/11/2026).

### Added

- **`RecordList` `groupings`**: the ways the viewer may group the list, `{ key, label, group, order, hint }` (`RecordListGrouping`), offered in the Columns menu's Group by with None after the last, the first the default. The choice is `preferences.group`, emitted with the columns; a stale or foreign key reads as the default. `order: 'label'` lists the groups A to Z, numerals as numbers. In place of `group`, which stays the module's one fixed grouping.

### Changed

- **The Columns menu takes any set of groupings**, the Ledger's periods among them: one menu for the Ledger and the RecordList, the columns to tick, then Group by, then Reset. The RecordList's is named "Columns and grouping" where it offers groupings ("Grouping" on a list without heads). The Ledger's is unchanged.

## [2026.11.9] - 2026-11-08

Need: godswood's commonality step 5 retires its last three local formatters. Consumer: godswood, through master-project's orchestrator (#417).

### Added

- **`minDecimals` / `maxDecimals` on `formatNumber`, `formatCurrency`, `formatPercentage` and `formatRatioAsPercentage`.** `decimals` still means both, so every existing call renders as before. A range trims trailing zeros between the two: `formatNumber(v, { maxDecimals: 8 })` (a crypto or securities quantity), `formatCurrency(v, { minDecimals: 2, maxDecimals: 4 })` (a unit price), `formatRatioAsPercentage(0.5, { maxDecimals: 2 })` is `50%`. An omitted `minDecimals` is `decimals` if set, else 0 (2 for money, which keeps cents). `DecimalRange` is exported.

## [2026.11.8] - 2026-11-07

Consumer: library (front-end lane), via master-project's orchestrator.

### Fixed

- **`<SchemaForm>` runs under `script-src 'self'` (no `unsafe-eval`).** Rule conditions and `validate` went through Ajv, which compiles every schema with `new Function`; the browser refused it and the form threw. Both now use `@cfworker/json-schema`, which interprets the schema. Ajv's build-time standalone mode cannot serve a schema the server sends at runtime. Same messages (`Required`, then the keyword's own text, now cfworker's wording rather than Ajv's). `@jsonforms/core` stays, headless, for scope resolution and rule logic.

### Added

- Dependency `@cfworker/json-schema`.

## [2026.11.7] - 2026-11-06

Consumer: master-project orchestrator, app-factory#100.

### Changed

- **`Alert.id` is a string**: the factory's alerts carry a UUID v7 key.

## [2026.11.6] - 2026-11-03

Consumer: the operator (master-project#432, app-factory#37, #38).

### Fixed

- **AppShell prints without chrome**: `@media print` hides the rail, top bar and skip link, unclips the shell and its scroller and clears the ground.
- **The search `kbd` takes the shell's chrome tokens**, not `bg-background`.

## [2026.11.5] - 2026-11-03

Consumer: caspo (master-project#443).

### Changed

- **`brandWordmark` is drawn as a mask filled with the rail's ink**, not as an image, so a one-colour wordmark reads on the pale rail in light theme as well as the dark. The day/night toggle stays on every rail.

### Added

- **`PageLead` `icon`**, an optional snippet drawn beside the lead (a record type's mark).

## [2026.11.4] - 2026-11-03

Consumer: caspo (master-project#443, the one shell's caspo round). 2026.11.3 was published before these landed, so they ship here.

### Added

- **`AppShell` `brandWordmark`**, a wordmark image drawn in place of `brandTitle`'s text; `ShellData` `brand.wordmark`, `ShellAccountLink.entitlement`, and `ShellData.paletteGroups` (`PaletteGroup`, `PaletteItem`, `resolvePaletteGroups`).
- **`CommandPalette` `groups`**, extra groups beneath the nav's; a nav child is listed as "Section · page".

## [2026.11.3] - 2026-11-03

Consumer: every stamped app (master-project#443, the one shell's second round).

### Added

- **`PageLead`** (`@poodle64/ui/page-lead`): a page's answer-led lead under the rail's title, an `h2` with `eyebrow`, `subtitle` and `meta`. Its actions go to `ShellActions`.
- **`BarAction.disabled`**, for a bar action that is shown and not usable (a refresh in flight).

## [2026.11.2] - 2026-11-03

Consumer: the operator, whose ruling of 03/11/2026 (master-project#443): the factory owns the top rail, the sidebar and the page types; apps declare data.

### Changed

- **The bar runs to the ruling.** Breadcrumbs on the left (`Breadcrumbs`, from the rail's row and its section, then `title`, or the route's `breadcrumbs`; the last crumb names the page), then the page's controls, then from the far right the account, the day/night toggle, the alerts (`actions`), the report button and a small search. **`searchPlacement` is gone**: the search is one small button in the right-hand group, never a bar across the page.
- **The sidebar's toggle sits on the sidebar's top**, in its head beside the brand (stacked under the mark when collapsed or peeking), no longer at its foot. `data-testid="ds-rail-collapse"` is unchanged; the foot remains only for the phone drawer's report row.
- **No page draws a title.** The shell renders one visually hidden `<h1>` (the last crumb) in the bar; the page body carries none.
- **`bare` is a fourth page type**: no rail, no bar, the route owns the window (a deck, a workshop, a print view). Added for caspo's immersive surfaces; nothing else should pick it.
- `ShellData` (and `resolveNav`, `navTrail`) in `@poodle64/ui/app-shell`: what an app declares, read by the factory's frame.

### Consumer must change

- Drop `searchPlacement` from any `<AppShell>`. A route whose own markup writes a title now has two headings: delete the route's.
- `ds-shell-location` now holds the breadcrumbs (`ds-shell-title` is the `<nav>`); a test reading the bar's text reads the trail.

## [2026.11.1] - 2026-11-02

Consumer: the whole app fleet (the weekly major-upgrade lane, app-factory#27).

### Changed

- **`sveltekit-superforms` 3 is accepted** (`^2.30.0 || ^3.0.0`), tested on 3.1, with `formsnap` 2.1 (its peer now names 3). The unit runner stubs `$app/state`, which superforms 3 imports in place of `$app/stores`. Build and dev tooling moves to Vitest 5, jsdom 30 and `@types/node` 24; nothing a consumer imports changed.

## [2026.10.33] - 2026-10-31

Consumer: caspo. A References list of raw citation links and a wide table pushed a document page 129px sideways at 360px, though `.ds-prose table` already scrolled in its own box.

### Fixed

- **A document in `DocumentReader` no longer scrolls the page sideways at phone width.** The shell's content column is a flex item whose automatic minimum size follows its content, so a table's natural width or an unbroken URL dragged it wide. `.ds-prose table` and `.ds-prose pre` take `contain: inline-size`, and at 767px and under `.ds-prose` takes `overflow-wrap: anywhere` (cells keep `normal`, so a table scrolls rather than breaking mid-word). Scoped to the phone: the desktop measure does not move. An app drops its own copy of these rules.

## [2026.10.32] - 2026-10-30

Consumer: caspo (the operator's walk of the app, 30/10/2026: the collapse button "is on the top rail instead of the sidebar").

### Changed

- **`AppShell`'s collapse toggle sits in the rail's foot, not the top bar.** Same `ds-rail-collapse` control, `aria-pressed`, `[` shortcut and `collapsed` binding; it is a rail row now ("Collapse" / "Expand", icon alone on the slim rail), and the bar's leading separator (`ds-rail-collapse-separator`) is gone. The phone's drawer has none, as before. Grafana's docked menu and LiteLLM's sidebar put theirs on the rail for the same reason. `harness/drive.mjs` measures it inside the rail, at its foot, centred on the slim rail.

## [2026.10.31] - 2026-10-30

Consumer: caspo. The operator ruled the report trigger is "a bug report or feedback button" drawn with the standard picture (30/10/2026).

### Changed

- **`AppShell`'s report trigger is the Lucide `bug`** in the bar (`ds-shell-report`) and the phone drawer's foot row (`ds-shell-drawer-report`), replacing `MessageSquarePlus`, which beside a chat reads as "new conversation". The label stays "Report a problem". `harness/drive.mjs` asserts the glyph in both places.

## [2026.10.30] - 2026-10-29

Consumer: caspo (radar-hooves/caspo#188, phone-first polish). A colleague walk at 390 wide with a coarse pointer measured the bar's Menu button at 36px, Account at 34px, the brand link at 40px and the drawer rows at 36px, under the household's 44px touch floor.

### Fixed

- **Every control in the shell's bar and drawer is at least 44px under a coarse pointer.** The Menu, theme, search, report, collapse and drawer-close buttons, the `AppIdentity` Account button and the brand link take `pointer-coarse:size-11` or `min-h-11 min-w-11`; `.ds-nav-item` rows and `.ds-nav-disclosure` chevrons grow to 2.75rem inside `@media (pointer: coarse)`. A fine pointer keeps today's density. `harness/drive.mjs` measures the rendered boxes at 390 with `hasTouch`, and asserts the context answers `(pointer: coarse)`; it fails on the previous build with every one of those controls named.

## [2026.10.29] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: text that is cut off for no reason). On a 390px phone the bar read "Security › Overv…" and, on /brand, "B…", because the page's own bar actions took the room.

### Added

- **`ShellActions`** registers a page's status and actions in the bar (`actions={[{ label, icon, href?, download?, onclick?, primary?, detail? }]}`, type `BarAction`). From `sm` each is a labelled button; below it they fold into one "More actions" (`⋯`) menu with each action's icon and name, and the status stands down. Where an app drew these from its own `actions` snippet, register them here instead.
- **`shortLocation(nav, path, fallback)`**, the phone bar's one name.

### Changed

- **The phone bar shows one name.** Below `sm` the title is the page's own name, not "Section › Page"; a child whose `href` is its section's (an "Overview") reads as the section ("Security"). Desktop keeps the trail. The title (`data-testid="ds-shell-title"`) takes the row's remaining width.

## [2026.10.28] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: text that breaks or cuts for no reason). In CASPO's rail, "Intelligence" and "Strategy paper" read "Intelligen…" and "Strategy …": the label, a text chip and the submenu chevron did not fit 15.5rem.

### Added

- **`NavItem.badge` takes an icon form**, `{ icon: Component, label: string }` (`NavBadge`): a compact pill holding only the icon (12px, muted), `label` as its tooltip and accessible name. The string and number forms are unchanged. Use the icon form whenever a label could collide with its badge, a tag with words in it or any row that also has `children`.

### Fixed

- **A rail label never truncates.** It is `.ds-nav-label`: it wraps (and breaks a word wider than the rail) instead of ending in an ellipsis, and the badge and chevron keep their size, so a text chip that does not fit costs the label a line, not its letters. A real-engine check (`harness/drive.mjs`, `?surface=badges`) renders "Strategy paper" with a badge and a chevron at 15.5rem and asserts `scrollWidth <= clientWidth`.

## [2026.10.27] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: "the app factory is the right place to own this, and that way, each app, like CASPO, doesn't need to think about what it needs to do on the page, it just chooses the page type that it wants"). Page width and placement had been set in five competing places, and every fix to one broke another: Settings centred 168px off its rail, Security's aside pinned to the far edge past a 540px void, the Library scrolling the page by 40px.

### Added

- **Page types.** `AppShell` takes `pageType`: `reading` (the default), `panel` or `tool`, and lays the page out itself. `reading` is one 44rem column, centred, with the page's aside beside it (20rem, a 3rem gap), the pair centred, the aside following the column below 66rem of content region and sticky beside it above; every block in the column ends at its one right edge. `panel` is a pane flush against the rail, as wide as the rail (folded, as narrow as it), and the content beside it left-aligned, each block at 52rem, or filling the frame (`fill`). `tool` is the whole frame and the page never scrolls: its blocks keep their own height, its fill (a block marked `data-fill`, which a `Panel` with `scroll` now sets, or the `PageContainer` holding one) takes the rest of the frame's height exactly, never under 24rem, and scrolls inside itself, and a page taller than the frame scrolls in the frame; its aside is a column at the frame's right edge behind a rule. Gutters are one scale for every type (1, 2, 3rem by content region). Every width is a `--ds-page-*` custom property. The frame is `.ds-page[data-page]` inside the content region, a `ds-page` container. The design is Gemini's (google/pro), from caspo's pages at 1673 and 390px; where it differs, `README.md` §Page types says why.
- **`PagePane`** (`@poodle64/ui/app-shell`): registers a panel page's pane. `label`, `icon`, `body` (taking the column's state: `mode`, `fold`, `unfold`, `close`), `foot` (pinned; an empty one draws nothing), `folded` (given, the pane folds), `remember` (the fold's localStorage key), `location` (the bar's name when the rail has none) and `fill`; `column` binds whether it is drawn as a column. Below 64rem of window the shell opens it as a sheet from a bar button (`ds-page-pane-open`); the column is `ds-page-pane`.
- **`PageAside`** (`@poodle64/ui/app-shell`): registers the page's aside, `label`, `description`, `icon`, and `children` or `body(state)`. A reading page's stands beside the column or after it; a tool or panel page's is a column from 80rem of window and a sheet from a bar button (`ds-page-aside-open`) below it. Both render in place outside a shell.
- **`AppShell`'s `title`**: the bar's name for a page the rail has no row for, after the pane's `location`.
- `PAGE_TYPES`, `PageType`, `PageColumnState`, `PagePaneRegistration`, `PageAsideRegistration` from `@poodle64/ui/app-shell`.

### Changed

- **`SettingsShell` is a panel page's pane.** Its sections are a `PagePane` (AppNav, as before), the section is the page beside it, and the bar reads "Settings › Account" (`title`, default `Settings`). Below 64rem of window the sections open as a sheet from the bar instead of stacking above the content. It renders no element of its own: `class`, `ref` and rest props are gone. Its route declares `pageType: 'panel'`.
- **`ContextColumn` is the page's aside.** It registers through `PageAside`, so the page type places it: no hidden-below-xl column, no floating opener, no dialogue. On a tool or panel page it is a column at the frame's right edge, and below 80rem of window a sheet from the bar headed by its name and the record's subtitle or the stat card's info; on a reading page it stands beside the column, and follows it below 66rem of content region. Its `documentPane` takes the item's place and never stands beside it as a third pane. `class`, `ref` and rest props are gone.
- **`DocumentReader` in a shell puts its contents list and `aside` in the page's aside**, folding the list into the disclosure above the body wherever the aside is not beside the column; outside a shell it lays them out itself as before. Its body has no measure of its own: the column is the measure.
- `PageSection`'s and `CollectionDetail`'s descriptions and `ContentSkeleton`'s prose mark themselves `data-prose`, capped at the reading measure only in a frame wider than it.

### Removed

- **`AppShell`'s `measure`, `padded` and `mainClass`**, `ShellMeasure`, `SHELL_MEASURES`, `CONTENT_PADDING`, `.ds-shell-measure`, `.ds-measure` with `data-measure`, the `--ds-shell-measure-*` properties, `.ds-settings` / `.ds-settings-pane` and `--ds-float-reserve`.
- **`ListShell`**: a second column beside the rail is a `PagePane`.
- **`ShellActions`** (unreleased): the shell draws the opener of a page's pane or aside itself.

Migration: pass `pageType={page.data.pageType}` and `title={page.data.title}` to `AppShell` in place of `measure` and `padded`; each route returns `pageType` from its load (`reading` needs nothing); delete every page-level `mx-auto`, `max-w-*`, page padding and negative margin, and every `.ds-measure`; give the settings route group `pageType: 'panel'`; move a hand-placed right-hand column into `PageAside`, and a `ListShell` into `PagePane`; a test that found `ContextColumn`'s floating "Open …" button clicks `ds-page-aside-open`.

## [2026.10.26] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026, from a page-by-page map of the UI: "You don't need to have six places to achieve the same thing"). One standard for every app.

### Changed

- **The bar's title is "Section › Page"** wherever the current route is a child of a nav item with `children` ("Securities › Trading", not a bare "Trading"); a top-level page keeps its one name. It shows on a phone too, leading the first row, truncated. `activeNavLabel` is `activeNavTitle` (same arguments, the joined title; `TITLE_SEPARATOR` is exported from `types`). A page's `ShellControls` keep the row below on a phone, `ds-shell-controls` marks them, and `ds-shell-location` still wraps the title and the controls.
- **Settings has one home, the account menu.** `AppIdentity`'s `onAccountSettings` item reads "Settings" (was "Account settings") and renders only when wired. Sign out lives there only.
- **Feedback has one home, the bar.** `ReportWidget` draws no floating trigger: it registers how to open its dialogue and `AppShell` draws the trigger, an icon button in the bar's right group from md (`ds-shell-report`, before the consumer's `actions`, the theme toggle and the account menu) and a row at the foot of the phone drawer (`ds-shell-drawer-report`). The widget's props, POST and test ids (`feedback-done`, `feedback-error`, `feedback-id`) are unchanged; the trigger keeps its name, "Report a problem". An app mounts the widget beside the shell as before and wires nothing else.
- **`ContextColumn`'s opener owns its own room.** The padded content ends with `--ds-float-reserve`, which `ContextColumn` declares below xl, in place of the widget's `--ds-report-reserve`; the opener sits at `right-4`. `--ds-report-clearance` still lifts it.

### Removed

- **`AppShell`'s `settingsHref` and `settingsLabel`, and the rail-foot Settings row.** An app that passed them drops them and wires `onAccountSettings` on its `AppIdentity`.
- **The floating report button and `--ds-report-reserve` / `--ds-report-beside`.** Nothing of the shell floats over a page.

## [2026.10.25] - 2026-10-24

Consumer: caspo (the operator, 24/10/2026: the rail's toggle sat on its own row under the wordmark, "not a canonical location").

### Changed

- **`AppShell`'s collapse toggle moves to the leading edge of the top bar**, before the page's title, with a thin separator after it: where the shadcn sidebar blocks put `Sidebar.Trigger`. The rail's header now holds the brand alone, centred on the slim rail and aligned on the open one. Unchanged: md and up only (the phone drawer keeps its own trigger), the `aria-label`, `aria-pressed`, `title`, the `[` shortcut, `data-testid="ds-rail-collapse"` and the `PanelLeftOpen`/`PanelLeftClose` icons. A new `ds-rail-collapse-separator` test id marks the separator. Collapsing from the bar no longer leaves the peek suppressed: it ends when the pointer comes onto the rail, as before it ended when the pointer left. An app's test that looked for the toggle inside `.ds-shell-rail` looks in the bar.

## [2026.10.24] - 2026-10-23

Consumer: caspo (a lead, a paragraph and an intro in one column ended at three right edges).

### Changed

- **The `prose` measure is `40rem`, not `72ch`.** `ch` resolves against each element's own font size, so under `.ds-measure` blocks of 20, 16 and 14px stopped at 982, 770 and 674px on a 1673px page. `--ds-shell-measure-prose` is now root-relative: every block in a column ends at one edge, about 70 characters of body text (69 in the padded shell box, measured). At a 16px body the width is within 5% of the old one. `AppShell` `measure="prose"`, `.ds-measure[data-measure="prose"]` and `DocumentReader` follow the property; `CollectionDetail`'s description moves from `max-w-prose` (65ch, the same flaw) to `.ds-measure`. An app that retuned the property in `ch` keeps its value; an app's own `--measure-prose` or `max-w-prose` for this purpose can go.

## [2026.10.23] - 2026-10-23

Consumer: godswood, radar-hooves/godswood#889 (its F2 review, measured at 390 and 3360 px).

### Fixed

- **Text wraps where it was cut to an ellipsis.** `ListToolbar`, crowded, drops its controls together to a line of their own, still at the end (one `data-slot="list-toolbar-controls"` group), then the count under the title, then wraps the title; `Panel` `subtitle` wraps; a `Ledger` payee wraps to a second line beside its Review chip, which keeps its width, and only a payee longer than two lines still ends in an ellipsis (`line-clamp-2`). Every bar and row here has a minimum height, never a fixed one, and no fleet call site holds one to a fixed height.
- **On a phone, the context opener and the report button no longer overlap.** The bottom-right corner is `ReportWidget`'s; it publishes `--ds-report-beside` and `ContextColumn`'s opener sits beside its trigger, on its line and lifted with it by `--ds-report-clearance`, so neither covers the other and both stay in the band the shell reserves at the content's end: a list scrolled to its end clears both. Without a widget the opener keeps the corner.
- **The context dialogue names itself once.** Below xl, where `ContextColumn`'s dialogue is titled with its body's own name, the body leaves its heading to the dialogue: `StatList` gains `bare` (no header) and its `info` moves beside the dialogue's title, through `AppDialog`'s new `info`; a record item's panel header and close go, its subtitle moving to the dialogue. A column named otherwise (`ariaLabel`) keeps its body's heading. Without an `ariaLabel` the `<aside>` landmark takes the same name.
- **An info tip opens by hover or a keyboard's focus, never by focus a script moves** (`InfoTip` sets bits-ui's `ignoreNonKeyboardFocus`), so a dialogue whose first control is a tip opens with it shut.
- **A page strip with more tabs than room says so.** `RecordSwitcher`'s tab strip scrolls the open page into view, fades the edge that has more beyond it (`data-more-before` / `data-more-after`), and the fade follows the scroll and the tabs' own width.

Consumer: caspo, caspo-67.

### Added

- **`AppIdentity` `themeToggle`** (default true): false hides "Switch theme" for a dark-only app.
- **`fetch` on `SettingsPage`, `ReportWidget` and `AlertBell`**: the app's own request function, so a client that stamps every call (a workspace, View as colleague) reaches these too.
- **`validate` on `SchemaForm`** (default false): the browser compiles nothing with Ajv, as a page under a Content-Security-Policy without `'unsafe-eval'` (every factory app's) requires; the server's refusal is the toast. Pass `true` on a host without that policy.

## [2026.10.22] - 2026-10-19

Consumer: caspo, radar-hooves/caspo#177.

### Fixed

- **A collapsed rail's peek moves no row.** 2026.10.21's peek pulled every nav row about 50px up under the pointer (the peeked brand row lost its stacked collapse toggle), so a click landed on the row below the one aimed at. The brand row keeps its column while collapsed, `AppNav` takes `peek` and keeps the collapsed structure (a rule for a heading, no child rows) with the labels drawn, each row's icon stays where the slim rail put it, and every `.ds-nav-item` is one height (`min-height: 2.25rem`, so a collapsed rail is 2px a row taller).

### Added

- **`CommandPalette` `lead`**: rows above the nav group, left ungrouped so they stay first while the filter sorts; an "Ask: <query>" row then leads whether or not the text also matches a destination, and the palette draws no "No results." line over it.
- **The accent as text reads `--ds-color-primary-ink`**: `text-primary` (registered as `--text-color-primary`), `.ds-prose a` and `.ds-chip-primary` read `var(--ds-color-primary-ink, var(--ds-color-primary))`. Unset it is the accent; an app whose accent fails 4.5:1 as text sets it once, per mode, and every fill keeps the accent.

## [2026.10.21] - 2026-10-19

### Added

- **A collapsed rail peeks** (consumer: caspo, radar-hooves/caspo#177): while a mouse or pen rests on it (after 120ms), or keyboard focus is inside it, the rail widens over the page to show labels, and slims again when either leaves. The page does not reflow: the rail keeps its slim slot and the width overlays. No prop: every collapsible shell does it, as one shape. Never on touch, and below md the drawer is untouched. `collapsed` is not changed by a peek, so what an app persists is still the user's pin, the toggle on the brand row; collapsing from under the pointer waits for it to leave before peeking. `prefers-reduced-motion` stills the width change.
- **`CommandPalette` `query`** (consumer: caspo, radar-hooves/caspo#177): bindable text the user has typed, cleared when the palette closes. An app renders its own row from it ("Ask the agent: …", "Search everything for …") as a `Command.Item` with `forceMount`, so the palette's filter does not hide it.

## [2026.10.20] - 2026-10-19

### Added

- **Ledger reads dates the household way and can drop its group totals** (consumer: godswood, radar-hooves/godswood#874): `dateFormat="numeric"` writes "30/06/2026" (wide) and "30/06" (narrow) in rows, statement lines, the row label and day and week group heads; the default `"short"` is unchanged ("30 Jun 2026"). `groupTotals={false}` omits each group's net and its in and out, for a list of `conversion` rows (debts, transfers) whose net would read $0.00. `ledgerDate` and `periodLabel` take the same format as a last argument.

## [2026.10.19] - 2026-10-19

### Added

- **GraphCanvas joins the dots** (consumer: caspo, master-project#380): `path` (node ids in order) lights that path's nodes and edges, labels its verbs and dims the rest; `GraphEdge.style: 'dashed'` draws a weaker link, such as an uncited claim, dashed; a **Nodes** disclosure lists every visible node as Tab-reachable buttons synced with the selection, and the canvas's label names the path for a screen reader. Edge labels already existed (shown around a focused node); they now also show on the path. `harness/graph.mjs` gains a route suite with an axe pass (`axe-core` dev dependency).

## [2026.10.18] - 2026-10-18

Need: caspo, the public entrance that goes before colleagues, from its fleet-shell survey (caspo `03ab580a`, radar-hooves/master-project#380). One pattern per problem: what caspo, godswood and eight each hand-rolled for a page.

### Added

- **`Breadcrumbs`** (`@poodle64/ui/breadcrumbs`): the trail as `items` of `{ label, href? }`, a `<nav aria-label="Breadcrumb">` (none of the three hand-written copies named it), chevrons, and each step truncating rather than wrapping. A step with `href` is a way back; the last without one is `aria-current="page"`.
- **`PageContainer`**: a route's page at one rhythm, 1.5rem between header, sections and panels, filling the content box. It replaces per-page wrappers (`space-y-6` to `gap-10` in one app, a local `PageContainer` with 56 uses in another).
- **`PageSection`** and the `text-section` step (1.25rem): a section's heading at `level` 2 (display face) or 3 (body face at a Panel title's size), with `description`, `count` and `actions`, and its content at one distance below. It has no uppercase-kicker form. The README states the type scale by role.
- **`ContentSkeleton`**: a region loading, shaped like what replaces it: `rows` (a RecordList row), `tiles` (a StatCard) or `prose`. The page draws its header for real. A whole page still waiting on everything is `LoadingState`, as `sveltekit-ui-patterns.md` §Loading has it.
- **`Sheet`** (`@poodle64/ui/sheet`): shadcn's sheet on the kit's dialogue, plus `Sheet.Body` for the scrolling middle. It is a panel over the page, never a second navigation column, and it portals into an element's shadow root through `<Overlays>`.
- **`DocumentReader`**: a document to read. It holds PageHeader, the body in `.ds-prose` at the reading measure (`html` the app sanitised, or `children`), and a contents list built from the body's `h2`/`h3`. Headings get ids from their text when they have none. The list stands beside the body from 64rem of reader (a container query) and folds into a disclosure narrower. A contents link scrolls and moves focus without the URL fragment, so it works inside a shadow root. `aside`, `footer`, `loading` (header kept, body as a `prose` skeleton) and `error` round it out.

### Changed

- **PageHeader's `breadcrumbs` takes the trail's items** (`breadcrumbs={[{ label: 'Library', href: '/library' }, { label: name }]}`). A snippet still renders as before. The root carries `data-slot="page-header"`.
- **`Skeleton` holds still under `prefers-reduced-motion`.**

### Fixed

- **AppIdentity no longer throws on a repeated entitlement.** It keyed its chips on the name, and the identity provider repeats a name once per binding that grants it, so the `each_key_duplicate` it threw stopped one app's account menu from opening. It lists each name once.
- **`texture.ts` names `grid` as the default**, which it has been since 2026.8.8.

## [2026.10.17] - 2026-10-18

Need: caspo, its OSINT rebuild (radar-hooves/master-project#380). Godswood's tapestry graph is where it was learned.

### Added

- **`GraphCanvas`** (`@poodle64/ui/graph-canvas`): a live force-directed graph of entities and relations on one canvas, d3-force for the layout. Pan, wheel and pinch zoom, drag a node, find, a legend that filters by kind, hover or select to light a neighbourhood, Focus to frame it, and a card listing the connections by relation. Colours resolve against the component's own element, so it themes the same in a page and in an element's shadow root. `nodes`, `edges`, `kinds`, bindable `selected` and `hiddenKinds`, `directed`, `onselect`, `onactivate`, a `detail` snippet; `fit()`, `focus(id)`, `locate(id)`, `relayout()`.

||||||| parent of c8f4de4e (test(ui): the page kit's behaviour in jsdom, its stories and geometry in the harness; the trail gives way only for want of room, the contents disclosure is a surface (consumer: caspo, master-project#380))
## [2026.10.16] - 2026-10-18

Need: casefile, through the elements capability (radar-hooves/master-project#380).

### Fixed

- **A consumer's Tailwind build no longer warns `Unexpected token Ident("…")` on `max-width: var(…)`.** AppShell's source carried the class name of an arbitrary max-width utility in a comment, Tailwind scans comments, and it compiled the placeholder it found there into a rule no browser reads. The comment names the thing in words.

## [2026.10.15] - 2026-10-15

Need: bragi (radar-hooves/bragi-archive#243), 15/10/2026.

### Fixed

- **SettingsRow's control cell no longer overflows a narrow card.** It was `flex-none` with no cap, so a text input, a URL field, or a Disconnect button beside a badge pushed past the card at 900px and 130% zoom. The cell is now `min-w-0 max-w-full` and wraps its children, and each child is held to `max-w-full`: the cell drops under the label when it does not fit, then wraps or shrinks within the row. Wide widths are unchanged.

## [2026.10.14] - 2026-10-15

Need: bragi, 15/10/2026.

### Added

- **Alert `variant="warning"`**: the status-warning token as border, tint and icon, in light and dark; body text keeps the card ink for contrast.

## [2026.10.13] - 2026-10-15

A single-route app can drive the settings list by state, and a setting is one row. Need: bragi (and thoth), via the master-project orchestrator, 15/10/2026.

### Added

- **SettingsShell `selected` + `onSelect`.** Pass sections as `{ id, label, icon?, badge? }` (groups as before), the current `id` and a callback; rows render as buttons (`aria-current="true"` on the current one) and nothing is navigated to. `currentPath` and routed `NavItem` sections are unchanged. AppNav takes the same pair for its own use.
- **SettingsRow**: `label`, `description?`, `controlId?`, the control as children. Padding, gap, rule and alignment are the package's; use it in `<Panel pad={false}>`.

## [2026.10.12] - 2026-10-12

An app whose palette clears 4.5:1 clears it in the primitives, and sets its display face once. Need: caspo (the CASPO app session), 12/10/2026.

### Changed

- **StatList paints a muted value in `text-muted-foreground`, not at 60% of it.** The extra dimming measured 3.1:1 on caspo's dark ground; a zero is still text.
- **`.ds-nav-heading` is `--ds-nav-ink-muted` itself, not 70% of it** (3.3:1 on caspo's light rail). An app that overrode the rule to the same colour deletes its override.

### Added

- **`--ds-font-display-transform` and `--ds-font-display-tracking`: how the display face is set.** An app says it once in its palette (`--ds-font-display-transform: uppercase`) and every place the package sets the display face follows: `.font-display`, the titles of AppDialog, AppShell, ListShell and PageHeader (whose tracking now reads the token, defaulting to the `-0.025em` / `-0.02em` they had), and `.ds-prose` headings. Unset, each is `inherit` and nothing moves. An app that hung `text-transform` on `.font-display` in its own app.css deletes it.

## [2026.10.11] - 2026-10-08

### Changed

- **A record's switcher and all its pages fit the bar on a phone.** Below `sm`, when a page registers `ShellControls`, the bar's second row drops the shell's `location` label and RecordSwitcher's "/" (the board draws the switcher and tabs alone), and RecordSwitcher's tabs scroll sideways inside the row, so every page is reachable at 390 px. From `sm` up nothing moves.
- **PageCanvas (so DocumentPane) uses plain words**: "1 of 9" for the page, "Fit" for the zoom while the page is fitted (zoom 1) and a percentage once it is not. Anything matching the text "1 / 9" or "100%" must change. Asked for by godswood, via the master-project orchestrator.

## [2026.10.10] - 2026-10-08

### Changed

- **`ListColumn.cell` now gets the column as well as the row**: `Snippet<[R, ListColumn<R>]>`, in both the Ledger and the RecordList. One markup snippet can serve columns built at runtime (per year, per deduction), telling them apart by `column.key`, and it follows the row when its figures change. A `createRawSnippet` cell draws once at mount and stays stale (Svelte calls its `render` once; only `setup` reacts), so a runtime column uses the markup form. Existing one-argument cells are unchanged. Asked for by godswood, via the master-project orchestrator.

## [2026.10.9] - 2026-10-08

### Added

- **`ResizeHandle`** (`@poodle64/ui/resize-handle`): the rail's drag edge for an app whose sidebar is its own element (Bragi). Last child of a positioned panel; `bind:width` (px, `null` = the panel's default) and `bind:dragging`, `min`/`max` (200/420), `minContent` (480: the ceiling is the row width minus this, so the content beside the panel never breaks), `step`, `snap` + `onsnap`, `storageKey` (localStorage, try/catch; omit it to store nothing), `label`. A focusable `role="separator"` with `aria-valuenow/min/max`; arrows nudge, Home or double-click resets, End takes the maximum. Asked for by Bragi, via the master-project orchestrator.

### Changed

- AppShell's rail uses `ResizeHandle` instead of its own copy (same behaviour and storage key), is capped at half its row, and its ceiling now follows the content beside it.

## [2026.10.8] - 2026-10-08

### Added

- `LedgerColumn.actions`: a snippet of controls drawn after the column's value in every row, the ledger's own title, date, amount and balance cells included (on a phone, the title's). Controls take the click, not the row. For per-value filter actions such as a payee's "Show only / Hide". Asked for by godswood, via the master-project orchestrator.

### Tests

- `RecordList` cells are held to follow their row: replaced rows, in-place changes, grouped, sorted, every layout. The stale cell godswood met was not reproduced here (a cell reads its row through the keyed each and redraws), so no change was made to the list.

## [2026.10.7] - 2026-10-08

### Added

- `About` (`@poodle64/ui/about`): shared version, brand, project links and explicitly selected non-sensitive diagnostics, composed from Panel and FactGrid. Clipboard failures are visible; desktop hosts can pass their clipboard API directly through `writeClipboard`.

### Changed

- `Toaster` defaults to top-right, closeable, neutral notifications with token colours and scalable fonts. Titles and descriptions preserve line breaks and wrap unbroken diagnostic text; oversized content scrolls within the viewport. Call sites keep using `toast.*` directly from `svelte-sonner`.

## [2026.10.6] - 2026-10-08

### Fixed

- **`RecordList` and `Ledger` keep their desktop layout beside a ContextColumn
  at laptop widths.** A list went to its phone layout below 600px of its own
  width, and a 1280px window with the rail open and the 360px ContextColumn
  standing leaves the list 588px. The phone layout now starts below 480px
  (`PHONE_BELOW`, with `listLayout`, in `ledger/look.ts`), so only a phone's
  list takes it. Reported by godswood, via the master-project orchestrator
  (app-factory#35); an app needs no breakpoint of its own.

## [2026.10.5] - 2026-10-08

### Added

- **`ListToolbar`** (`@poodle64/ui/list-toolbar`): the bar above a list, on
  the page ground. Title (a heading) and count, the list's own controls, icon
  actions each named by its tooltip (`tools`), and one labelled action
  (`action`), each a button or, with `href`, a link. A crowded bar drops the
  count before it ends the title in an ellipsis. The Ledger draws its bar with
  it, so `Ledger` takes `tools` and `action` too, and its title is now a
  heading (`h2`) that ends in an ellipsis when crowded.
- **`RecordList`** (`@poodle64/ui/record-list`): the ledger's look for a list
  that is not money (properties, managers, tools, a P&L's lines), drawn from
  the ledger's own classes (`ledger/look.ts`) so the two cannot drift. A row is
  its thumbnail (`image`, the row's `icon`, or the list's `icon` as a quiet tile), its
  title and a second line of `flags` and `note`, then the module's columns.
  Groups by `group` in the order their rows come, each label on the ground with
  its count and each column's `total`; `totalLabel` adds a total card. Sorts
  inside its groups, largest first and words from A. Rows link (`href`) or
  open a detail (`onOpen`, `open` marking the row). `head={false}` drops the
  head card and the Columns menu.
- **`RecordSwitcher`** (`@poodle64/ui/record-switcher`): the open record's
  whole name as the top bar's control, raised, its chevron inside, after a
  "/". Its menu searches, lists each group under its heading with thumbnails,
  opens on the open record and ends on `all`; `pages` are the record's tabs.
  It goes inside `ShellControls`, beside whatever else the page sets there.
- **`DocumentPane`** (`@poodle64/ui/document-pane`): one document, titled and
  closable, its page fitted with paging and zoom (`PageCanvas` in a `Panel`).
  `pages` takes one image URL a page, or `page` with `pageCount` draws them;
  a page that fails to load says so. Another document swapped in opens on its
  first page.
- **`ContextColumn`'s record form**: `title`, `subtitle`, `onClose` and
  `children` hold the one item a record page opened, as tall as what it holds
  and then scrolling inside itself; `documentPane` takes the column's place,
  and stands beside it as a third pane once the page's row is 1250px wide (a
  1600px screen with the rail open). The row decides, never the screen.
- **`Panel`'s `scroll`**: the body scrolls inside the card under a header that
  stays.
- **`ListColumn`** (from `@poodle64/ui/ledger`): the column shape the Ledger
  and the RecordList share. `on: 'wide'` ticks a column only on a wide list,
  so extra width shows more columns; the Ledger honours it too.

Need: radar-hooves/godswood (session godswood-8f), the property module redesign
the operator approved on 08/10/2026, via master-project's orchestrator.

## [2026.10.4] - 2026-10-08

### Changed

- **Ledger: a sort orders rows inside the grouping the viewer chose, and a third
  click clears it.** A sorted ledger was one flat run with no group heads, and
  the head only toggled descending and ascending, so a viewer who sorted could
  not get back to the grouped view. A click on a head now sorts within each
  period's group (the groups stay newest first, the Date column stays hidden
  by day); grouped by none, the list stays the flat run it was. The head goes
  descending, ascending, then back to the default order, newest first; a
  down chevron, an up chevron and none at rest say which state it is in, and
  the button's label names the next click. Need: radar-hooves/godswood (the
  property, bank and crypto ledgers), via master-project's orchestrator.

## [2026.10.3] - 2026-10-05

### Fixed

- **The shell's chrome no longer covers an app's own controls.** The bar was
  held to one row from `xl`, so a crowded bar shrank `context` below its own
  content and the next item painted over it: mission-command's workspace menu
  could not be clicked at 1280px. The bar now wraps at every width, padded top
  and bottom alike; a bar that fits is one 56px row as before. And the report
  button floated over a page's last control with no room to scroll it clear
  (earworm's column toggle in a 180px-tall window): `ReportWidget` declares its
  footprint as `--ds-report-reserve`, net of any `--ds-report-clearance` lift,
  and the shell's padded content ends with that much room, as a trailing
  element, because a page taller than the content area leaves its bottom
  padding behind. While the widget is mounted, a page that exactly filled the
  content area now scrolls by up to 4.5rem; a page that lifts the button with
  `--ds-report-clearance` is unchanged. `harness/drive.mjs` drives both at 1280x720 and 1280x180;
  each check fails against 2026.10.2. Need: radar-hooves/mission-command and
  radar-hooves/earworm, via master-project's orchestrator.

## [2026.10.2] - 2026-10-03

### Added

- **Ledger: column heads sort.** A click sorts by that column, largest or
  newest first, a second click reverses; until then rows sit newest first in
  their groups. A sorted list is one flat run with no group heads, and shows
  the Date column even when grouped by day. `LedgerColumn.sort` gives the real
  value to sort by (a number, not the display text); a `text` column sorts by
  its text without one, a `cell`-only column does not sort, and the running
  balance never does.
- **Ledger: one control opens or closes every group**, a chevron at the head's
  far left in the gutter the group chevrons sit in. Where rows tick, that
  gutter widens (2.5rem to 3.5rem) so the chevron sits beside the select-all
  checkbox.
- **`LedgerRow.conversion`**: a swap inside the account (dollars for a coin).
  Its amount shows plain, neither income green nor the muted outgoing tone, and
  it counts in no group's in, out or net nor the ticked rows' net.
- **`LedgerRow.reviewLabel`**: the review chip's words, "Review" by default.

### Changed

- **Ledger: review is a chip beside the title, on line one**, in StatusBadge's
  dot and label on a tint, in place of the dot at the card's left edge. The
  title truncates before the chip does. `review` keeps its meaning. Need:
  `radar-hooves/godswood` (the crypto ledger, `godswood#850`), on the
  operator's rulings of 02/10/2026.

## [2026.10.1] - 2026-10-01

### Added

- **`@poodle64/ui/ledger`: the one ledger every module draws.** The consumer
  brings its rows and the columns it offers; the ledger owns PocketSmith's
  look (a head card as wide as the group cards with its columns on theirs, one
  rounded card per period with its label on the page ground, two lines a row,
  money out bracketed and money in green, tabular figures in the body face),
  the grouping (financial year from `fyStart`, calendar year, month, week, day,
  none) and the viewer's Columns menu, the running balance a tick and always
  last. It emits `{ columns, period }` for the consumer to keep. Ticking feeds
  a bulk bar of the consumer's actions, a row opens in place as a lifted card
  of the consumer's content, and a synthetic row's one badge opens it to the
  statement lines it was made from, with the consumer's split, join and undo
  beneath. It mounts only the rows near the view, so a 5,000-row account
  paints its first row in about 300ms rather than 8 seconds; figures follow a
  `locale` prop. The look is measured in a real engine at 390, 1000, 1440 and
  3360px and at 5,000 rows (`harness/drive.md` §"The ledger"). Need:
  `radar-hooves/godswood`, its attended session, on the operator's direction of
  01/10/2026.
- **`formatCurrency(value, { negative: 'brackets', locale })`**: `($1,234.56)`,
  the accountant's negative the ledger's amounts use, and never around a value
  that rounds to zero; `locale` defaults to `AU_LOCALE`.

## [2026.10.0] - 2026-10-01

### Added

- **`@poodle64/ui/settings`: the runtime settings page, so an app mounts it
  rather than carrying a stamped copy.** `SettingsPage` reads app-slices'
  settings routes (`endpoint`, default `/api/settings`), renders every declared
  setting through `SchemaForm` grouped by domain, saves each change as one
  `PATCH`, and lists what differs from its default with a one-click reset. A
  refused save puts the value back and toasts the server's `message`; a 401
  calls the app's `onunauthorized`, since only the app knows its sign-in. The
  dot-path helpers (`nestSchema`, `nestValues`, `settingsLayout`) move here
  from the stamped `$lib/settings/nest`. Need: master-project (kits programme
  step 1, app-factory#1), 01/10/2026.

## [2026.9.23] - 2026-09-30

### Fixed

- **The report button no longer covers a page control in its corner.** It reads
  `--ds-report-clearance` (default 0) and lifts by that much; the librarian
  composer sets it so Send stays clickable (app-factory#15). Need:
  `radar-hooves/cadmus (Nightjar), 30/09/2026`.

## [2026.9.22] - 2026-09-30

### Fixed

- **`DataTableTanstack`'s sticky header never actually stuck, in any engine.**
  Reported by godswood as a row unclickable on Mobile Safari (E2E,
  31/08/2026, `@poodle64/ui@2026.8.11`), attributed to a WebKit hit-testing
  fault. Driving the unmodified component in a real engine instead of
  guessing from the label found a different, universal mechanism: `Table`'s
  own scroll container (`data-slot=table-container`) carries
  `overflow-x-auto`, which per the CSS Overflow spec forces `overflow-y` to
  compute `auto` too — making that div a scroll container in its own right
  even though it never actually scrolls (it is always sized to its own
  content). A `position: sticky` element's containing block is its nearest
  ancestor scroll container, so the header pinned to that inert box and
  never visibly stuck at all — confirmed in both Chromium and WebKit, not
  WebKit alone. Fixed by folding the table's own scroll region into
  `Table`'s `containerClass` (rather than wrapping a second scrolling div
  around it) and moving `sticky` from `<thead>` onto each `<th>` (WebKit has
  a long history of not reliably keeping sticky positioning on a
  table-section box). Verified against this repo's own pinned Playwright
  (1.62.0) on both engines: before, a header cell's bounding-box top drifted
  1:1 with scroll; after, it holds constant, and a row beneath it stays
  tappable by touch.

## [2026.9.21] - 2026-09-29

### Added

- **`AlertBell`** (`@poodle64/ui/alerts`): the top-bar bell over the app
  factory's alerts slice, which machines raise to through an app's `/mcp`.
  Like `ReportWidget`, it is app machinery the layout mounts once, reaching the
  factory's routes through an `endpoint` prop (default `/api/alerts`). It shows
  the unread count, marks an alert read as it is opened and follows its link,
  and dismisses it. It renders nothing while no alert is open. Asked for by
  the app factory (radar-hooves/app-factory, for radar-hooves/cadmus), which
  mounts it from its layout rather than carrying its own copy.

## [2026.9.20] - 2026-09-29

### Added

- **`ListShell`** (`@poodle64/ui/list-shell`): a module's working list,
  folded away and brought back by the app that owns it, beside the content
  it serves (radar-hooves/godswood#839) — a page-level companion, the same
  shape as `SettingsShell`/`ContextColumn`, not an AppShell slot. `open` is
  the caller's own bindable state; closed, it renders nothing.

## [2026.9.18] - 2026-09-28

### Added

- **`PageCanvas`** (`@poodle64/ui/page-canvas`): one page at a time, fitted to
  its pane both ways so an A4 statement and a tall phone-scanned receipt alike
  fill it, with what a reading points at outlined on the page. Two apps had
  each hand-built their own page viewer with no way to do this next part:
  godswood's `DocumentViewer` (image URLs, one page at a time) and
  pebblestone's `PdfViewer` (pdf.js canvas) — this is the shared engine
  behind both, ported from the fat-controller run-view's approved design
  (radar-hooves/godswood#839). The package fetches nothing and renders
  nothing of the page itself: a consumer supplies the render through the
  `page` snippet (an `<img>`, a PDF canvas, anything) and reports each page's
  own intrinsic size once known via `reportSize` — `PageCanvas` owns only the
  fit/zoom/pan/pager arithmetic and the evidence overlay on top of it.
  A region (`PageCanvasRegion`) is a box in PAGE FRACTIONS (0–1 each way),
  optionally tilted a few degrees for a sloped scan, with a label. One region
  can be `activeRegionId` (hovered in a list the consumer renders beside the
  page) or `focusedRegionId` (clicked), both drawn with the same solid
  outline; focusing additionally zooms in on and centres the region, leaving
  room for its label beside it where there is room and above it where there
  is not, with a "Whole page" affordance (and Escape) back out. A further,
  non-interactive `lookedRegions` set draws dashed — "where it looked" — for
  the current page only.
- **`FactGrid`** (`@poodle64/ui/fact-grid`): a document's key facts read at a
  glance — eyebrow label over value, figures in mono, a long sentence-length
  value spanning the row — with no border or title of its own, for the spot
  where a Panel or DetailPanel already supplies the card. StatList is this
  same "several bare figures together" situation as a titled card for the
  context column; nesting that inside another bordered panel is a box in a
  box, which is exactly the stop-gap godswood had built and asked this
  package to absorb (#839).

## [2026.9.17] - 2026-09-18

### Added

- **`SettingsShell`** (`@poodle64/ui/settings-shell`): the settings destination,
  one shape for every app. A grouped section list beside the section you are
  reading, both panes scrolling independently from `md` and the list stacking
  above the content below it. `sections` is the rail's own `NavSource`, so a
  settings row is the same row as a rail row and a group with no items renders
  nothing; the list is `AppNav`, so the group eyebrow, the active row's edge bar,
  tint and weight, `aria-current="page"`, the segment-safe prefix match and the
  density ramp are the rail's and not a second copy of them. Render it inside
  `AppShell` with `padded={false}`. Two apps had hand-rolled it: one as two
  panes, one as a card of tab links in a 3/9 grid (#39). Density is the rail's
  answer, measured at both settings in the browser gate: a section's controls
  ride the `--ds-control-*` ramp and shrink under
  `data-ds-density="compact"`, a section row keeps `AppNav`'s 36px, and the two
  lists stay identical to the pixel.
- **`Panel` is also the settings section**, and there is no `SettingsSection`:
  that would have been this card under a second name, and the estate would hold
  two answers to "a titled section of a route". Three new props, all of which
  serve any route — `description` (the sentence or two under the title, wrapped;
  `subtitle` stays the truncating one-line qualifier every existing call site is
  written against), `footer` (a snippet of right-aligned actions on a top-bordered muted
  strip, the same treatment as `CardFooter`'s) and `tone="destructive"` (the
  danger zone: the rule, the title and the icon in the destructive ink, and
  nothing else).

### Changed

- **`Panel` resolves its `class` through `cn()`** rather than appending it raw.
  A consumer's utility now wins over the component's by tailwind-merge rather
  than by whichever Tailwind happened to emit last — which is what makes the new
  tone overridable, and what every other component in this package already did.
- **The shell's content padding is one declaration**, `CONTENT_PADDING` in
  `app-shell/padding.ts`, read by `AppShell` and by `SettingsShell`'s content
  pane. `harness/drive.mjs` compares the two boxes' resolved padding at 1440,
  800 and 375px, so the settings destination cannot become the one route whose
  text sits somewhere else. No change to what `AppShell` renders.

## [2026.9.9] - 2026-09-15

### Fixed

- **The phone drawer stayed in flow.** 2026.9.8 put a `relative` utility on the
  rail for the resize handle; a utility outranks the base-layer
  `position: fixed`, so the open drawer sat beside the page and squeezed the
  bar to a third of the screen. The rail is `sticky`, which positions the
  handle already; the utility is gone. `harness/drive.mjs` now asserts the
  open drawer is `fixed` and the bar keeps the full width at 360 and 320px.

## [2026.9.8] - 2026-09-15

### Added

- **The shell names where you are.** The top bar carries the active nav
  label (the active child's where one matches, else the item's), read off
  `nav` and `currentPath`, so a collapsed rail or a closed phone drawer no
  longer leaves a page's location unnamed. `activeNavLabel` is exported. Shown
  from `md`; on a phone only when the page has controls to show with it.
- **`ShellControls`** (`@poodle64/ui/app-shell`): a page renders its scope
  controls (entity, financial year, chart/table) inside it and they appear in
  the top bar after the location — inline from `xl`, a second row of the bar
  below that. Registered through context, withdrawn on unmount. Sub-routes
  stay in the rail (`NavItem.children`); the bar carries only what changes the
  view of the page you are on.
- **`Segmented`** (`@poodle64/ui/segmented`): one value from a small fixed
  set, every option visible, `size="sm"` for the bar. bits-ui ToggleGroup
  underneath.
- **The rail resizes.** A drag handle on the rail's right edge (md+, when
  `collapsible`): 200–420px, arrows nudge, Home or a double-click resets, a
  drag below 170px collapses. Width persists in `localStorage`
  (`ds-shell-rail-width`) and survives a collapse. Untouched, nothing is
  written and the rail renders as before.

### Changed

- The top bar wraps below `xl` so the controls row can sit under it; at `xl`
  and above it is the one 56px row it was.

## [2026.9.7] - 2026-09-11

### Added

- **Browser telemetry and the feedback widget — the pair every household app
  mounts** (master-project#335 Lane 2). Two new exports: `@poodle64/ui/telemetry`
  (`initBrowserTelemetry`, `getSessionId`) and `@poodle64/ui/feedback`
  (`ReportWidget`). Until now each app wired its own telemetry — or none — and
  the estate's feedback story was a `mailto:` link at best; the pair makes both
  one import, mounted once in the client entry and root layout. The telemetry
  module is Faro with the house configuration fixed rather than chosen per app:
  session tracking on (the feedback payload carries the session id), the
  console captured nowhere (the console stays local by rule), and
  `TracingInstrumentation` on so same-origin fetch and XHR carry `traceparent`
  — the feedback POST and the server-side trace of the page it was sent from
  share one trace id. `initBrowserTelemetry({ app, version, url })` is inert
  when `url` is empty — a private or unconfigured deployment ships no beacons
  and `getSessionId()` reads null with no branch at the call site — and
  idempotent: a second call returns the first instance, so an HMR leg or a
  remounted layout cannot register a second Faro global (faro-core refuses one
  outright). Both faro packages are `dependencies`, not peers, for the same
  reason `bits-ui` is a peer elsewhere: a duplicated Faro instance would strand
  the session id the widget reports against. `ReportWidget` is the user-facing
  half: a fixed bottom-right trigger opening the one report dialogue — a
  labelled "What happened?" textarea, and a screenshot checkbox (on by default)
  capturing `document.body` with `html-to-image`, where a capture the page
  cannot produce is tolerated silently (the report sends with a null image).
  Submit POSTs one JSON body — `{ message, route, user_agent, viewport:
{ width, height }, session_id, screenshot }` — to the `endpoint` prop
  (default `/api/feedback`); the endpoint answers `{ id }`, the dialogue shows
  the id with a thank-you and fires `onSubmitted(id)`, and a failure keeps the
  draft and offers Retry, because the message the user typed is the hard half
  to reproduce. The widget sits under `components/feedback/`, not
  `components/ui/`: it is app machinery the layout mounts once, not page chrome
  composed per situation, so it stands outside the situation→component registry
  too. `src/test/telemetry.test.ts` pins the no-URL no-op, the idempotency and
  the configuration (session tracking on, console capture off, tracing present)
  with the faro modules mocked; `src/test/report-widget.test.ts` pins the
  exact payload shape field for field, the state machine, and both legs where
  a collaborator fails (screenshot, endpoint).

## [2026.9.6] - 2026-09-10

### Added

- **`AppIdentity` takes `links` — the app's own destinations.** The component
  carried a fixed set of callbacks and no way for an app to add an entry of
  its own, so cadmus put its Admin route in AppShell's top-bar `actions` slot
  as an icon button (its `(protected)/+layout.svelte` names the limitation in
  the `actions` snippet's own comment) and was about to put a second one — a
  quiet support link — there beside it. Two apps solving that two ways in the
  same bar is the drift this package exists to end, so it is solved once,
  here: `links?: { label: string; icon?: Component<{ class?: string }>;
onSelect: () => void }[]` renders as its own `DropdownMenu.Group` behind a
  separator, after the identity block and Members and before the theme toggle
  — Sign out stays last whatever is added above it. A LIST, not a snippet: a
  snippet would let each app invent its own row shape, which is the thing
  being prevented. No `href` either — the callback matches every other action
  on this component and a consumer routes with its own `goto`. The icon is
  optional; a label-only row beside an iconed one draws an `aria-hidden`
  spacer so both labels start at the same offset, and a group with no icons at
  all draws none, so it sits flush with the fixed entries below it. Absent or
  empty, the menu renders exactly as before — no separator, no empty group,
  asserted on both the item list and the rendered separator count
  (`src/test/app-identity.test.ts`). The lab's `identity links` toggle
  (`packages/console`, `/lab`) shows the group with one iconed and one
  label-only row.

## [2026.9.5] - 2026-09-09

### Fixed

- **The mobile drawer's own width tracked the wrong viewport.** Cadmus's E2E
  fixture (`navigation.spec.ts:144`) started asserting the full admin
  entitlement set once its own fixture gap closed (cadmus#109), and with
  every branch now genuinely disclosed at 360px it caught the shell 4px past
  the viewport (design-system#111). The drawer's width was
  `min(--ds-shell-rail-width, 82vw)` — `vw`, the layout viewport, plus a
  fixed rem value, neither term tied to the screen it is actually drawn on.
  It is now `min(--ds-shell-rail-width, 82dvw, 100dvw - env(safe-area-inset-left))`,
  so it cannot be asked to draw wider than the real viewport at any width,
  on any device, by construction rather than by chasing a number. `.ds-nav`
  also carries an explicit `overflow-x: hidden` (a row that doesn't fit now
  truncates, via the label's existing `.truncate`, instead of growing the
  drawer a second, sideways scrollbar), and `.ds-shell` itself gained a
  `max-width: 100dvw` backstop against a `position: fixed` descendant — the
  open drawer — escaping its `overflow-hidden` the way a fixed element
  escapes any ancestor that is not itself a containing block for fixed
  elements. The mobile-audit lab (`harness/drive.md`) added 360×780 (a small
  Android, narrower than 390×844) to its matrix — the width the bug actually
  shipped at — and now drives both disclosed branches open at both phone
  widths, matching a full-entitlement caller. Driving that fixture also
  turned up a header-side sibling of the same bug: a leading `context`
  snippet had no `min-w-0`, so under real crowding at 360px it refused to
  shrink and pushed the theme toggle and identity control edge-to-edge past
  the bar's own right side — reachable in principle, invisible and
  unclickable in practice. It now sits in a `min-w-0` wrapper, matching the
  shrink behaviour the wordmark and search button already had.

## [2026.9.4] - 2026-09-09

### Fixed

- **`AppIdentity` read a bare handle's initials as if it were a name.**
  Reported live on cadmus: a colleague with no display name, no email and
  one personal workspace saw the avatar's fallback letters come out wrong —
  `initialsOf` slices the first two characters of any single unbroken token,
  which reads as real initials for a handle that has none. A handle-specific
  rule now runs whenever there is no display name: one letter from a bare
  handle (`jdoe` → `J`), one from each side of a `firstname.lastname` or
  `firstname-lastname` handle (`mary-jane` → `MJ`) — operator ruling,
  07/09/2026. The bar itself was already avatar-only at rest (04/09/2026);
  this closes the one case that gave a false read. Proved at
  `?surface=mobile-audit&identity=bare` (`harness/drive.md`).

### Added

- **`AppIdentity` takes `onManageMembers`.** The factory template's
  `WorkspaceMenu` now renders nothing for a single-member workspace (there
  is nothing to switch to), which took Members with it — the org-of-one's
  one route to their first grant (master-project#291). `onManageMembers`
  puts a "Members" item in the identity dropdown for exactly that caller;
  wired in `full-stack-app-template`, not exercised by this package's own
  fixtures beyond the render/callback pair covered by
  `src/test/app-identity.test.ts`.

## [2026.9.3] - 2026-09-09

### Fixed

- **The shell was not showable on a phone.** Driving `AppShell` composed the
  way a real app composes it (a nine-section rail, two StatusBadges in
  `actions`, `AppIdentity` in `identity`, an eight-column `DataTableTanstack`,
  a six-card `TileGrid`, a `ContextColumn`) at 390×844 turned up three
  defects no single-primitive surface was shaped to catch:
  - The search affordance kept its full label and shrank to whatever a
    `context` switcher or the `actions` badges left it: as little as one
    glyph wide beside two badges, painting a button that read "S". Below
    `sm` it is now icon-only, matching the menu and theme-toggle buttons
    either side of it; nothing changes at `sm` and up.
  - `ContextColumn` hid outright below `xl` (1280px), tablet included, with
    no way to reach the stats or the selected-row detail inside it. It now
    opens the identical content from a 44px floating trigger in an
    `AppDialog`, dismissible the same way every other dialogue is.
  - Nothing in the shell accounted for a device notch or a home-indicator
    gesture bar. `env(safe-area-inset-*)` now reaches the sticky top bar,
    the full-height mobile drawer (including its close button) and the
    scrolling content region's own bottom padding; it resolves to `0` on
    everything else, so nothing here moves a pixel on a display without one.

  The DataTable and card-grid claims in the same sweep — a painted surface
  on both themes, a horizontal scroller contained to the table rather than
  the page, cards collapsing to one column with no overlap — were already
  true and are now pinned by a new harness surface,
  `?surface=mobile-audit` (`harness/drive.md`), rather than newly fixed.

  Desktop and tablet render pixel-identically: every change above is scoped
  below the `sm` or `xl` breakpoint, or resolves to a `0` custom property on
  hardware with no safe area.

## [2026.9.2] - 2026-09-07

### Added

- **`AppIdentity`, the identity menu `AppShell`'s `identity` snippet has needed
  since the shell shipped it (`@poodle64/ui/app-identity`).** Six apps had each
  built their own — UserMenu, OperatorMenu, IdentityMenu, IdentityChip and two
  inline versions — and three rendered no identity at all, the drift a slot
  without a component always produces. The component landed in `a07a7bc` on
  04/09/2026; this is its first published version.

  Avatar only at rest: no name, no chevron, and no prop reintroduces the
  variant. Open, it leads with who — display name, username only where it
  genuinely differs from it, email — then workspace with its role and
  entitlements, then theme, settings and sign out.

  Props match the stamped template's own auth store field for field
  (`user.{username,display_name,email}`, `workspace`, `role`,
  `entitlements`); `display_name` and `email` are nullable there and their
  rows collapse rather than render empty. `onSignOut` is a required callback —
  the package has no business knowing how an app ends a session.

## [2026.9.1] - 2026-09-02

### Added

- **`ds-check-colour-surface` now ships from the package.** The gate that proves
  this package's surface actually resolves in a consuming app was vendored into
  nine apps as a byte-identical 179-line `frontend/scripts/check-colour-surface.mjs`
  (sha1 `9d48def2a3`) and absent from three. A gate for the failure that no other
  gate can see — `build`, `lint`, `lint:css` and `check` all pass while
  `bg-card`, `bg-muted`, `bg-accent`, `bg-popover` and `border-input` compile to
  no rule at all (design-system#3) — either needed nine edits or did not run.

  The logic is unchanged; what moved is where it looks. The app root comes from
  the working directory or `--entry`, because the script no longer lives in the
  app. Tailwind is resolved from the CONSUMER: under pnpm a bin runs from inside
  the store, and compiling against a different copy would prove nothing about the
  app's own output. That resolution has to name the ESM condition explicitly —
  `require.resolve('tailwindcss')` picks the CJS bundle, whose `compile` is not
  an ESM named export, and the resulting `undefined` surfaces several frames
  later as `compile is not a function`.

  An app carrying the vendored copy should delete it and its `lint:colour`
  script once on this version; the shared frontend-CI workflow prefers the
  shipped bin and keeps the vendored path only as a fallback.

  Tailwind and this package resolve from the STYLESHEET's directory rather than
  the working directory, so `--entry frontend/src/app.css` works from a repo
  root — the shape a pre-commit hook uses, and how the vendored copies were
  invoked. Resolving from the working directory instead, as this first did,
  broke exactly that case.

  Verified by driving rather than building: green in ten real consumers, and red
  in each when either load-bearing line is stripped from a real `app.css`.

## [2026.9.0] - 2026-09-01

Five defects and gaps, each found by measurement in a consuming app that had
re-pointed 323 imports onto this package and could not take nine directories
with it. Batched into one version because they were found in one pass and four
of them are the same shape: a class in the DOM with nothing behind it.

### Fixed

- **The `data-state` mapping covered two of its values, and the gap cost two
  live defects.** `styles.css` declared `@custom-variant data-open` /
  `data-closed` and nothing else. Tailwind v4 compiles a bare `data-checked:`
  to `&[data-checked]`, and bits-ui 2.18.1 emits `data-state="checked"` and
  never a bare `data-checked` — verified against the installed package, not
  assumed. So in the adopting app every **checked checkbox** painted no primary
  fill (grey border, dark tick on a transparent ground, nine on one route) and
  every **tabs list** rendered all triggers identically, so the selected tab was
  indistinguishable on eleven routes. Both confirmed in a browser before and
  after.

  Fixed at the mapping rather than at the two call sites: the whole `data-state`
  value set this package can encounter is declared —
  `open`/`closed`, `checked`/`unchecked`/`indeterminate`, `active`/`inactive` —
  so the next component to reach for `data-checked:` gets a rule that matches.
  An app may use the shorthands in its own components too.

  `data-active` is a two-selector union, and that is load-bearing. bits-ui
  writes BOTH forms under that name: `data-state="active"` on a tabs trigger,
  and a bare `data-active` on a navigation-menu link, a slider thumb and a
  pin-input cell — and this package's own `AppNav` writes `data-active="true"`
  on every nav row. A single-selector declaration would have fixed tabs by
  breaking four surfaces that were already working.

  No component in this package relied on the unmapped attributes: all of them
  used the bracketed long form, which is why the package itself looked fine
  while apps that had vendored the shorthand did not. Checkbox, Switch and
  TabsTrigger now use the shorthand, so the gate that pins each variant to a
  real mounted DOM covers the new values for real rather than through a table.

- **`dropdown-menu-content` drew its border in `currentColor`.**
  `border-[--border-strong]` compiles — to `border-color: --border-strong`,
  which is not a colour, so the declaration is dropped. It is
  `border-border-strong` now, the registered theme name the rest of the package
  uses, which also means it follows a scoped `--ds-color-border-strong`
  override. The whole package was swept for the same square-bracket-versus-
  parenthesis mistake; this was the only instance, and a gate now refuses the
  form package-wide.

- **An indeterminate checkbox painted no fill.** Same defect as the checked one,
  one value along: it showed its dash in the foreground ink on a transparent
  ground. It now paints the same fill as a checked box. **This changes how an
  existing consumer renders** — the only such change in this release, and only
  for a tri-state checkbox actually in its mixed state.

### Added

- **A density option, so an app can choose a denser control scale without
  forking Button (`--ds-control-*` + `data-ds-density`).** `buttonVariants`
  hard-coded its heights as Tailwind classes, so no token could reach them and
  the only way to run controls at 28-32px was to fork the component — which
  takes `dialog`, `alert-dialog`, `command`, `input-group` and `form` with it,
  because each imports Button. One app carried all six for exactly that reason,
  five of them otherwise identical to this package's, and pinned a height on 75
  call sites across 20 files. Adopting the package scale would have sent 244
  `size="sm"` sites to 36px and, on one route, widened buttons enough to add a
  line of wrap to two of seven rows.

  The shape is a token-driven ramp with two named presets, chosen over a `size`
  variant (per-call-site, when the app wants a page-wide decision) and over a
  prop (every call site again, plus a prop to thread through every wrapper).
  An app names a density on any ancestor, ordinarily `<html>`:

  ```html
  <html data-ds-density="compact"></html>
  ```

  | Size      | comfortable | compact |
  | --------- | ----------- | ------- |
  | `xs`      | 28px        | 24px    |
  | `sm`      | 36px        | 28px    |
  | `default` | 40px        | 32px    |
  | `lg`      | 44px        | 36px    |

  Inline padding and the trim beside an icon move with the height; `icon-*`
  stays a square of the same height. The attribute is honoured wherever it
  appears, so a dense toolbar can carry it without the page doing so, and
  `comfortable` on a subtree opts that subtree back out inside a compact page.

  An app does not hand-write these values — that stays a deviation, on the same
  principle as choosing a palette rather than a hex. `compact` is not a picked
  scale either: this package's `Input` already renders at 32px and its `Select`
  trigger at 32/28px, so a default Button beside an Input has always been 8px
  taller. At `compact` they are the same height.

  **Nothing moves for an app that names no density.** The defaults reproduce the
  previous hard-coded classes exactly — 2.5rem is `h-10`, 1rem is `px-4`, and so
  on down the ramp — measured in a real browser at every rung rather than
  asserted, and `harness/additivity.mjs` is identical on every field and every
  pixel against `ui-v2026.8.17`.

- **Checkbox and Switch: the a11y affordances a consuming app had and this
  package did not.** A transparent `::after` skirt lifts the pointer target over
  WCAG 2.5.8's 24px minimum without moving a painted pixel — measured at 29x29px
  around a 16x16px checkbox and 35x31px around a 36x20px switch track. Both take
  `aria-invalid`, painting the destructive ring the inputs already use, so a
  Formsnap-wired field marks itself. `Switch` takes `size="sm"`, a 28x16px track
  that lines up with a `size="sm"` control row, and exports a `SwitchSize` type.

  Indeterminate handling was already present on `Checkbox`; what was missing was
  its fill, recorded under Fixed above.

### Verified, not changed

- **The `--bits-*` variable names are all correct for bits-ui 2.18.1.** Seven
  are referenced across popover, dropdown-menu, select and tooltip, including
  the three reported as fictions. The `--bits-floating-*` set is written on the
  floating wrapper, and `getFloatingContentCSSVars(name)` aliases it per
  component onto the content inside — so `--bits-popover-content-available-
height` and its siblings do exist and do resolve. Driven in a browser:
  `max-height: 848px`, `transform-origin: 144px 0px`.

  The report was made against 2.17.3, which is below this package's declared
  peer floor of `^2.18.1`. Nothing was removed, and a gate now DERIVES the valid
  `--bits-*` set from `node_modules` — the wrapper's own literals plus the
  aliases the helper generates for each component name it is called with — so a
  future rename fails here instead of silently dropping a height cap. Writing
  that gate immediately caught the extractor's own blind spot: `Select` passes a
  ternary to that helper, so a pattern expecting one string literal reported
  three perfectly valid variables as fictions.

### Notes for consumers

- Update to `@poodle64/ui@2026.9.0`; no app-side change is needed for any of the
  above. Adopt the density with one attribute in `app.html`.
- An app that had declared `@custom-variant data-open` / `data-closed` in its own
  `app.css` may now also delete them, or keep them — the declarations are
  identical. The `checked`/`active` family was never an app's to declare.
- The only render change without an opt-in is an **indeterminate checkbox**,
  which now paints its fill.

## [2026.8.17] - 2026-08-31

### Added

- **`.ds-prose`, the reading face for HTML the app never authored
  (design-system#32).** Rendered markdown, an extracted document body, a
  rich-text field. Headings in the display face at sizes relative to the body
  copy around them, lists with the markers the preflight reset strips, links on
  the accent, code in the mono face, figures on a surface with a border, and a
  table wider than the measure scrolling in its own box rather than taking the
  page sideways. Every value is a `--ds-*` token, so a palette moves the whole
  face.

  It carries **no measure**: a reading width and a reading face are two
  decisions, and an app composes `class="ds-prose ds-measure"
data-measure="prose"`.

  The package styles the content and does not render it — sanitising untrusted
  HTML is a security boundary a package cannot see the inputs to, so the app
  keeps the markdown-to-HTML seam.

  Promoted on the half of #32 that meets the duplication bar. The `DocumentViewer`
  the issue described is **not** shipped: one further consumer renders a
  document body today and it covers only the markdown half, with no figure
  plates. The prose face is the part three of nine consumers had each built, by
  three different mechanisms, and one of them had already duplicated inside
  itself.

  Gated at 360px in a real browser and driven red: removing the table's
  `overflow-x` pushes 901px of sideways scroll into the content region and fails
  five checks.

- **The Formsnap form wrapper set ships here (design-system#16).**
  `@poodle64/ui/form` exports `Field`, `Control`, `Label`, `Description`,
  `FieldErrors`, `Fieldset`, `Legend`, `ElementField` and `Button`, each also
  under a `Form`-prefixed alias.

  Three apps had vendored the same nine files. Reconciled before promoting
  rather than picking one: the diff between two of them was **quote style**,
  and between those and the third was which package the shared `cn` and `Label`
  were imported from. Nothing had substantively diverged, so the union is one
  copy — but each app owned its own ARIA wiring, which is the part that made
  this worth owning centrally. The issue named three consumers; a fourth
  (`pebblestone`, whose copy predates the issue by four months) was found while
  reconciling, so the count was already understated when it was filed.

  `formsnap` and `sveltekit-superforms` are **optional** peer dependencies: an
  app that renders no form installs neither, and the other 54 components are
  unaffected.

  Classified as its own situation in the component map rather than added to
  `primitives`. That is deliberate and load-bearing: the consumer-side
  `check-ui-drift.mjs` gate treats a primitive as something an app may keep
  locally, so filing it there would have shipped the component while
  guaranteeing no app ever noticed it could drop its copy.

  The tests assert the WIRING, not the markup — the label resolves `for` to the
  control's generated id, `aria-describedby` reaches the description and the
  error node, an errored field flips `aria-invalid` and marks the label
  `data-fs-error`, and `Form.Button` carries `type="submit"` without the call
  site saying so. Driven red first: removing `{...props}` from the label and
  the type from the button failed three of the six. A test on class strings
  would have passed against all three vendored copies while any one of them
  silently stopped pointing at its own error node.

- **`PageHeader` gains `icon` and `meta` snippets (design-system#21).**
  Promoted on duplication rather than on request, which is the household test:
  three consumers had hand-rolled the meta row (a wrapped row of facts under
  the title) and two the icon square, and one had reimplemented the whole
  component locally to get them — 38 of its 49 page headers pass an icon, 12 a
  meta row.

  `icon` takes the **glyph alone**. The tinted square around it, its size, its
  radius and its alignment against the title belong to this component, because
  the treatment is the half that drifts: the two apps that built the square had
  already picked two different sizes for it. `meta` renders as one wrapped row
  in muted small text.

  Both are additive and neither is a breaking change: a header that names
  neither renders exactly as before, gated by a case that asserts the square is
  absent from a header that does not ask for it while the same query finds it
  on one that does.

### Changed

- **The 360px overflow walk exempts content inside a box that scrolls
  sideways.** It counted every element past the viewport, which was right while
  nothing on that surface scrolled; a wide table in rendered prose is contained
  by design, not overflowing. The exemption is narrow — the scroller itself must
  fit, so a scroller that is itself too wide is still an offender and its
  contents are still counted through it — and the containment claim is asserted
  separately rather than assumed.

- **The README states the house answer for depth, and why there is no elevation
  scale (design-system#23).** `.ds-edge` plus `--ds-shadow-sm` is the whole of
  it; a named `sm`/`md`/`lg` ladder is deliberately absent, because a hairline
  border under a wide soft shadow is a recognised generated-UI tell and a scale
  invites it. The section exists because one consumer had rebuilt `.ds-edge`'s
  exact formula under a local name, which is a discoverability failure rather
  than a missing token.

- **`eyebrow` stays, and is documented as an exception rather than an ordinary
  slot (design-system#21).** The issue asked for a decision between retiring it
  and documenting it, on the premise that the app which raised it had already
  stopped passing it and nothing was lost. That premise did not survive a
  census: **47+ call sites across seven of eight consumers** still pass it,
  including two in the very app the report said had stopped. Retirement is
  therefore a breaking change with live victims across the estate rather than a
  free removal, and it is not one this package should make on its own.

  What is real in the report is the default-ness. A kicker above a heading is
  among the more reliable tells of generated UI, and one audited app passed it
  on all 17 of its headers — one rendering "AIR 6015 · CASPO Workbench" above a
  title reading "Workbench". So the README now says what it is for and lists
  `subtitle`, `info`, `meta` and `breadcrumbs` as the places the fact usually
  belongs instead. No code change, and no consumer has to move.

- **`.ds-measure`, the content measure without the centring
  (design-system#22).** The scale solved "six different max-widths across nine
  routes" at the page level, but a route legitimately set to `wide` usually
  also carries explanatory prose, and that prose inherited the wide measure —
  13 findings of text running to ~123 characters a line on a single route in
  one consumer, against a stated reading measure of 72ch.

  `.ds-shell-measure[data-measure="prose"]` looked like the answer, since it is
  a plain class plus an attribute, but it carries `margin-inline: auto` and
  visibly indented a set of left-anchored paragraphs ~207px from their own
  label. Centring is correct for the shell's content box and wrong for a block
  within a page, so the measure and the centring are now two classes rather
  than one: `.ds-measure` caps, `.ds-shell-measure` caps and centres. Same
  attribute, same custom properties, no component change and nothing to migrate.

  It matters because of what apps do instead. Four of nine consumers had
  written ten local `max-w-prose` / `max-w-[68ch]` / `max-w-[72ch]`
  declarations between them and **not one matched this package's own 72ch** —
  the exact drift the scale exists to prevent. One had already found the
  workaround of reaching for `max-w-(--ds-shell-measure-prose)` directly, which
  is right and is now a supported class instead of a trick.

  Gated at 2560px on a `wide` route: the cap binds, the block stays on the
  page's own left edge, and it follows a retune of `--ds-shell-measure-prose`.
  The centring check was driven red by swapping the fixture to
  `.ds-shell-measure`, which moved the block 620px inward.

### Fixed

- **A clickable card has a hover state again (design-system#24).**
  `--color-accent` and `--color-card` both resolved to `--ds-color-surface-2`,
  so the standard `hover:bg-accent/50` treatment mixed a colour at 50% over a
  ground identical to it — a no-op by construction, in every app that made a
  card clickable. The reader got no confirmation that a card was interactive
  before committing to a click.

  `--color-accent` is now a **12% tint of `--ds-color-primary`**, which is not
  a new invention: it is the fill the active nav row already wears, and the
  same idiom as the `SearchResults` match highlight. A translucent tint
  composites over whatever ground it lands on, so one value serves a card, a
  row and a menu item, and it follows an app's own accent.

  This also fixed a second, unreported case. `bg-accent` is what this package's
  own dropdown, select and command items use for their highlight, and those sit
  on a popover — which, once #17 gave the light ladder real steps, the old
  accent would have matched at 1.03:1.

- **`AppShell`'s `texture` prop is documented as defaulting to `grid`
  (design-system#20).** The default moved in `2026.8.8` and the CHANGELOG
  recorded it, but the README went on selling `none`-by-default as a feature in
  two places, so the two contradicted each other. `collapsible`'s default is
  stated there now too.

### Added

- **A keyboard-focus gate on `Button` (design-system#18).** Drives real Tab
  navigation and asserts the **computed** `box-shadow` paints a ring — not
  `--tw-ring-shadow`, which reads correct whether or not anything is on screen.
  Driven red by removing `focus-visible:ring-3`.

  The report it came from — "the box-shadow never renders, regardless of ring
  colour" — is not reproducible; the ring paints at `oklab(0.5 … / 0.5) 0 0 0
3px` with the border taking the ring colour, and a focused button photographs
  differently from a blurred one. It was a measurement artefact worth recording:
  `Button`'s base carries `transition-all` at 150ms, so a `getComputedStyle`
  read taken in the same turn as the focus returns the transition's START value
  — a transparent shadow and a transparent `border-top-color`, exactly the
  symptom described, and one no change to the ring COLOUR can move, which is
  why swapping it "had no effect". The gate is kept anyway: its absence is what
  let the question be asked at all.

- **A pointer-driven hover gate in `harness/drive.mjs`**, in both colour
  schemes. It composites the resting and hovered fills of a real card and
  asserts they differ, that the largest channel shift is at least 4/255, and
  that the hovered fill **moves when `--ds-color-primary` is retuned**.

  The third assertion exists because the first two passed against the broken
  build. Once #17 lifted the card off the page, `bg-accent/50` did differ from
  rest — for the wrong reason, since 50% alpha over a card whose fill equalled
  the accent simply let the page show through, fading the card toward the page
  instead of tinting it. Distinctness alone cannot tell a tint from a hole.
  Retuning the accent can.

- Two unit-level guards in `theme-coverage.test.ts`: `bg-accent` derives from
  `--ds-color-primary` rather than any surface rung, and does not resolve to
  the same colour as `bg-card`. Both are value comparisons, because this defect
  passes every structural check.

### Changed

- The scoped-theming gate holds `bg-accent` apart from its
  "every utility resolves to the one override colour" claim and asserts
  separately that the tint follows the override. Accent is no longer an alias
  of a surface rung, so under an override setting every key to one colour it
  lands on that colour **at 12% alpha** rather than on the colour itself.

## [2026.8.16] - 2026-08-31

### Added

- **The household's Australian value formatters, once: `@poodle64/ui/format`.**
  Two apps had hand-rolled the same job — `godswood/frontend/src/lib/utils/
formatters.ts` (with its own tests) and `pebblestone/frontend/src/lib/utils/
format.ts` (still app-owned after its design-system adoption pass, precisely
  because this package shipped nothing) — and had already drifted on every
  decision that matters. All four disagreements are user-visible, and the fleet
  is entirely Australian, so the divergence bought nothing:

  | Decision         | godswood                    | pebblestone             | Shipped                                                                                                          |
  | ---------------- | --------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
  | Percentage input | `4.5` → `4.5%`              | `0.045` → `4.5%`        | Both, named apart: `formatPercentage` (points) and `formatRatioAsPercentage` (ratio)                             |
  | Money input      | dollars, `number \| string` | integer cents           | Both: `formatCurrency` and `formatCurrencyFromCents`                                                             |
  | Money decimals   | 0 by default                | 2 by default            | 2 — dropping cents is a loss of fidelity the caller asks for, not the default that rounds $1,234.56 up to $1,235 |
  | Date shape       | `19 Dec 2024`               | `19/12/2024`            | Both, on one function: `formatDate(v, { format })`, default `short`                                              |
  | Missing value    | `N/A`                       | `-`                     | `N/A`, with `fallback` on every formatter — beside a money column, `-` reads as a minus sign                     |
  | Negative money   | Intl's own                  | sign outside the symbol | Sign outside the symbol, everywhere, including `compactCurrency` (which rendered `A$-1.5m`)                      |

  Also settled: a **negative-currency** and a **non-AUD** rendering. AUD stays a
  bare `$`; a foreign currency renders disambiguated (`USD 1,234.56`) rather
  than as a second `$`, because the app holding a foreign account is exactly the
  one that must not confuse the two. `compactCurrency` now derives its prefix
  from the same `Intl` call the full formatter uses, so the axis and the table
  can no longer disagree about the symbol — the lifted version carried its own
  `A$`/`US$` map.

  **Timestamps are read in `Australia/Brisbane`**, not the browser's zone
  (`timeZone` overrides it). The household's books are kept in AEST, so a laptop
  in another zone should not renumber them; it also makes the output
  deterministic, which is why the tests here assert exact strings where
  godswood's had to settle for `toMatch(/19/)`. A **date-only** value gets no
  zone conversion at all — a date is not an instant, and converting one is how a
  booking dated the 1st shows as the 31st. That is a latent fix: the lifted
  `formatDate` parsed `2024-01-01` as UTC midnight and then read local getters.

  `parseApiDate` is exported alongside them. Both apps had independently found
  the same trap — a backend storing naive UTC serialises with no offset, and
  JavaScript reads that as LOCAL time, so in Brisbane anything after 2pm UTC
  shows the wrong DAY — and pebblestone's is the better-guarded of the two.

  Parsing is `Number`, not `parseFloat`, so `'12abc'` falls back instead of
  rendering `$12`: corrupt data should not arrive looking plausible.

  **Deliberately not promoted** — one consumer each, and a domain vocabulary
  rather than a shared value class: file sizes, AI model names and loan
  repayment frequencies (godswood); pager arithmetic and the per-line GST
  recompute for bill approvals (pebblestone, and bound to Xero tax codes
  besides — GST is arithmetic here, not formatting, and only one app does it).
  Relative time is out for a second reason: it rides on `date-fns`, and a
  display formatter is not worth making that a dependency of every consumer.
  Also not promoted, and recorded so it is not re-litigated: a table pager and a
  truncation component (pebblestone has them, godswood does not) and a
  `PageHeader` icon slot (pebblestone uses one in 37 of 49 call sites, godswood
  in none — that is pebblestone falling in line, not the package being
  deficient).

  Additive only: no existing export changes. `utils.ts` keeps `cn`, the shared
  types and `titleCase`; the new module is a sibling subpath because value
  formatting and class merging are different concerns reached at different call
  sites. 65 tests in `src/test/format.test.ts`, starting from godswood's corpus
  (the only one of the two with tests) and extended with pebblestone's cases;
  green under `TZ=UTC` and `TZ=America/Chicago`, which is the point of pinning
  the zone.

## [2026.8.15] - 2026-08-27

### Fixed

- **`DocumentTable`'s wrapper paints a surface instead of drawing an empty
  box.** It was `<div class="rounded-md border">`: an edge with nothing behind
  it. Driven at 1440x900 on a real page, the table and every ancestor for six
  levels computed `rgba(0, 0, 0, 0)` in BOTH themes, so the page's own
  background texture showed straight through a container sitting beside cards
  that computed `oklch(1 0 0)` — the exact inconsistency a consumer reported as
  "you can see straight through them". The wrapper now carries
  `bg-card border-border ds-edge overflow-hidden`, the same surface `Panel`,
  `StatCard`, `StatList`, `DetailPanel`, `EmptyState`, `ErrorState` and
  `DataTableTanstack` already use, and it is theme-aware because the token is:
  measured after the fix at `oklch(1 0 0)` light and `oklch(0.215 0.02 260)`
  dark.

  `border-border` is half the fix on its own. A bare `border` resolves to
  `currentColor` in Tailwind v4, so this hairline was being drawn in
  full-strength foreground — `oklch(0.24 0.016 85)` light, `oklch(0.93 0.01 240)`
  dark — where every other bordered surface in the package draws the border
  token at `oklch(0.86 0.01 85)` / `oklch(0.3 0.02 260)`. `overflow-hidden`
  comes with the surface as it does on every sibling: a row's
  `hover:bg-muted/50` otherwise paints square corners over the radius, which was
  invisible only while there was no surface to paint over.

### Added

- **A gate for the defect class: `src/test/bordered-surface.test.ts`.** No
  other check in this repo can see a container that draws a border and paints
  nothing. It type-checks, it renders, all 387 unit tests pass,
  `theme-coverage.test.ts` is satisfied because the classes that ARE there
  compile to real rules, and a screenshot on a plain page looks correct — the
  defect only appears once the box sits on a surface it should have been
  painting itself.

  The rule is the one a person would state: a container that holds CONTENT and
  draws a border needs a surface; a control does not. So it is scoped by
  element — block-level content containers only — and never looks at a button,
  an input, a switch or a badge, whose background legitimately comes from a
  variant or a state. `tailwind-variants` bundles are followed, so `Alert`'s
  bordered base passes on the `bg-card` its variants supply. No baseline and no
  allow-list: the package sweeps clean, so a debt register would be machinery
  for zero debt, and an allow-list is what a future bare-bordered container
  would get quietly added to. What a green run does not prove is written out in
  full at the foot of the file.

## [2026.8.14] - 2026-08-26

### Fixed

- **The three library surfaces survive a 390px screen.** All of
  `LibraryBrowse`, `DocumentTable` (shared with `CollectionDetail`) and
  `DocumentDetail` were laid out for a desktop only, which the first consumer
  found the moment it drove them at phone width. Three separate faults, one
  class:
  - `LibraryBrowse`'s facet rail was `hidden md:block` with nothing to reveal
    it, so below `md` the whole of filtering was simply absent — no drawer, no
    disclosure, no way to reach a facet at all. A `Filters` button now
    discloses the rail below `md` and reports its state through
    `aria-expanded`; the rail is unchanged from `md` up, and the button does
    not render when there are no facets to disclose. It is the only state this
    component owns, and a disclosure is presentation rather than a filter, so
    the page still owns every selection.
  - `DocumentTable` rendered all four columns at every width, so a real
    catalogue took the table to 1,612px at 390px and every row scrolled
    sideways inside its own scroller. Tags now drop below `xl` and Collections
    below `lg` — the same breakpoints the raw-table idiom's `TH_HIDDEN_UNTIL_XL`
    already used — and the title cell takes `max-w-0` with a `truncate`d link
    carrying its full text as a `title`. The two go together: a bound with no
    truncate overflows UNDER the next cell, which then swallows the link's
    clicks, and truncate with no bound never shrinks at all.
  - `DocumentDetail`'s identity list had `truncate` on values that could never
    shrink: a grid or flex item defaults to `min-width: auto`, so a 64-character
    content hash and a filesystem path stretched the card to 1,124px inside a
    390px screen and pushed every VALUE off the side, leaving the labels alone
    on it. `min-w-0` on the grid and each of its cells, `shrink-0` on each
    label, and a `title` on each value so the truncated text stays readable.

## [2026.8.13] - 2026-08-22

### Fixed

- **`SearchResults`' `results` prop no longer collides with the legacy HTML
  `results` attribute.** svelte/elements declares `results?: number` on every
  element, and 2026.8.12's published prop type intersected with it into
  `number & LibrarySearchResult[]` — a type no caller can satisfy, so any
  consumer running svelte-check went red at the call site. The inherited key
  is now omitted from the spread attributes.

## [2026.8.12] - 2026-08-22

### Added

- **The four fixed-prop library components: `LibraryBrowse`, `CollectionDetail`,
  `DocumentDetail`, `SearchResults` (#30).** The other half of the shared
  library UI, beside `SchemaForm`'s schema-driven half. The split rule is
  settled: configuration is schema-driven because its shape changes; library
  data is fixed components because its shape is stable.

  All four render plain props the app maps its own API responses into
  (`LibraryDocument`, `LibraryFacet`, `LibraryCollection`,
  `LibraryDocumentDetail`, `LibrarySearchResult`, exported from
  `@poodle64/ui/library-browse` and re-exported beside each component). The
  package holds no HTTP client, no endpoint string, and no knowledge of any
  backend or consuming app; links are the app's own via `documentHref` /
  `collectionHref` / `resultHref`, the same reasoning that has `AppShell` take
  `currentPath` as a prop. That is what lets the backend be replaced without
  touching a consumer, and it is not negotiable for convenience.

  Three are generalised from the library app's Console views; `SearchResults`
  is designed, not extracted — a ranked retrieval answer with the matched
  passage highlighted in a tint of the consumer's own accent, a source chip,
  mapped state, and a mono tabular relevance figure. Everything composes from
  what already ships: `detail-panel`, `panel`, `stat-list`, `empty-state`,
  `error-state`, `loading-state`, `status-badge`, `badge`, `button`, `input`
  and the `table` primitives; the one internal addition is the shared
  catalogue table `LibraryBrowse` and `CollectionDetail` both render, so the
  two surfaces cannot drift apart.

  Verified the way `SchemaForm` is: jsdom suites for prop handling and the
  empty/loading/error states, and a driven-browser pass
  (`?surface=library`, `?surface=search-results`) that clicks browse →
  document → collection, measures the resolved type faces, proves the 375px
  catalogue table scrolls inside its own container rather than widening the
  shell, and turns `--ds-color-primary` to show the highlight follows the
  consumer's accent.

## [2026.8.11] - 2026-08-21

### Removed

- **BREAKING: `AppShell` no longer has a `sidebar` slot, and no app has a second
  navigation column.** The slot let an app render a section's own pages beside
  the rail instead of inside it, and the estate's answer was two apps using it
  and seven not — with one of those two disagreeing with ITSELF: its Travel
  section rendered a second left-hand column while its Securities section put
  the same kind of links in a top rail. Operator ruling, 21/08/2026, on seeing
  those two modules side by side: no app supports an additional sidebar; a
  section's own pages roll out beneath it in the rail.

  `NavItem.children` (2026.8.7) is the one way in. It already discloses in
  place, auto-opens the section you are inside, and folds into the single drawer
  on a phone — which is why it won over modules-on-a-top-bar in the first place.

  A column that is not `NavItem`-shaped at all — a document's table of contents,
  a corpus tree, a filter panel — belongs in the page, as a sibling of the
  article it serves. It wants that page's breakpoints, and no other route should
  pay rail width for it.

### Fixed

- **`toItems` names each destination once.** A section that discloses its own
  pages names its landing page twice by nature: the parent row goes there, and
  the section's first child row is that same page under its own name
  ("Property", then "Dashboard"). Both rows are wanted in the rail, which
  renders them in different keyed blocks — but flattened for the command palette
  they collide, and every consumer keys the flattened list by `href`, so Svelte
  throws `each_key_duplicate` and the throw takes the palette's whole content
  with it. Measured in a consumer: ⌘K opened an empty sheet on every module
  route, and the app had to hand-filter its own nav before passing it. First
  occurrence wins, so the surviving row carries the section's own name.

### Changed

- The harness's second-`AppNav` surface moved from the removed slot into the
  page body and is now `?pagenav=1` (was `?sidebar=1`); `additivity.mjs` and
  `drive.md` follow. The nav-ink rule it pins is unchanged — a nav on the page
  keeps the page's ink while the rail follows the chrome's.

## [2026.8.10] - 2026-08-20

### Fixed

- **`PageHeader`'s actions row no longer overflows a narrow viewport.** The row
  is a flex ITEM of the header, so it carried `min-width: auto` — a floor at its
  own min-content width. Its `flex-wrap` could not get below that floor, because
  wrapping shrinks a flex CONTAINER and never its item floor. Measured at 360px
  on a consumer's index: the row rendered 408px inside a 328px parent and pushed
  64px of sideways scroll into the shell's content region.

  `min-w-0` lets it shrink so the wrap actually engages. This affected every
  consumer rendering `PageHeader` with actions, and was invisible to each app's
  own review because the offending markup is the package's.

## [2026.8.9] - 2026-08-20

### Changed

- **`AppShell`'s `brandTitle` now stands down below `sm`, leaving the mark
  alone.** On a phone the rail is gone, so the brand lockup is what the top bar
  carries — beside the menu button, the search affordance, the theme toggle and
  the identity surface. With the wordmark among them, search truncated to a
  single word at 390px, and in one app to a single letter.

  Shipped as a default because three apps had each already discovered it and
  each had written its own full `brand` override to get it, with three
  near-identical comments explaining the same 390px measurement. Two of those
  overrides additionally re-implemented the shell's own mark chrome verbatim —
  the same `size-8 place-items-center rounded-md border` span the `brandMark`
  branch already renders — so the override bought nothing but the responsive
  behaviour the shell would not give them. An app overriding a slot to re-earn
  something good is the package failing to ship it.

  Consumers using `brandMark` + `brandTitle` get this for free. The `brand`
  snippet still takes full control for a genuine lockup, but it is no longer
  the way to obtain a responsive wordmark.

## [2026.8.8] - 2026-08-20

### Changed

- **BREAKING (visual): `AppShell` now paints the house texture and offers the
  rail collapse control by default.** `texture` defaults to `'grid'` (was
  `'none'`) and `collapsible` to `true` (was `false`). Both shipped opt-in so
  their arrival moved no consumer, and the estate's answer to opt-in was
  measured across the nine stamped apps: two rails could collapse and seven
  could not, and five apps wore the texture — three of them through a
  hand-rolled `*-dotgrid` class in their own `app.css`, under three names, two
  ink variables and two grid pitches, only one of which carried the
  `background-attachment: local` that stops the floor sliding under the
  scroller. An opt-in house style measures who remembered, not what the house
  looks like. The shell shape is not an app's to pick (operator ruling,
  31/07/2026), so it is now the shell that decides.
- `texture="none"` and `collapsible={false}` remain the complete opt-outs, and
  both are gated: `none` renders the region exactly as it was before the
  feature existed, and `collapsible={false}` withdraws both the control and its
  `[` shortcut. The additivity tests now measure `grid` against `none` rather
  than against an omitted prop, since omitting it is what paints.
- The shell's own test harness stopped defaulting `collapsible` to `false`. It
  had been passing its own value, so the package default was never driven and
  the flip broke no test — the harness now forwards `undefined`, as it already
  did for `measure` and `texture`.

## [2026.8.7] - 2026-08-10

### Added

- **`AppShell` gains `searchPlacement: 'leading' | 'trailing'`** (default
  `'leading'`). Search is a global affordance, and where it sits changes what
  it reads as. `'leading'` keeps its historical position just after the
  `context` slot — so a shell that never names the prop is byte-identical —
  and `'trailing'` moves the SAME button (same
  `data-testid="ds-shell-search"`, same keyboard and aria behaviour) into the
  right-hand group with the theme toggle and identity. It is the lever for the
  shell-inversion layout: once `context` carries a module name and a view
  switcher, a search sitting beside it read as though it belonged to the
  switcher rather than being a global control. In the trailing group the
  button sizes to its clamp instead of stretching the row.

### Changed

- **BREAKING (visual): `AppShell`'s collapse control moved from the rail foot
  to the rail head, onto the brand row.** The API is unchanged —
  `collapsible` and the bound `collapsed` behave exactly as before — but every
  consuming app that sets `collapsible` will see its chrome change, and that
  is intended, not a tweak. The full-width "Collapse" row at the bottom of the
  rail is gone; in its place is an icon-only toggle at the rail's own top edge,
  right of the wordmark (`PanelLeftClose` expanded, `PanelLeftOpen` collapsed).
  When the rail is collapsed the head has no room beside the mark, so the
  toggle stacks under it, centred. The reasoning: a control that acts on the
  rail belongs at the rail's top edge, where every comparable shell puts it
  (Notion, Linear, GitHub's newer nav); the foot spent a full nav-item's width
  and vertical weight on a rarely-used control, sitting directly above the
  identity surface and competing with it; and a full-width labelled row read
  like a navigation destination rather than a control acting on the rail. The
  accessible name ("Collapse sidebar" / "Expand sidebar") and a tooltip are
  kept, and `[` now toggles the rail (shown in the tooltip), guarded so it
  never fires while focus is on an editable field.

## [2026.8.6] - 2026-08-10

### Added

- **`data-table-tanstack` column meta gains `headClass` and `cellClass`**,
  additive on top of the existing `meta.class` (which keeps meaning "both
  cells", unchanged). Each new slot reaches its own cell only, and wins over
  `class` on a conflicting Tailwind utility — `cn()` (the package's existing
  clsx + tailwind-merge helper) does the merge, nothing hand-rolled.

  Fixes a real regression: the shared table conflated the `<th>` and `<td>`
  class into one string, so a truncating column had no way to put `max-w-0`
  on the body cell alone — that class is what lets the column absorb leftover
  width and ellipsis instead of pushing every other column out of the card.
  Putting it in `meta.class` (both cells) collapsed the heading over its
  neighbour instead. The local table this component replaced already had
  separate `headClass`/`cellClass`; every consumer with a truncating column
  had been repeating an arbitrary-variant workaround
  (`meta: { class: 'w-full [&:where(td)]:max-w-0' }`) since. Now:

  ```ts
  { accessorKey: 'filename', header: 'Document', meta: { class: 'w-full', cellClass: 'max-w-0' } }
  ```

  `columnDef.meta` is also properly typed for the first time, via a
  `declare module '@tanstack/table-core'` augmentation (TanStack's own
  extension point for `ColumnMeta`) — every consumer importing `ColumnDef`
  from this package now gets autocomplete and a type error on a typo, and the
  component itself drops the `meta as Record<string, unknown>` cast it used
  to need.

## [2026.8.5] - 2026-08-10

### Added

- **`TileGrid`, an auto-filling tile grid** (`@poodle64/ui/tile-grid`,
  `master-project#241`). It emits a single
  `repeat(auto-fill, minmax(min(<min>, 100%), 1fr))` track that fits as many
  whole tiles as the width allows and collapses to one column on a phone,
  replacing the fixed `sm:grid-cols-2` every index hand-rolled — a fixed column
  count cannot use width, it can only stretch, so giving the shell a wider
  `measure` made those indexes worse rather than better. `min` (default
  `16rem`) is the one sizing knob — a denser index passes a smaller one — `gap`
  defaults to `0.75rem`, and `tag` (`'div' | 'ul'`) keeps an index its list
  semantics when its tiles are links. Tiles stay the caller's business; this
  owns the track and nothing else.

  Promoted from cadmus, its one existing consumer, because `master-project#241`
  is about to adopt `AppShell`'s `measure` prop across nine apps and each would
  otherwise re-solve filling the widened content the same way — the
  second-consumer promotion `canonical-app-shape.md` calls for, arriving nine at
  once. `AppShell` and its `measure` default are untouched: adoption stays
  per-app and deliberate.

  The `min()` wrapper is load-bearing and silently regressible — a bare
  `minmax(16rem, 1fr)` track cannot shrink below its minimum, so at 360px the
  row overflows the viewport instead of falling to one column. It renders
  identically at every other width, so nothing catches its loss visually; the
  test asserts it as a string.

- **`?surface=palette`, the palette gallery** (design-system#25), replacing the
  master project's standalone `dev/shadcn-showcase/` app. It renders the
  component set across its states plus a token swatch grid, inside `AppShell`
  so the nav ink sits on the chrome's own tinted surface, under any palette
  from `@poodle64/design-tokens`'s catalogue. The palette is applied exactly as
  a consuming app applies it, an attribute on the root element and nothing
  else, which is the claim: a palette reaches every component without any
  component knowing.

- **A per-palette contrast gate in `harness/drive.mjs`**, so `pnpm run
test:browser` now covers all twenty catalogued palettes in both modes. Per
  palette it asserts that the palette actually reaches the page (measured as a
  move from a no-palette baseline, so a block that never won the cascade fails
  rather than passing on the package's own colours), that the five status
  colours are unchanged, and that body copy, muted copy on two surfaces, the
  accent as a fill, a real `Button`'s label on its own fill, and the active,
  resting and badge nav inks each clear 4.5:1 — composited over the real
  ancestor stack, which for the nav is three layers deep. That extends #11's
  claim from three hand-written fixtures to the whole catalogue. 638 checks in
  the suite, all passing; the tightest margin is 5.24:1.

  Driven red before being kept: restoring papyrus-gold's original near-white
  foreground fails both the fill check and the real-Button check at 2.19:1 and
  exits 1, against 2.20:1 from the token package's own arithmetic gate.

### Changed

- `harness/drive.mjs`'s canvas compositing probe and its transition-disabling
  stylesheet are hoisted to module scope, now that the palette gate is a second
  consumer of both. No behaviour change to the #11 section that had them.

## [2026.8.4] - 2026-08-04

### Added

- **`AppShell` now owns the content texture**, via `texture?: 'none' | 'grid'`. It defaults to `none`, so **every existing consumer is byte-identical** and adoption is per-app and deliberate.

  `grid` paints the house atmosphere on the shell's scrolling content region: a faint dot-grid floor plus one soft accent vignette in the top-right corner.

  It exists because two apps had built that same picture separately, under two names, in two `app.css` files — and because one of them shipped it as a helper class routes opt into, which reached **four routes out of about fifteen**. Whether a given page wore the house atmosphere therefore came down to which pages someone had happened to touch, and no amount of care at the call site fixes that: a texture an app has to _remember_ to apply is not a texture, it is a coin toss with a stylesheet. That the SHELL paints it is the whole feature; the picture is the smaller half.

  | Value  | What it paints                                          | Reach for it when                                                        |
  | ------ | ------------------------------------------------------- | ------------------------------------------------------------------------ |
  | `grid` | a dot-grid floor plus one accent vignette in the corner | the app wants the house "instrument-grade" surface rather than flat page |
  | `none` | nothing at all                                          | the default                                                              |
  - **One texture rather than a menu, deliberately.** Both apps wanted the same picture and differed only on values — how dark the dots are, how the vignette is tinted, how far apart the dots sit. Those are `--ds-shell-texture-grid-ink`, `--ds-shell-texture-vignette-ink`, `--ds-shell-texture-grid-pitch`, `--ds-shell-texture-vignette-height` and `--ds-shell-texture-vignette-at`, retuned in one declaration without waiting on a release. A plain wash instead of a grid is that same declaration with the grid ink set to `transparent`, which is why it is not a second name in the union.
  - **The inks derive from the app's own `--foreground` and `--primary`**, so the grid inverts between light and dark with no per-mode override and the vignette carries the app's brand rather than a colour this package picked. Both were driven in Chromium in both schemes.
  - **It is painted on the region that SCROLLS, not on the measured content box.** `measure` caps that box, so a texture painted there would stop at the measure and read as a stripe down the middle of the page rather than as the floor the page sits on. The two props are independent and are gated as such.
  - **It is a background, not a layer, and that is the design rather than an implementation detail.** Both apps first reached for an absolutely positioned `::before` inside the scroller, which is subtly wrong three ways at once: at `z-index: auto` a positioned box paints _above_ non-positioned content, so the atmosphere tints the page instead of sitting under it — invisible only because it is faint, which is exactly why it survived in two codebases; `z-index: -1` trades that for sinking behind an ancestor's background, since neither `<main>` nor `.ds-shell` opens a stacking context; and it must be excused from hit-testing by hand. A background layer cannot be hit-tested, always paints beneath every descendant, adds no box to the flex column and opens no stacking context. **Proved, not claimed:** an opaque card photographs byte-identically with the texture on and off (8891 bytes both), while the floor beside it in the same pass does not.
  - **It travels with the content.** A scroll container's background defaults to `background-attachment: scroll`, which pins it to the border box and leaves the dots hanging motionless while the page slides over them — the easy mistake, not an exotic one, and one **no other check in this repo can see**, because the DOM is identical either way. `local` makes it the floor the page sits on. Observed at two instants: a strip of bare floor photographed either side of a 15px scroll (half the grid pitch), with `scroll` forced back on as a control where the same two photographs must come back identical. Both hold.
  - **It does not print.** A 30px dot grid prints as banding and a vignette as a corner smudge. On paper the texture is suppressed and the content region goes white — checked by emulating print media and reading the resolved background, not by reading the stylesheet. This lives in the package rather than in each app's print rules; it is the same copy both apps had already written for themselves. `html`/`body` stay the app's to decide, and an app's own print rules are unlayered so they still win.
  - **The feature adds nothing to a consumer's `:root`.** All four knobs are read through `var()` fallbacks at the point of use rather than aliased at `:root`, for the reason recorded in design-system#8: a `:root` alias holding a `var()` reference resolves once, at `:root`, where a scoped override or a scoped `.dark` wrapper below it can never reach the result. Read live on the element that paints them, one declaration moves the picture at any scope — driven in the browser rather than asserted.
  - **The vignette's corner is a knob because a gradient position is physical.** There is no logical form of `at 85%`, so an RTL app that wants the glow at the reading-start corner would otherwise have had to redeclare the whole rule to reach it. Driven at `dir=rtl`, at a 24px root font size, and under `forced-colors: active`: the texture stays painted, the region stays scrollable, and nothing gains sideways scroll in any of the three.
  - **The class and the attribute are resolved once, together**, the same guard `measure` carries since 2026.8.3: Svelte omits an attribute whose value is `null` while a class token under the same test survives, so a `texture={null}` from a loosely-typed prop bag would otherwise emit a class with no rule behind it.
  - `ShellTexture` and `SHELL_TEXTURES` are exported for an app computing the value.

### Consumer impact

**None, for anybody, without a deliberate edit.** Checked against every household frontend's actual `<AppShell` call site: eleven call sites across ten apps (milton has two layouts). No app passes `texture`, no app has a prop or nav field of that name, and no call site needs a line changed.

The additive claim is measured rather than argued, and — new in this release — **reproducible on demand rather than recorded as prose**. The cross-build diff had been done by hand for `level`, for `children` and for `measure`, each written up as a paragraph nobody could re-derive; adversarial review correctly called that an unverifiable claim as shipped. It is now `harness/additivity.mjs`, committed:

```sh
node harness/additivity.mjs ui-v2026.8.3
# 15 surface/viewport pairs, 105 compared fields (including the screenshot hash)
# IDENTICAL on every field and every pixel — the change is additive.
```

It builds the package at any base ref in a throwaway git worktree, renders the five surfaces an existing consumer already has (`shell`, `shell&sidebar=1`, `overflow`, `nested`, `measure&measure=page`) at 2560px, 1440px and 360px, and diffs the whole `<main>` subtree's `outerHTML`, both attribute sets, `<main>`'s computed background shorthand and box properties, the content box's computed `max-width`/margins/padding, eight geometry numbers, and the rendered screenshot. It exits non-zero on any difference and names the field. Driven red against `ui-v2026.8.0` before being kept: 19 differences, correctly attributed to `nested` and `measure`, which is what a release two features back should look like. It is deliberately not in `pnpm test` — it installs and builds a second copy of the package, so it is minutes rather than seconds, and it is meaningful only on a change claiming to be additive.

Both halves are permanent gates rather than a one-off. `src/test/app-shell-texture.test.ts` holds the DOM half under jsdom, and was driven red twice before being kept — once by forcing the texture on unconditionally, once by moving the class onto the measured box — so it gates rather than describes. `harness/drive.mjs` holds the resolved-paint half in a real browser at 2560/1440/360px, including `texture="none"` passed explicitly landing where omitting it lands.

Verification is 27 new browser checks and 9 jsdom cases. jsdom deliberately asserts none of the painting: it returns an empty string for `background-image` whether the stylesheet was imported or not, resolves no `color-mix()`, computes no `background-attachment`, and has no scrolling to observe a texture travel with, so a unit test there would pass against a build whose stylesheet was never imported. The first run of the new browser checks failed five of them and every failure was in the harness rather than the package — an empty flex child shrinking to zero so the page never scrolled, and a drawer hit-tested mid-animation; both are recorded where they were fixed.

**On `mainClass`.** The pre-existing seam is untouched and still composes, still last in the merge so an app's own utility wins. Its docstring no longer advertises "a background texture class", because that is precisely the pattern this release replaces.

## [2026.8.3] - 2026-08-04

### Added

- **`AppShell` now owns the content measure**, via `measure?: 'prose' | 'page' | 'wide' | 'full'`. It defaults to `full`, so **every existing consumer is byte-identical** and adoption is per-app and deliberate.

  It exists because "content is always full-width" (2026.8.0) did not remove the width decision, it pushed it down into every page. Surveyed at 2560px, one consumer had six distinct caps across nine routes — each a hand-written `mx-auto max-w-*` at the top of a `+page.svelte`, none wrong on its own, no two agreeing — between them using 15% to 79% of the width available. A sweep of the estate found the same shape everywhere: **42 hand-rolled caps across 34 page files, spanning eight different `max-w-*` values** — `max-w-5xl` ×11, `max-w-3xl` ×9, `max-w-4xl` ×6, `max-w-2xl` ×6, `max-w-md` ×5, `max-w-7xl` ×2, `max-w-6xl` ×2, and a bespoke `max-w-reader` ×1. Counted mechanically and reproducibly: a `class` attribute combining `mx-auto` with any `max-w-*` utility, in a `+page.svelte`, across the ten apps that consume this package (cadmus 18, milton 18, tapestry 3, portcullis 1, godswood 1, earworm 1; the remaining four have none). Not every one is a page-root cap — a handful sit on an empty-state block or a diagram wrapper — but that is the point rather than a caveat: nobody can tell which are deliberate. That is not a shell shape, it is a guess per page. `measure` makes it one decision, taken once, in the layout.

  | Value   | Width    | For                                                                  |
  | ------- | -------- | -------------------------------------------------------------------- |
  | `prose` | `72ch`   | long-form running text: documentation, an article, a policy, a guide |
  | `page`  | `80rem`  | an everyday page: a form, a detail view, settings, a wizard          |
  | `wide`  | `120rem` | an index or a dashboard: card grids, tables, charts, board columns   |
  | `full`  | no cap   | a canvas that should use the whole panel. The default                |
  - **The 80rem tier is `page`, not `default` as briefed.** A value literally named `default` that you do NOT get by default is a trap a reader falls into exactly once, and the prop's default is `full` — the additivity guarantee depends on it. It is also not `standard`, a name this package already retired in 2026.7.11 for saying nothing.
  - **Why `prose` is a tier rather than the narrow end of `page`**, measured rather than asserted: at 2560px uncapped, the same paragraph runs to **311 characters per line**, against an accepted band of 45–90 for continuous text. `prose` puts it at 80. A shared measure that let running text span a 4K panel would be worse than the hand-written caps it replaces, and worse everywhere at once. It is stated in `ch` rather than `rem` deliberately — a reading measure is a count of characters, so it tracks whatever face and size the app actually set; `page` and `wide` are page frames, so they are lengths.
  - **The tiers are CSS custom properties** (`--ds-shell-measure-prose|page|wide`, alongside `--ds-shell-rail-width`), so an app retunes one in a single declaration without waiting on a release.
  - **A cap is a ceiling, never a floor.** Driven at 1440px, `page` and `wide` measure identically to `full` (1192px): a measure never narrows a window that was already narrower than the tier.
  - **The cap is the border box**, so `padded` spends its inline padding inside the measure — the same arithmetic as the `mx-auto max-w-4xl px-6` idiom it replaces. This keeps the content box ONE element; a second wrapper to put padding outside the cap would break additivity and every consumer selector reaching `[data-slot="app-shell-content"] > *`. `padded` is otherwise untouched.
  - The cap is applied by `.ds-shell-measure[data-measure]` in `styles.css`, not by an arbitrary `max-w-[var(…)]` utility on the component: an arbitrary utility only exists if the consumer's own Tailwind build happened to scan the file spelling it, whereas the stylesheet is imported by every consumer as a condition of using the package. At `full` the class and the attribute are both absent rather than set to a no-op.
  - **The class and the attribute are resolved once, together.** Two independently-worded guards read as symmetric and were not: Svelte omits an attribute whose value is `null` while a class token under the same test survives, so `measure={null}` — which the type forbids, but a loosely-typed prop bag, a spread config or a nullable route field still delivers — emitted `ds-shell-measure` with no `data-measure` and therefore no rule behind it. Visually harmless, but it is exactly the DOM contract the additivity gate states. Found by adversarial review, which proved it by rendering the compiled expression through `svelte/server`; both now read one derived value, and a jsdom case pins it.
  - `ShellMeasure` and `SHELL_MEASURES` are exported for an app computing the value.

### Consumer impact

**None, for anybody, without a deliberate edit.** Checked against every household frontend's actual `<AppShell` call site at release: eleven call sites across ten apps (milton has two layouts; bragi and thoth consume primitives but mount no shell). No app passes `measure`, no app has a prop or nav field of that name, and no call site needs a line changed.

The additive claim was measured rather than argued, the same way 2026.8.1's was. `dist` and the harness were built at the pre-change commit and the `shell`, `overflow` and `nested` surfaces captured at 2560px, 1440px and 360px; the capture was then repeated on this build. Compared per surface/viewport pair: the whole `<main>` subtree's `outerHTML`, the content box's class string, its complete attribute set, its measured width, its offset inside `<main>`, and its computed `max-width`, `margin-left`, `margin-right` and padding. **All nine pairs identical on all ten fields** — the same markup and the same numbers, not merely no visible difference.

Both halves of that are now permanent gates rather than a one-off: `src/test/app-shell-measure.test.ts` holds the DOM half under jsdom (and was driven red by forcing the class on unconditionally, so it is a gate rather than a claim), and `harness/drive.mjs` holds the pixel half in a real browser at 2560/1440/360px, including `measure="full"` passed explicitly landing where omitting it lands.

The character band is font-robust rather than tuned to this machine, which matters because CI resolves a different fallback face than a developer's Mac. It was driven across eight faces at 2560px: the box moves 92px (668.16px on Avenir Next, 640.69px on the Linux-ish stack, 576px on Times New Roman) while characters per line move five (80, 80, 75). The cap and the glyph advance scale together, which is the property that earns `ch` for this tier. `readGeometry` awaits `document.fonts.ready` before measuring and reports the resolved family beside the count — a no-op today, since the harness ships no `@font-face`, and there so that self-hosting a face later surfaces as a readable number rather than a flake.

Verification is 25 new browser checks and 7 jsdom cases. jsdom deliberately asserts none of the widths: it resolves `max-width` to the unresolved `var()` literal, resolves `ch` against a font it never loaded, and reports every rect as zero, so a unit test there would pass against a build whose stylesheet was never imported. The widths are measured in Chromium — `72ch` proved against a probe sized in the same unit in the box's own face (668.16px both), 80rem and 120rem against the root font size the document actually resolved, centring proved from equal left/right gaps, and no tier introducing sideways scroll at 360px.

**On the 31/07/2026 ruling.** 2026.8.0 removed `variant` and `content` under a recorded operator ruling that apps "do not choose variants, content modes, or spacing". The one-composition half of that stands and is untouched. The content-width half is deliberately revisited here on the measurements above, and `measure` is not the old `content` prop returning: `content` defaulted to a cap and offered an app a look, whereas `measure` defaults to no cap, names its tiers for the kind of page rather than for a size, and exists to take the width decision away from pages rather than to hand a choice to apps. The component docstring and README no longer claim content is always full-width.

## [2026.8.2] - 2026-08-04

### Fixed

- **A nested child that IS the current page no longer leaves its parent claiming to be the current page too.** In the commonest nesting shape there is — a parent at `/education` with a child at `/education/two` — the parent's own prefix match fired as well, so both rows carried `data-active`, both rendered a `.ds-nav-indicator` edge bar, and both carried `aria-current="page"`. Two elements with `aria-current="page"` is an ARIA defect on its own, and visually the rail could no longer say where you were. Shipped in 2026.8.1; **any consumer adopting `children` should take 2026.8.2 instead**. Consumers with no `children` were never affected — `hasActiveNavChild` is false for a childless item, so the flat rendering is byte-identical either way, and the additivity gate holds.

  `within` is now computed first and suppresses `active`. What the parent keeps is exactly the section-root behaviour prefix matching was added for: on its own page, or on a page beneath it that no child row claims, it is still the active row.

  Found by adversarial review rather than by the suite, and both gates that should have caught it had been written to and missed — recorded here because the miss is the more useful half. The jsdom test only exercised children living at their own top-level routes, where the parent's prefix never matched and the bug could not fire; the browser check counted `aria-current` inside the disclosure panel, so it was structurally incapable of seeing the parent link outside it. Both are fixed and both were driven red against the 2026.8.1 build before being kept: three jsdom cases (a child that is the page, a page beneath the parent that no child claims, and the parent's own page), and a browser check counting `aria-current`, `data-active` and indicators across the whole nav.

### Changed

- Keyboard activation of the disclosure control is now driven in a real browser (Enter and Space, both asserted), along with Escape returning focus to the control from inside an open group. jsdom implements no activation behaviour for a `<button>`, so the unit test there had been dressing a synthesised click as a keyboard test; it now asserts only what that environment can actually prove — that the control is a real, focusable `<button>`.

## [2026.8.1] - 2026-08-04

### Added

- **A nav item can disclose its own children in place**, via `children?: readonly NavChildItem[]` on `NavItem`. An app whose sections have their own navigation had nowhere to put it inside the rail, so the observed workaround was modules in `nav` and the current section's pages in the `sidebar` snippet — two left-hand columns on a desktop. The alternative shape (modules along the top bar, rail for the current module) was rejected on mobile: it leaves two navigation surfaces that both need collapsing and both want the same hamburger, where one nested tree collapses to one drawer. Fully additive; an item with no `children` renders and behaves exactly as it did.
  - **The parent stays a destination.** Its label navigates as it always did; a separate chevron button carries `aria-expanded`/`aria-controls`. Folding both into the link cannot be made honest — `aria-expanded` on something that navigates away announces a state the user never observes — and making the label expand-only would silently change what `href` means the day an app added children to an item that already had one, which is the break this release claims not to have.
  - **Expansion follows the path, until a toggle overrides it.** A group holding the current page is open on first paint with nothing clicked, derived rather than stored, so it is also correct after a palette jump, a back button, and on the server. A deliberate toggle overrides that default for the life of the shell (in a SvelteKit layout, the session): an untouched group still opens as you walk into it, while a group you made a decision about keeps your decision. Nothing is written to storage — a shared package writing to a fixed key would collide with the app's own, and with itself on a page rendering two navs.
  - **One level, enforced by the type.** `NavChildItem` is `NavItem` minus `children`, so a second nesting is a `svelte-check` error where the nav is authored rather than a runtime complaint after the tree is written. The rail is 15.5rem and each level costs an indent; by depth three the label has less room than the chevron beside it.
  - **A collapsed rail renders no tree and no disclosure control** — 3.5rem of icons cannot hold one, and the alternative (a hover flyout) is a second interaction surface with its own positioning, touch and focus story. The children are absent from the document rather than `sr-only`, which would be the dead affordance this package treats as worse than a missing one; the parent stays an icon-only link to its own page, and the way back is the Collapse control the user just used.
  - **Escape closes the group focus is inside** and returns focus to the chevron, and is swallowed only when it actually closed something — so Escape elsewhere still reaches the shell and shuts the mobile drawer.
  - `toItems` now flattens children too, each parent followed by its own, so a nested page is reachable from `CommandPalette`. A nav with no children flattens exactly as before. `navChildren` and `hasActiveNavChild` are exported alongside it.
  - A parent whose section holds the current page but whose own `href` does not match carries `data-within="true"`, lifting its ink only. The tint, the weight and the edge bar stay reserved for the row that IS the page, so two rows never both claim to be current. This only fires where a section's children live at their own top-level routes. **The claim that "two rows never both claim to be current" was false as shipped in this release, and the reasoning that follows it is the mistake:** the ordinary nested-path case was NOT covered — prefix matching lit the parent alongside its own active child. Corrected in 2026.8.2.

### Fixed

- **The mobile drawer no longer inherits the rail's collapsed state.** The rail and the drawer are one element carrying one `collapsed` state, so a user who collapsed the rail on a desktop and later opened the menu on a phone was handed a 3.5rem icon-only drawer with no way out — the Collapse control is `md:flex` and does not render at that width. Pre-existing, and independent of nesting; found while building it, and worth fixing on its own terms since with `children` the phone would additionally have lost the sub-navigation entirely. `mobileNavOpen` implies narrow (the shell's own `matchMedia` effect earns that invariant), so a legitimate desktop collapse is unaffected.

### Consumer impact

Checked against every household frontend's actual `<AppShell` call site at release: eleven call sites across ten apps (milton has two layouts). No consumer needs a line changed. Three pass `collapsible` and so can reach the drawer bug fixed above; the trigger is a viewport crossing below `md` while the rail is collapsed (a narrowed window, a tablet rotating to portrait, a split view), not a phone as such — a phone browser is a separate browser and never sees a desktop's collapse.

| App (layout)         | `@poodle64/ui` spec | What it passes as `nav`                                                                                  | Fix at bump | What changes on screen                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------- | -------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| cadmus (protected)   | `^2026.8.0`         | `NavItem[]` derived from `workbenchSections`, plus a `sidebar` snippet per section                       | none        | nothing yet. This release is what lets cadmus move per-section navigation out of `sidebar` and onto `children`, in its own repo — but only partly; see the limit below                                                                                                                                             |
| godswood (protected) | `^2026.7.7`         | `primaryNav()` modules, with `moduleNav()` groups appended on mobile, plus a `ModuleColumn` in `sidebar` | none        | the drawer is full-width, not icon-only, once narrow with the rail collapsed. Persists its collapse to `localStorage`, so that state survives a reload on the same browser. Same latent consolidation as cadmus: its mobile branch concatenates module groups onto the nav precisely because nesting did not exist |
| portcullis (app)     | `^2026.7.7`         | `NavGroup[]`                                                                                             | none        | as godswood — also persists its collapse to `localStorage`                                                                                                                                                                                                                                                         |
| milton (admin)       | `^2026.7.7`         | flat `adminNavItems`                                                                                     | none        | same fix, but narrower reach: its collapse is per-mount `$state` with no persistence, so only an in-session resize below `md` could ever have hit the defect                                                                                                                                                       |
| milton (protected)   | `^2026.7.7`         | `navFor(isAdmin)`                                                                                        | none        | nothing                                                                                                                                                                                                                                                                                                            |
| eight                | `^2026.7.8`         | flat `navItems`                                                                                          | none        | nothing                                                                                                                                                                                                                                                                                                            |
| earworm              | `2026.7.8` (pinned) | flat `navigation`                                                                                        | none        | nothing                                                                                                                                                                                                                                                                                                            |
| seshat               | `^2026.7.7`         | flat `navItems`                                                                                          | none        | nothing                                                                                                                                                                                                                                                                                                            |
| fixxxer              | `2026.7.8` (pinned) | a single-entry `navItems`                                                                                | none        | nothing                                                                                                                                                                                                                                                                                                            |
| tapestry             | `^2026.7.7`         | `NavGroup[]` typed against tapestry's OWN local `NavItem`/`NavGroup` interfaces, not this package's      | none        | nothing. Its local types are structurally assignable and unaffected by a field added here                                                                                                                                                                                                                          |
| mission-command      | `^2026.7.10`        | `NAV_GROUPS`                                                                                             | none        | nothing                                                                                                                                                                                                                                                                                                            |

The additive claim was also measured rather than argued: the nav component was rendered with a childless nav on the pre-change build and on this one, and the two DOMs are identical apart from Svelte's own invisible block-marker comments — same elements, same classes, same attributes, in the same order, expanded and collapsed. A gate in `app-nav-nested.test.ts` now holds the half of that a test can hold permanently.

No consumer uses `children` as a key on a nav item or in any nav-shaped interface, and every `items` key in every consumer's nav config decorates a genuine group wrapper rather than a leaf, so neither the new field nor `isNavGroup`'s `'items' in entry` narrowing changes how any existing nav is read. Two nuances found in the same sweep, neither a break: `milton`'s `MiltonNavItem extends NavItem`, so `children` flows through to it automatically; `tapestry` declares its own `NavItem`/`NavGroup` and never imports this package's, so it is immune to this release and will stay unable to nest until it migrates.

**What one level does not cover.** The brief for this change described a section as "a real page with fifteen topics beneath it", which is one level. Cadmus's actual Education column is deeper than that: a flat link block, then topic GROUPS under sub-headings, then a collapsible topic, then the modules inside it. Only the topic level lifts into the rail; the sub-headings and the module list do not, and `children` is a flat list with no heading of its own. That is a deliberate limit rather than an oversight — a third level leaves roughly 128px for a label in a 15.5rem rail, about fifteen characters — but it means absorbing such a column is a real information-architecture change in the consuming app (the deepest level moves onto the section's own page), not a lift-and-shift. `sidebar` remains the right home for a column that is not `NavItem`-shaped at all: cadmus's Marketplace, Strategy and ID26 columns render document trees and tables of contents, and nesting does not obsolete them.

`earworm` and `fixxxer` are hard-pinned rather than caret-ranged, so they will not see this release until they choose to.

## [2026.8.0] - 2026-08-01

### Removed

- **BREAKING: `AppShell`'s `variant` (`'rail' | 'header'`) and `content` (`'full' | 'wide' | 'standard' | 'prose'`) props are removed.** Operator ruling, 31/07/2026: every household app renders one shell shape, a permanent side rail/drawer carrying primary navigation plus a real top navbar (search, leading/actions, theme, identity), content always full-width. A consumer passing either prop gets a `svelte-check` type error on bump; delete the prop, nothing else changes. This supersedes the `content="standard"`→`"prose"` alias work landed in 2026.7.11 — that whole content-ceiling mechanism is gone.
- **Identity placement**: `identity` now renders exactly once, at the end of the top navbar's trailing slot (previously the `variant="header"` position). The brief for this change also listed "identity foot" as part of the rail behaviour being kept — taken literally that would render the same consumer-supplied `identity` snippet in two chrome regions at once, which conflicts with this component's own established, tested principle of never rendering a consumer slot twice (duplicated `id`s, test hooks, and interactive controls). Resolved by keeping `identity` in the top bar only and dropping it from the rail foot entirely. An app that relied on `variant="rail"` rendering identity in the rail foot will see it move to the top bar on bump.
- The top navbar now always renders with its full border/background/chrome — previously a near-empty "ghost strip" under `variant="rail"` on desktop, since it carried no identity and no visible nav. This is a visual change for every current `variant="rail"` consumer even though no prop of theirs needs editing.
- The two `styles.css` classes the composition change orphaned are deleted: `.ds-shell-panel` (the old header-variant mobile disclosure panel, with its `ds-panel-in` keyframes and its reduced-motion and chrome-ink selector entries) and `.ds-nav-horizontal` (the top-bar nav row's underline indicator and gap override). No component has rendered either class since the props were removed; the comment and README prose describing the horizontal underline and the disclosure panel are corrected with them. Nothing sanctioned styles against these classes, so no consumer loses behaviour it was entitled to.

### Consumer impact

Checked against every household frontend's actual `<AppShell` call site at release: ten call sites across nine apps (milton has two layouts). "Fix at bump" is the whole code change; everything else is behaviour the shell now provides without being asked.

| App (layout)         | Passes today                             | Fix at bump       | What changes on screen                                                                              |
| -------------------- | ---------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------- |
| earworm              | `variant="header"`, `content="wide"`     | delete both props | nav moves into the new permanent rail; the 120rem content cap is gone (full-width)                  |
| eight                | `variant="rail"`, `content="full"`       | delete both props | top navbar gains its full chrome (was the ghost strip); content already full-width                  |
| fixxxer              | `variant="header"`, `content="standard"` | delete both props | gains the rail; the 80rem cap is gone (full-width)                                                  |
| mission-command      | `variant="rail"`, `content="standard"`   | delete both props | navbar gains full chrome; the 80rem cap is gone; `identity` moves from the rail foot to the top bar |
| seshat               | `variant="header"`, `content="standard"` | delete both props | gains the rail; the 80rem cap is gone (full-width)                                                  |
| godswood (protected) | neither prop                             | none              | navbar gains full chrome; `identity` moves from the rail foot to the top bar                        |
| milton (admin)       | neither prop                             | none              | navbar gains full chrome; `identity` moves from the rail foot to the top bar                        |
| milton (protected)   | `variant="header"`                       | delete the prop   | gains the rail; `identity` already in the top bar                                                   |
| portcullis (app)     | neither prop                             | none              | navbar gains full chrome; `identity` moves from the rail foot to the top bar                        |
| tapestry             | `variant="rail"`                         | delete the prop   | navbar gains full chrome; `identity` moves from the rail foot to the top bar                        |

## [2026.7.11] - 2026-07-31

### Changed

- **`AppShell`'s `content="standard"` is renamed `content="prose"`.** Operator ruling, 31/07/2026: `"standard"` read as though it were the default, but it was always the 80rem-capped, reading-weight mode; `"prose"` says what it actually is. `"standard"` is kept as a deprecated alias mapping to the identical `mx-auto w-full max-w-[80rem]` class, purely so an existing caller's rendering does not change until it opts into the new name. The **default stays `content="full"`** (`w-full`, no max-width cap): it always has been, since the shell's very first commit (`c43cc60`) — this was never a fluid-vs-capped default flip, only the capped mode's name catching up to what it is. `"wide"` (120rem) is unchanged.

  Consumer impact, checked against every household frontend that renders `AppShell`: every one is unaffected by this release. `earworm` (`content="wide"`) and `eight` (`content="full"`) pass an explicit value untouched by the rename. `fixxxer`, `mission-command` and `seshat` pass `content="standard"`, which keeps rendering the identical 80rem cap via the alias. `godswood`, `milton` (both layouts), `portcullis` and `tapestry` pass no `content` prop at all and have always rendered full-width, unchanged by this release. `mission-command`'s own capped rendering, the one that prompted the ruling, is its own explicit choice and stays exactly as it is until `mission-command` itself chooses to switch to `content="full"` or drop the prop; that is a change for `mission-command`'s repo, not this package.

### Docs

- **`README.md` records `variant="header"` (top navbar) as the household standard** for `AppShell`, with `variant="rail"` a recorded per-app exception. The component's own default stays `"rail"` (unchanged): flipping every app's nav orientation on a patch bump would violate least-surprise for everything already relying on the current default. The standard is enforced by rule and by each app's own explicit prop, not by the component default.

## [2026.7.10] - 2026-07-31

### Added

- **Four new console-dashboard primitives, promoted from mission-command**: `arc-gauge`, `bar-row`, `scorecard` and `sparkline` (design-system#15, master-project#230 Finding 5). mission-command was the only household app still hand-rolling dashboard chrome instead of consuming this package; these four had no equivalent here, so its local copies were untested and unreachable by an upstream fix. Each is generalised only as far as mission-command's real call sites already needed, not speculatively:
  - `arc-gauge` — a radial capacity/percentage ring. Its `tone` prop is a named 3-member subset of the shared `Status` vocabulary (`Extract<Status, 'success' | 'warning' | 'error'>`), using the same names the rest of the package uses rather than the source's abbreviated `ok`/`warn`/`err` — info/neutral stay out because nothing calls them today. `size` now also sets the SVG's `width`/`height` attributes explicitly (previously relied on ambient sizing), making the source's own stated intent — the size IS the ring's physical footprint — literal rather than incidental. The embedded percentage/unit-label glyphs stay at the source's literal 10 and 5.4 SVG user-unit sizes: they are graphic annotations scaled by the viewBox, not CSS/DOM running text, so the household's ~0.75rem type floor does not apply to them — documented at the point of use so a future edit does not "fix" them into a floor violation of the ring's own established geometry.
  - `bar-row` — a labelled horizontal bar with a trailing tabular value, for a ranked list (a token-burn chart, a per-lane usage table) where a full `stat-card`/`stat-list` row would be too heavy. `color` stays a free CSS colour string rather than the shared `Status` vocabulary, since real usage already passes arbitrary per-row/per-series hues. Restyled from the source's scoped `<style>` block onto Tailwind utilities plus this package's existing `.ds-tabular` value-column utility, matching every other composed component's convention; the two raw font-size literals (0.86rem/0.84rem) both land on `text-sm`, the nearest step on the shared scale.
  - `scorecard` — a compact 0/1/2 dot-row health strip, for several independent checks read at a glance where `stat-card`'s single figure or `status-badge`'s single pill cannot represent more than one state at once. Reuses this package's own `.ds-dot`/`.ds-dot-{status}` classes instead of a second colour scale, and adds a computed `role="img"`/`aria-label` summary (e.g. `"off, on, warn"`) so the row is readable without colour (WCAG 1.4.1) — free, since it derives from the existing `scores` prop alone.
  - `sparkline` — an inline multi-series area+line trend, for a row or card with room for a trend but not a full Tier-1 chart. Ported as-is (already generalised: multi-series, caller-supplied colour per series); its internal grid-line derivation moves from a `$derived` holding a closure invoked in the template to `$derived.by`, which is the idiomatic Svelte 5 form for a multi-statement derivation and avoids recomputing an inert wrapper function every render.

  All four follow the package's composed-component conventions: kebab-case directory, `<name>.svelte` + `index.ts` exporting default and named, tokens/Tailwind only (no raw colour literals), and — where the root is a real element a consumer might need to address — the `WithElementRef<HTMLAttributes<...>>` + bindable `ref` + rest-prop-spread pattern from design-system#14. `arc-gauge` and `sparkline`'s SVG roots use the same shape without `WithElementRef` itself, since its `U extends HTMLElement` constraint cannot express an `SVGSVGElement`.

- **`StatusBadge` gains a `'primary'` status value**, additive to its own `status` prop only (`Status | 'primary'`) — the shared `Status` type itself is unchanged and stays closed at five states, so `StatCard`, `StatList` and `DataTableToolbar` are unaffected and never see it. mission-command's local `StatusBadge` carried a sixth tone, `pri`, confirmed live (a backend-sourced `RepublicItem.tone`) rather than dead code, for brand-emphasis chips — a genuinely different semantic axis (brand emphasis, not a health state) from the other five. Backed by two new rules in `styles.css`, `.ds-chip-primary`/`.ds-dot-primary`, keyed off `--ds-color-primary` next to the existing five-state block, whose doc comment now states plainly that `primary` is a `StatusBadge`-only extension.

## [2026.7.9] - 2026-07-31

### Added

- **`DetailPanel` takes `titleFace?: 'mono' | 'display'`** (defaults to `'mono'`, unchanged), so a consuming app whose titles are names rather than machine values — a hostname, a key — is not forced into the monospace face (design-system#9). No prop, slot or token previously reached it; the only route was a per-app CSS override of a package internal, or a fork. A closed choice on the component, the same shape as `AppDialog`'s `size` or `AppShell`'s `content`, so the face stays a design-system decision rather than a free-form class escape hatch. Additive: omitting it is unchanged from today.
- **A nav item can now claim additional path prefixes beyond its own `href`**, via `matchPrefixes?: string[]` on `NavItem` (design-system#10). Flat navigation — every section's children under the section's own path — already worked; this covers a section whose children live at their own top-level route (a "browse" list whose detail pages sit at a short URL rather than nested under the list), where the rail previously went dark on a page reached from its own nav item. Each prefix matches exactly like `href` does (prefix, with the same path-segment boundary as the existing `+ '/'` check), and independently of `href` being forced to exact at `/` — a root item can still claim a second, unrelated section. Additive: an item with no `matchPrefixes` is unaffected.
- **`PageHeader`, `StatCard`, `StatList`, `Panel`, `DetailPanel`, `ContextColumn`, `EmptyState`, `ErrorState` and `LoadingState` now spread rest props onto their root element** (design-system#14) — `class`, `id`, `aria-*`, `data-*`, and anything else an adopting app needs to identify or style an element, exactly as the primitives (`Card`, `Button`, `Table.Root`, …) already do. `class` merges with the component's own layout classes (`cn()`) rather than replacing them; every other attribute passes straight through. Each also carries a bindable `ref` to the root element, matching the primitives' idiom. Fully additive: a caller passing nothing sees no change.
- **`ContextColumn` takes `ariaLabel`.** Its `<aside>` had no accessible name, so it was exposed as a bare "complementary" landmark with no way for an app to distinguish it from any other. Additive; omitting it is unchanged from today.
- **`AppShell` takes `navLabel`** (defaults to `"Primary"`, matching today's behaviour), forwarded to every place the primary nav landmark renders: the rail/drawer `AppNav`, the header variant's inline horizontal nav, and the header variant's mobile disclosure panel's `AppNav`. Previously `AppNav`'s own `label` prop existed but `AppShell` never forwarded it, so an app replacing its own labelled landmark with the shared shell silently lost the name.

### Changed

- The resting nav label's AA contrast check in `harness/drive.mjs` flips from recorded to asserted (design-system#13, fixed upstream in `@poodle64/design-tokens`'s `muted-foreground` token): now 5.03–5.08:1 in light mode, 6.53–6.58:1 in dark, against the shell chrome surface — was 3.62:1 in light mode before the token moved.

### Fixed

- Scoped theming (design-system#8). `bg-card`, `bg-popover`, `bg-muted`, `bg-accent`, `bg-secondary` and `border-input` now re-resolve against a scoped `--ds-color-*` override or a scoped `.dark` wrapper, not just at the page root. Previously each utility read a bare shadcn name (`--card`, `--popover`, …) declared once at `:root`; that name froze at its root-level value and never re-evaluated for a subtree override or a scoped `.dark` class below it. Each theme registration is now a fallback chain — `--color-card: var(--card, var(--ds-color-surface-2))` — so the bare name, if an app sets it, still wins (unchanged, additive); if it is unset (the default, and every app today), the utility resolves the live `--ds-color-*` token instead of a frozen alias.
- `.ds-skip-link` and `Sonner`'s CSS-variable bridge (`--normal-bg`/`--normal-text`) read `--popover`/`--popover-foreground` through the same fallback, for the same reason — they consume those names directly, outside the Tailwind theme mapping.

### Changed

- `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--secondary`, `--secondary-foreground`, `--muted`, `--accent`, `--accent-foreground` and `--input` no longer carry a default declaration in `:root`; they are pure by-name override hooks now, consumed only via the fallback chains above. An app that never set these is unaffected (the fallback supplies the same default value as before); an app that already overrides one by name is unaffected (still wins). See `@poodle64/design-tokens`'s own changelog for the companion, **breaking** change to `--color-*`-by-name override on the keys that package registers (`--color-background`, `--color-primary`, etc.) — this package's own bare-name levers (`--card` etc.) are unaffected by that.

## [2026.7.8] - 2026-07-29

### Fixed

- **`AppShell` painted the active nav label in `--ds-color-primary`, so an app whose brand hue is light shipped an unreadable nav entry** (#11). Measured in Chromium from resolved computed colours, composited over the surfaces the label actually sits on: a warm amber brand read **1.90:1**, a saturated blue **2.87:1**, against a 4.5:1 floor. The package default cleared it by 0.05. The nav's count badge was worse still, at **1.73:1** under the amber palette and **3.72:1** on the package default, because it sits on the active row's tint as well as its own.

  The framing matters more than the numbers. `--ds-color-primary` is the one token this package invites every app to override, and the only constraint stated where an app picks it is that it clear AA against its own `-foreground` pair: the **fill** case, primary as a background with text on top. Both failing palettes cleared that comfortably (7.69:1 and 5.00:1) and were illegible anyway. Consuming the token as **ink** on the chrome was a second, stricter requirement that nothing documented and that constrains a brand hue far more tightly than the stated rule implies. Every app picking a light or high-lightness hue inherited it silently.

  So the shell stops asking a colour it does not control to be legible text. The active row's ink is now the chrome's own foreground, whose legibility the app's palette is **already** obliged to guarantee, so the fix inherits an existing contract instead of inventing a new one. No app is told to repaint its brand. Light mode now measures **12.60–13.97:1** across all three fixture palettes and both variants; dark mode, which never failed, moves from 6.05–8.21:1 to 12.45–13.13:1.

  The brand is not lost, it moves to where it is not text: the 12% tint, the rail's edge bar, the header's underline. Those keep `--primary` at full strength deliberately. WCAG 1.4.11 holds a state indicator to 3:1 only where the state is not conveyed another way, and here it is conveyed three others (the ink lifts from muted to full, the weight steps to 500, the row carries `aria-current="page"`), so the bar stays the one place an app's brand hue survives undiluted. The gate asserts that redundancy rather than trusting the argument.

  An app whose primary genuinely is legible as ink on its chrome puts it back with `--ds-nav-ink-active`, and owns the contrast knowingly. `DESIGN.md.template` now states the fill-vs-ink distinction where an app picks its hue, which was the other half of what the report asked for.

  Two alternatives were measured and lost. Deriving an accessible ink by clamping lightness in `oklch(from …)` is not sound across the gamut: a saturated green clamped to L 0.55 still lands at 3.44:1, so it trades a visible failure for a subtler one. Mixing primary into the chrome ink **is** provable (35% clears 4.5:1 for every in-gamut primary in both modes) but at that ratio the hue reads as warm or cool grey, degrading every palette that was already fine to buy safety for palettes no app has.

- **An app inverting its chrome got no effect on the nav at all.** Found by the new gate, not by the report. `--ds-shell-chrome-foreground` is the documented way to invert the rail and bar against the palette; the nav rows ignored it entirely. A custom property declared **on** an element beats one inherited **into** it, and `.ds-nav` is a descendant of every chrome surface, so the chrome re-pointing `--ds-nav-ink` was overridden by `.ds-nav`'s own declaration on the very element that consumes it. Both declarations were correct in isolation and only their placement was wrong, which is why no compiled-CSS gate could see it: the winner is a cascade fact and needs an engine. It was invisible in use too, because both sides default to the same token, so the only symptom was an app asking for an inverted chrome and getting silence. The chrome now sets a variable the nav **reads** rather than one it redeclares.

  The gate pins both halves of that rule, because it has to give two opposite answers at once: `AppNav` is also exported for a route-scoped secondary column on the ordinary page background, and that one must NOT follow the chrome — an inverted chrome would otherwise paint near-white ink on a near-white surface. The harness renders one beside the inverted rail and asserts each stays where it belongs.

### Added

- **`aria-controls` on the mobile disclosure toggle** (#12). The toggle already managed `aria-expanded` correctly and moved focus into the panel, trapped it, and returned it on Escape; what was missing was the programmatic relationship between the control and the region, which is how assistive technology offers to jump to the region rather than relying on DOM order, and how automated tooling can tell the two elements are related at all. Both variants carry it: under `variant="rail"` the reference is live from first render, because the rail and the drawer are one element; under `variant="header"` the disclosure panel is created and destroyed with the state, so the reference is present while the panel is and omitted rather than left dangling when it is not. The region id is generated per instance, so two shells on one page cannot collide with each other or with an app's own ids.

- **A real-browser contrast gate for the whole defect class** (`harness/drive.mjs`). The class is _a shared component painting a colour the consumer owns as ink_, and nothing cheaper can see it: jsdom applies no stylesheet and returns the unresolved `var(--…)` literal, so a unit test passes just as happily on a colour nothing defines, and a compiled-CSS gate proves a rule exists without ever resolving `color-mix()` over a real surface. The gate drives the built package under three palettes (the package default plus two deliberately different consumer brands, including the low-luminance-on-light amber that is the failing shape) across both themes and both variants, and asserts the resolved ratio.

  Three measurement details are load-bearing, each having produced a wrong answer first. Contrast is taken against the **composited ancestor stack**, not the page background: the active row's background is a 12% `color-mix` over the chrome and the chrome is `bg-shell/80` over the page, so the label sits on three layers and any single one of them is the wrong comparison. **Transitions are disabled** before reading, because swapping a custom property starts `.ds-nav-item`'s 150ms colour transition and `getComputedStyle` mid-flight returns an interpolated value; the first run of this gate reported the package default while believing it had applied the override. And each fixture palette is asserted to clear AA **as a fill** first, so a future edit that breaks the fixture fails as a fixture problem rather than quietly weakening the claim.

  The gate also records two numbers it does not assert, each with its reason: the brand indicator's own ratio (non-text, and redundant per the assertion above), and the resting nav label's, which is a genuine AA failure at 3.62:1 in light mode but belongs to `--ds-color-muted-foreground` in the token package rather than to this shell, and is tracked as #13.

  `src/test/nav-ink.test.ts` is the cheap structural half that runs on every `pnpm test`: it cannot report a ratio, but it catches the one-character regression that puts `var(--primary)` back, in milliseconds and without a browser.

### Changed

- **The harness follows the OS colour-scheme preference instead of claiming a default mode.** `ModeWatcher` was passed `defaultMode="dark"`, which was measurably not doing what it said: mode-watcher tracks the system preference and Chromium's default is light, so every surface in the harness had in fact been rendering **light** since the day it was written. The contrast gate has to know which theme it is looking at, so the theme is now driven by `browser.newContext({ colorScheme })` and waited on rather than assumed.

## [2026.7.7] - 2026-07-29

### Fixed

- **An overlay with more rows than fit the window ran off the bottom of it, and could not be scrolled back.** Found in the first app to adopt `2026.7.6`, by opening a select with 36 options in a real browser; it reproduces on `2026.7.2` and is as old as the components. It affects the select, the dropdown menu and the popover — every app rendering any of the three over a list longer than the viewport.

  The mechanism is one missing declaration and it is invisible in the class list. The select's content carried `overflow-y-auto`, correctly spelled, doing nothing: `overflow` only produces a scroll when something constrains the height, and nothing did. So a 36-option popper laid out 1008px tall in an 800px window, its last option at y=1040, with `scrollHeight` and `clientHeight` both 1008 — not scrollable, not clipped, simply gone past the fold. bits-ui mounts `SelectScrollDownButton` only while scrolling is possible, so the one affordance that would have said "there is more" was absent too. A keyboard user could still press End and commit a value blind; a mouse user could not reach it at all.

  bits-ui publishes the space available as `--bits-select-content-available-height`, and the content now caps to it. The cap tracks the viewport rather than being a constant, which is asserted at two window heights so that stays true.

  The dropdown menu had the identical omission and takes the identical fix. The popover was the same defect in its other form — no cap **and** no `overflow-y-auto`, so tall content was not even a scroll container; it takes both, because capping alone would have traded unreachable content for clipped content.

  Command's list was checked and left alone: its `max-h-72` genuinely constrains it, it scrolls, and its last row is reachable. Tooltip carries no list. Dialogue and alert-dialogue are not on the floating layer and size themselves.

  Worth recording for whoever next diffs these against upstream: this is **not** a port that drifted. shadcn-svelte carried `max-h-(--bits-select-content-available-height)` at `1.0.0` and removed it in the rewrite that moved utilities into per-style `cn-*` classes — current `cn-select-content`, `cn-dropdown-menu-content` and `cn-popover-content` carry no height cap at all. The fix restores the `1.0.0` utility; matching current `main` would reintroduce the defect.

### Added

- **A browser gate for the whole class** (`harness/drive.mjs`, `?surface=long-lists`). Nothing cheaper could have caught this. jsdom has no layout, so `scrollHeight` and `clientHeight` are both `0` there and `scrollHeight > clientHeight` is false on a working build and a broken one alike — a unit test asserting the real behaviour would fail on the fix. A compiled-CSS gate can prove the rule exists but not that a box obeyed it. The gate opens each overlay over 36 rows at 800px and 560px, and for each one asserts the content ends inside the window, that the rows past the fold scroll rather than being clipped, and that driving that scroll brings the last row into view. It fails 20 checks on the previous build.

  It measures the element that genuinely scrolls, which for the select is not the one carrying the cap: bits-ui lays the content out as a flex column and gives the viewport `flex: 1; overflow: auto`, so the cap on the content is what gives the viewport a height, and the viewport is what moves. Read on the content, the fixed select reports 740 vs 740 and looks broken.

## [2026.7.6] - 2026-07-28

Five apps migrated onto this package. What they found is below; the package
absorbs it so no app has to fork around it.

### Fixed

- **Every overlay this package ships opened and closed with no transition** — dialogue, alert-dialogue, dropdown menu, popover, tooltip, select and command — in any app that had not, years earlier, copied a pair of declarations into its own `app.css`. Four of the five adopting apps were shipping that.

  Two independent dead layers, one underneath the other, and each is silent in exactly the way the `@custom-variant dark` defect fixed in `2026.7.3` was: the markup is identical whether the rule matches or not, so there is no build error, no lint hit, no failing test and no visual diff on a static screenshot.

  The first is the variant. This package writes ~47 `data-open:` / `data-closed:` utilities; Tailwind v4 compiles a bare `data-open:` to `&[data-open]`, and bits-ui emits `data-state="open"` — an attribute nothing in the tree carries. The two declarations now ship in `styles.css` beside the utilities that depend on them.

  The second only became visible once the first was fixed, by driving a dialogue open in a real browser and reading the resolved `animation-name`: still `none`. `animate-in`, `animate-out`, `fade-in-0`, `zoom-in-95` and `slide-in-from-*` are not Tailwind utilities — they come from `tw-animate-css`, which this package neither imported nor declared. It is now a dependency, imported from `styles.css`, on the same principle: the package writes the utility, so the package owns what makes the utility real. An app that also imports it itself loses nothing; the definitions are identical.

  Only `data-open` and `data-closed` needed declaring. The other five shorthand data-variants this package writes — `data-selected`, `data-highlighted`, `data-disabled`, `data-placeholder` (bits-ui writes all four as empty-string-or-undefined) and `data-inset` (this package's own menu items) — are bare attributes that Tailwind's default `&[data-x]` already matches, so a declaration would only restate it. That distinction is measured rather than assumed, and pinned; see the gate below.

- **The popover's zoom scaled from the wrong origin.** Its content carried the React registry's `transform-origin` custom property, inherited verbatim when the component was ported, and nothing in a Svelte tree ever sets it — bits-ui uses its own. An undefined custom property makes the declaration invalid at computed-value time, so the property silently fell back and the panel zoomed from its own centre instead of from its trigger. It also gained the `data-slot` marker every other content component in the package already had.

- **`--color-shell-foreground` was registered as a theme colour and read by nothing.** The shell painted its chrome text off `--foreground` and `--muted-foreground`, so an app pointing `--ds-shell-chrome-foreground` at a contrasting value got no effect at all, and the only route to chrome ink that inverts against the palette was to override a package style — the per-app divergence this package exists to end. A registered key with no consumer is worse than a missing one: a missing key fails loudly at the utility, a dead one looks like a supported option.

  The rail, the top bar, every chrome control and every navigation rule now read it, alongside a new `--ds-shell-chrome-muted-foreground` for the resting state. Both default to the tokens the chrome previously hard-coded, so no app's rendering moves until it asks. Navigation ink resolves through a pair of locals rather than the chrome key directly, because `AppNav` is also exported for a route-scoped secondary column on the ordinary page background: inverting the chrome must not drag that with it.

### Added

- **`avatar`** (`@poodle64/ui/avatar`) — root, image and load-state-aware fallback. `AppShell` defines the `identity` slot and building that surface needs an avatar, so every consumer was keeping a private copy of the upstream primitive purely to fill a slot the shell itself asks for; in one app it was the sole survivor of a hundred-file vendored folder, a file that could never receive an upstream fix. The group and badge variants are not included: no surveyed app had a consumer for either.

- **`AppDialog` takes `onOpenChange`**, so a caller can act on the dismissals it did not drive — Escape, the scrim, the close control, which is how 12 of one app's 28 dialogues close. `bind:open` reports the new value but offers no moment to act on it, so the workaround is an `$effect` that also fires on the open leg. The two compose: bind for state, take this for the side effect.

- **`AppDialog`'s width scale grows to five** (`xs` `sm` `md` `lg` `xl`). Three was one app's whole reason for keeping a local dialogue frame. The scale extends at its ends rather than being renumbered, so `sm`, `md` and `lg` mean exactly what they always did and no existing call site changes width.

- **`StatusBadge` takes `pulse` and `class`.** The status vocabulary is five settled states and deliberately closed, so it had no way to say "in progress": a sync that is running and one that has finished are both `info` and read identically. Motion is the axis that separates them without adding a sixth word, and it composes with all five because it carries no colour meaning. The animation stops under `prefers-reduced-motion: reduce`, so it never carries meaning alone — the label still says what is happening. `class` is for placement, which only the call site knows; colour and shape stay the package's.

- **`StatCard` takes `valueTone`.** A negative figure rendered in the default foreground with a coloured dot beside its label, which is the wrong element carrying the meaning — the eye goes to the figure, and the figure said nothing. `status` remains the health of the source and `valueTone` the sign of the number; a card often makes both claims at once (a healthy feed reporting a loss). Colour is a refinement, never the message: the figure still carries its own sign.

- **`PageHeader` takes a `breadcrumbs` snippet, and `title` is now optional.** One app could not adopt this component at all: 19 of its 22 page headers carry a trail and 15 have no title, because its page header IS a breadcrumb bar with actions opposite. It grew a slot rather than becoming a second component — a `BreadcrumbHeader` would have had to re-implement the actions row, the eyebrow, the info tip and the spacing, and every app would then face a choice between two page headers that must not drift, which is the drift this package exists to end. The trail itself stays the app's, as a snippet: a breadcrumb trail is made of routed links, and a package with no SvelteKit runtime cannot own those (the same reasoning that makes `AppShell` take `currentPath` as a prop). A title-less header emits no heading at all — an empty `<h1>` would be worse than not adopting.

- **`Table` takes `containerClass`.** The table and its scroll container are different boxes and only one of them can be told to be shorter; a sticky header needs a bounded, scrolling ancestor and `class` lands on the `<table>`. An app wanting one had to reach in from the outside with `[&>[data-slot=table-container]]:…`, an arbitrary-variant selector aimed at a structure this package is free to change — a private detail in use as public API. Naming the seam makes it public and keeps the structure ours.

- **A real-browser gate, wired into CI** (`harness/drive.mjs`, `pnpm run test:browser`). Three of the most expensive defects on this programme were invisible to every gate in this repo _and_ to jsdom, and each was found by a person happening to look. The script opens all four bits-ui overlay families and asserts the resolved `animation-name` is the enter animation rather than `none`, measures the shell's content region at 375px and 320px across four page-wrapper shapes, and drives the avatar through a genuine 404 and a genuine decode. It is a script rather than a model-driven session because the choreography is pre-known; it prints every observed value beside its verdict, passing or failing.

- **Four new compiled-CSS gates**, each driven red before being kept:
  - every shorthand `data-*:` variant the built package ships must appear in an exhaustive owned map (so a new one cannot arrive unowned), must compile to a selector targeting the attribute it is owned against, and that map is pinned against what bits-ui really puts in the DOM — otherwise it is only a table someone typed;
  - every animation utility the package writes must emit a rule in a consuming app that imports nothing extra;
  - every `--color-*` key this package registers must be read by a utility or a `var()` in the built output — the gate that would have caught `shell-foreground`;
  - nothing in the built package may reference a Radix custom property, which no Svelte tree sets.

  Plus per-component gates for each new prop: the dialogue's self-dismissal driven through a probe, the width scale compiled to five distinct container widths with none of them unprefixed, the untoned figure asserted inert, the title-less header asserted to emit no heading, the two table class seams asserted to land on different boxes, and the avatar's load-state machine driven rather than rendered.

### Changed

- **The `svelte` peerDependency floor moves from `^5.0.0` to `^5.33.0`** — bits-ui's own requirement, and the lowest version covered by the sweep below.

  A report reached this package that every bits-ui overlay was silently dead on Svelte `5.53.5` with bits-ui `2.18.1`, with a type check, a lint, 257 unit tests and a production build all green, and asked for `>=5.56.2` to be encoded as a floor. It was swept before being encoded: sixteen Svelte versions from `5.30.0` to `5.56.8`, each in an isolated project holding nothing but bits-ui, that Svelte, and the four overlay families, driven in a real browser. Every version opened every overlay; jsdom agreed; and a deliberately duplicated Svelte instance (bits-ui given its own nested copy, with Vite's dedupe both on and off) did not reproduce it either.

  So it is not encoded. A floor that locks consumers out of a range measured to work is a worse defect than the one it claims to prevent, and a version range can only ever express a break someone has already characterised. What replaced it is the scripted overlay gate above, which catches the class of defect whatever causes it. `harness/drive.md` records the full sweep.

- **`<main>` in `AppShell` carries `data-slot="app-shell-content"`**, and the shell's content container carries `min-w-0`.

  The second of those is honest bookkeeping rather than a fix, and the distinction is worth stating because it contradicts the obvious reading of the report. `min-w-0` there was measured **inert** in the current structure — the harness reports identical numbers with and without it, at both phone widths, under both wrapper shapes — because the automatic minimum size applies to a flex item's main axis and `<main>` is a column. It stays as the correct declaration for the box, not as the thing that fixes anything.

  What the shell genuinely owns is the **blindness**. `overflow-y: auto` makes `overflow-x` compute to `auto` too, so `<main>` — not the document — is where a wide child's excess lands, and `document.documentElement.scrollWidth` (the number nearly every app's overflow test reads) therefore cannot move. That is how an app carries real sideways scroll on a phone with its suite green throughout. The slot marker gives every consumer a stable element to measure instead, and the README documents the check. A child wider than the region still has to carry its own scroller — this package's `Table` does; a `<pre>` or an unbreakable string needs one from the page.

- **`CardTitle`'s `level` prop was already published**, in `2026.7.5`. The app that reported it missing was on `2026.7.3`; verified against the tarball on the registry. No change was needed, and the ARIA workaround it describes can be deleted on upgrade.

## [2026.7.5] - 2026-07-28

### Added

- **`CardTitle` can now be a real heading, via an optional `level` prop** (`1`–`6`). Given one it renders the matching `<h1>`–`<h6>`; omitted, it renders the `<div>` it always did.

  A card title is not always a heading, so the `<div>` default is right and stays — it matches upstream shadcn, and a card whose title merely labels a figure would put a phantom stop in the document outline. What was missing was any way for a consumer to say "this one IS the heading", and that gap is not free: it is invisible. The app this component's `<h3>` was replaced in has dozens of call sites where the card title is genuinely the heading for that card's content, on pages whose only other landmark is the page `<h1>`. After migrating onto this package those pages have an `h1` and then nothing — a screen-reader user navigating by heading gets one stop for an entire admin dashboard. No error, no lint hit, no visual difference; every app adopting this package inherits the same loss the same way, which is why the escape hatch belongs here rather than in each consumer's own fork of the component.

  `level` is a heading LEVEL and never a size. The class list, `data-slot` and every rest prop are identical in both modes — the component is one `<svelte:element>` rather than two branches, so there is nowhere for them to drift apart — and the identity is measured, not asserted: seven cards differing only in that prop render at the same 352×22 title box inside the same 384×114 card, with all eighteen probed computed properties equal. That matters because `<h1>`–`<h6>` carry UA font-size, weight and margin a `<div>` does not. The class list overrides size and weight itself; **margin is neutralised by Tailwind's preflight and by nothing in this package**, so that dependency is now pinned against the compiled consumer chain rather than left to be rediscovered by an app that drops preflight.

  Sizing stays where it already was, on `class`. Existing consumers are untouched: the default is unchanged, measured against a rebuild of the previous component in the same engine (identical class list, attribute set, box and computed style). The one difference in the whole read is the position of Svelte's empty anchor comment inside the element — invisible to layout, to the cascade and to the accessibility tree, all three measured. `harness/drive.md` records it, along with why the two-branch alternative was built, measured and rejected.

- **A gate for both halves of that claim** (`src/test/card-title.*`). The heading branch and the div default are asserted against _each other_ rather than against a copied-out class string, so the pin cannot rot the next time the class list is edited. Five red drives, each isolating one assertion: ignoring `level` fails only the six level tests; dropping `font-medium` from the heading branch fails only the parity test; dropping its rest props fails only the rest-props test; defaulting `level` to `3` fails only the "renders a div" test; and compiling the consumer chain without preflight fails only the UA-metrics test — which is what shows that last one is guarding a real dependency rather than restating the class list.

  The real-browser leg is `harness/drive.md` (`?surface=card`), because jsdom can make neither claim: it applies no stylesheet, so a `<div>` and an `<h3>` are trivially identical there whether or not anything neutralises the UA metrics, and its `getByRole` is a static element→role table rather than a tree a browser built. In a real engine the six heading cards expose `heading "Estate summary" [level=1…6]` and the div card exposes plain text with no heading node anywhere on the page.

  Deliberately left alone, having been assessed: `DialogTitle` is bits-ui's and already carries the dialogue's `aria-labelledby` semantics, so a heading there would add an outline entry to a surface that is already named. `PageHeader` is documented as the one page-title pattern and its `<h1>` is the point. `Panel`, `DetailPanel`, `EmptyState` and `AlertTitle` are a different defect class from this one — they hard-code a level (`h2`, `h2`, `h3`, `h5`) rather than omitting the element, so they contribute to the outline already and the open question is whether their fixed level suits every nesting an app puts them in. That is worth its own pass; changing them here would move existing consumers' outlines for symmetry rather than for evidence.

## [2026.7.4] - 2026-07-28

### Fixed

- **`ErrorState` announced nothing at all.** It is rendered when an async load fails, so it arrives _after_ the page has settled — and it carried no live region, so a screen-reader user was told nothing: the page silently changed and the failure was invisible. Every app adopting this package inherited that, and it was found by the fourth adopter, whose own local `ErrorState` had `role="alert"` from the start and lost it on migrating here.

  This was an inconsistency inside the package rather than a decision. The sibling `LoadingState` has had `role="status"` + `aria-live="polite"` since the initial release; `ErrorState` was extracted without the equivalent. It now carries `role="alert"` + `aria-live="assertive"`, and the pairing is deliberately not the sibling's: loading is not urgent and waits its turn, whereas this surface only exists because the user's task has already broken, so it interrupts. `EmptyState` is deliberately left alone — an empty result is ordinary static content the app placed, and announcing a blank list as loudly as a broken one is the over-correction, now pinned by its own assertion.

  Attributes only. The class list, the prop contract and the markup are untouched, and the null visual result was measured against a pre-change build in a real engine rather than assumed: identical bounding box, background, border, radius, padding and text metrics, with `role`/`aria-live` the only difference in the whole read.

### Added

- **A live-region gate for the async-outcome surfaces** (`src/test/live-regions.*`). It reaches each state by _driving_ a load rather than by mounting the finished markup, because the claim is not that an attribute is present — it is that the region exists at the instant the outcome lands, which is the only instant a screen reader has to announce it. Driven red first: with the attributes removed the failure surfaces as a bare paragraph and four assertions fail; with `role="alert"` restored but `aria-live` dropped, three still fail, which is what keeps the explicit pairing from silently decaying into the implicit one.

- **The real-browser harness now covers those surfaces too** (`?surface=states`), because jsdom cannot make this claim either: `getByRole` there is testing-library resolving a static element→role table, so it proves the string and nothing about what the platform is handed. A real engine exposes the failure as an `alert` node carrying the message, and exposed the pre-change build as a bare paragraph. `harness/drive.md` records both.

## [2026.7.3] - 2026-07-28

### Added

- **The application shell (`app-shell`), and `command-palette` alongside it.** Primitives and page chrome are not what makes an app feel like an app; the shell is. Every household frontend still hand-built its own, and five were surveyed before this API was settled: a rail-plus-drawer, an eleven-file collapsible sidebar tree under its own top bar, and three header-only bars that each answered the mobile question differently. They agreed on almost nothing structurally while trying to be the same thing.

  Two variants cover all five, because the only structural disagreement that survived scrutiny is **where primary navigation lives**: `variant="rail"` gives a permanent left column with an overlay drawer below `md`, `variant="header"` a horizontal row in the top bar with a disclosure panel. Everything the apps otherwise differed on turned out to be a slot rather than a variant, so the brand, the identity surface, a context switcher, a banner and a secondary column are snippets. The package therefore imports no app store, no app route and no app brand, which is exactly the coupling that made the best existing shell unliftable: its navigation was a module-level import, not a prop, and it reached directly into two app stores and two hardcoded routes.

  `NavItem` and `NavGroup` are exported so apps type their own config against them. They carry no notion of who may see an item: two surveyed apps gate navigation on admin or per-module permission and both do it with their own auth store, so apps filter before they pass. `currentPath` is a prop rather than a `$app/state` import for a related reason — this package has no SvelteKit runtime, so importing it would make SvelteKit a hard peer and make the shell untestable outside a running app.

  Sensible defaults were a design constraint: `nav` plus a brand gets a working shell, with a bypass link (WCAG 2.4.1), a theme toggle, a mobile treatment and an active-state marker that is never colour alone. `CommandPalette` ships beside it because it had the identical coupling to a hardcoded navigation module, and leaving it behind would have stranded the shell's search affordance; one nav config now feeds both, and the palette owns its own ⌘K binding instead of each app re-typing the handler.

- Focus management and modal semantics for the shell's mobile overlay: focus moves in on open and returns to the trigger on close, Tab wraps rather than walking out into the covered page, the overlay carries `role="dialog"`/`aria-modal` only while it _is_ the overlay, and crossing up past `md` closes it so "open" genuinely implies "narrow". The scrim, the close button and the trigger each carry a distinct accessible name; the trigger uses the ordinary disclosure pattern (a stable name plus `aria-expanded`).

- **A real-browser verification harness (`harness/`).** jsdom applies no stylesheet and returns the unresolved `var(…)` literal from `getComputedStyle`, so it passes on a colour nothing defines: the blind spot behind five defects in this programme. The harness compiles the real Tailwind consumer chain over the built package and is driven at desktop and phone viewports; `harness/drive.md` records every claim, the observed value, and three measurement traps that produced false failures. The stateful behaviour is driven separately in jsdom, where it belongs.

- **A named regression guard for the `checkbox` barrel export**, ported from the reference frontend the primitive was extracted from as that app migrates onto this package — the coverage belongs where the component now lives, not re-forked in the consumer. It pins the defect fixed in 2026.7.0 (bits-ui's compound namespace exported under the name `Checkbox`, shadowing the styled wrapper) by mounting the _named_ export and asserting the wrapper's own `data-slot="checkbox"` marker, then driving the control off → on → off. Both assertions were driven red first: the historical barrel fails at mount, and a mountable-but-wrong export (`CheckboxPrimitive.Root`) fails only the marker check while toggling perfectly — which is precisely why asserting the marker is not redundant with driving the control.

## [2026.7.2] - 2026-07-28

### Fixed

- **The shadcn colour surface generated no CSS in a consuming app (#3).** Every component here is written against the shadcn semantic names, but nothing ever registered them as Tailwind theme colours. A consuming app declared `--card` in a plain `:root`, which makes the variable exist and tells Tailwind nothing, so `bg-card` compiled to no rule at all. Eleven aliases were dead across ~126 references: `card`, `popover`, `muted`, `accent`, `secondary`, `input` and their `-foreground` pairs. In practice that meant dropdown menus with no hover state, inputs and textareas with no border of their own, and cards and popovers with no surface colour. Note the asymmetry that made it easy to miss: `muted-foreground` was registered while `muted` was not, so `text-muted-foreground` worked and `bg-muted` silently did not.

  `@poodle64/ui/styles.css` now ships the mapping and the registration together, beside the components that depend on them. The values are not a fresh design: every app in the estate that had an alias layer had already converged on the same surface ladder (`card`/`accent` on `surface-2`, `popover` on `surface-3`, `muted`/`secondary` on `surface-1`, `input` on `border`), so they are hoisted verbatim. There was no disagreement to arbitrate. A consuming app now needs no alias layer of its own, which is the per-app divergence this package exists to delete; an app that keeps one can drop it at leisure, since adopting this release is a single added import either way. Sidebar and chart colours are deliberately excluded: no component here references them, and they are the one part of the surface apps genuinely differ on.

- **The width scale resolved to padding-sized values (#4).** `max-w-sm` capped an element at 8px rather than 24rem, wrapping text one word per line. This was fixed upstream in `@poodle64/design-tokens` 2026.7.2, which is published; the reports came from apps still resolving 2026.7.1. Nothing in this package reintroduces it, and it is now guarded here as well as there.

- The Toaster read `var(--color-popover)` from an inline style attribute. Tailwind v4 tree-shakes theme variables that no generated utility uses, so that key was never emitted and the toast surface fell back to nothing. It now reads the bare shadcn variable, which is declared unconditionally and cannot be shaken away.

### Added

- **A gate that fails loudly when a component references a colour utility with no matching theme registration.** This is worth more than the mapping work: a dead utility passed every gate in this repo and survived a full app migration unnoticed, because the markup is identical whether the rule exists or not. The check compiles the real built package with the real Tailwind compiler, wired exactly as a consuming app wires it, and names the missing registration. It carries no allow-list; where a candidate emits nothing, it recompiles with that colour name registered and reports only the ones that come alive, which is what separates a dead utility from a string that was never a class.

- **A namespace guard covering this package's own stylesheet.** The collision behind #4 has been independently rediscovered three times across the estate and hand-patched locally each time. `@poodle64/design-tokens` guards its own `@theme` block, but this package now ships one too, so a scale key added here would shadow Tailwind's container scale identically while that guard stayed green. This one compiles the whole shipped import chain and asserts every sizing utility means exactly what plain Tailwind means.

- **A one-owner-per-key check, and an import-order check.** `@theme` registration is decided by import order, so a colour key both this package and `@poodle64/design-tokens` registered would resolve differently depending on which stylesheet an app imported last: the same override working in one app and silently doing nothing in another. This package now registers only the keys the token package does not, and the gate asserts both that the two sets stay disjoint and that every shadcn utility resolves to the same colour with the stylesheets imported in either order.

  All three gates assert on compiled output and resolved values rather than on class names, and each was driven red against its own defect before being kept. A class-name assertion is precisely the check that passes today while the component renders unstyled, and jsdom cannot stand in either: it does not resolve `var()` in computed styles, so a jsdom assertion passes on a completely unregistered colour.

### Changed

- `@poodle64/ui/styles.css` is now **required**, not an optional extra for the composed components: it carries the theme registration every component depends on. The README states the contract.

## [2026.7.1] - 2026-07-28

### Added

- **16 composed page-chrome components**, each its own subpath export alongside the primitives: `page-header`, `panel`, `detail-panel`, `context-column`, `app-dialog`, `dialog-section`, `stat-card`, `stat-list`, `status`, `status-badge`, `empty-state`, `error-state`, `loading-state`, `info-tip`, `data-table-toolbar`, `data-table-tanstack`. Primitives are not what makes an app look like an app; the page chrome is, and every app was hand-building it. Extracted from the household reference frontend as they actually run there, not designed from a spec: the table is the TanStack-shaped pair (the page owns the `Table` instance, the component owns how it looks and how a row is picked), not a `rows`/`columns` config API.
- `@poodle64/ui/styles.css` — the component stylesheet these components require, imported once in the consuming app's `app.css`. Carries the `text-display` / `text-body` / `text-stat` / `tracking-eyebrow` scale keys, the `.ds-edge` card treatment, the `.ds-dialog-section` divider rule, and the `.ds-chip` / `.ds-dot` status classes. Every value resolves through a `--ds-*` token or a shadcn semantic variable, so the consuming app's alias layer still owns the palette; the sole literal is a neutral shadow, overridable via `--ds-shadow-sm`.
- `TH_CLASS` / `TD_CLASS` / `TH_HIDDEN_UNTIL_XL` on the existing `table` export, for a small static table that does not earn a full TanStack instance.
- Behaviour-driving tests for the new set (34 total): the table's sorting, global search, chip filters, empty branch, master-detail select (mouse and keyboard), bulk selection, indeterminate header state, the imperative `getSelectedIds()` accessor and filter-eviction; the dialogue's open and close; the context column's detail flowing in and out; the empty/error action snippets; the loading state's live region; and the negative branch where a `DetailPanel` status carrying no label draws no chip at all.

### Fixed

- `DataTableTanstack` select-all could never deselect. `toggleAll()` read the `allSelected` derived _after_ clearing the set it derives from, so it always re-evaluated to false and the branch re-selected every row. Inherited from the source app; found by driving the control rather than rendering it.
- `DataTableTanstack` row checkboxes never registered a selection. The checkbox's wrapper handled the click to stop it reaching the master-detail row _and_ toggled the selection, while the checkbox's own `onCheckedChange` toggled it again, netting out to nothing. The wrapper now only stops propagation.
- A code comment in `switch` named the private app the primitives came from. This repo is public; the sizing rationale is kept, the identifier removed.

## [2026.7.0] - 2026-07-23

### Added

- Initial release: 25 shadcn-svelte primitives (bits-ui) — 21 extracted verbatim from the estate's reference frontend (`alert-dialog`, `badge`, `button`, `card`, `checkbox`, `command`, `data-table`, `dialog`, `dropdown-menu`, `input`, `input-group`, `label`, `password-input`, `select`, `separator`, `skeleton`, `sonner`, `switch`, `table`, `textarea`, `tooltip`), plus `alert`/`popover`/`progress`/`tabs` from the first app that migrated onto this package and needed them — plus the shared `cn()` helper and TS utility types.
- Built with `@sveltejs/package`; per-component subpath exports (`@poodle64/ui/<name>`), matching shadcn-svelte's own convention (a flat barrel would collide on shared names like `Root`/`Content`/`Trigger`).
- Publish workflow: tag `ui-v*` → GitHub Packages (`@poodle64/ui`).

### Fixed

- `checkbox/index.ts` exported the raw `bits-ui` `Checkbox` primitive namespace under the name `Checkbox`, shadowing the actual shadcn wrapper component (exported as `default`) — a latent bug inherited verbatim from the source app, which never itself imports `{ Checkbox }` from its own copy. Surfaced by the first real second consumer, trying `<Checkbox bind:checked={...} />`. Fixed to export the wrapper component.
- `checkbox.svelte`'s props type didn't strip bits-ui's `children`/`child` snippet props before merging in its own `{#snippet children(...)}`, causing a type conflict for any consumer binding `checked` — the same `WithoutChildrenOrChild` wrapper the other snippet-based primitives (`dropdown-menu-checkbox-item`, `dropdown-menu-radio-item`, `select-item`) already used.
- `bits-ui`, `mode-watcher`, and `svelte-sonner` moved from `dependencies` to `peerDependencies` (kept as `devDependencies` for this package's own build/typecheck) — each is a singleton the consuming app must share with this package, not something safe to bundle a second copy of.

WP-51 Lane WP (`master-project#174`): supersedes the vendor-per-app pattern for the frontend component-system factory surface — see `docs/development/wp51-canonical-shape.md` in `poodle64/master-project`.

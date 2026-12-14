# How established products model dashboards (research, 14/12/2026)

Scope: shape of the stored layout, grid, item fields, concurrency, presets, per-user vs shared, and how data loading is decoupled from placement. "not found" means looked for and absent in the sources named.

Paths: DV = repos/mcp-servers/servers/deepvue ; AC = repos/api-clients/clients/deepvue

---

## 1. Deepvue (stock-research app; household MCP server + api-client)

Sources: DV/deepvue_mcp/tools/dashboard.py, DV/deepvue_mcp/tools/folder.py, DV/deepvue_mcp/wiring.py, DV/deepvue_mcp/prompts.py, AC/deepvue/wrappers/dashboard_models.py, AC/deepvue/wrappers/client/_dashboards.py, AC/deepvue/wrappers/client/_base.py (update_dashboard_item_typed), AC/deepvue/wrappers/client/_screeners.py (presets), AC/deepvue/wrappers/exceptions.py, AC/docs/development/how-deepvue-works.md (sections "Dashboard widget grid", "Optimistic-concurrency version token", "Folder write-int / read-object asymmetry").

### Wire shape (a dashboard is one row in the generic "dashboard-items" table, `type: "userDashboard"`)

```json
// GET/PATCH /api/v1/dashboard-items/{id}   (envelope shared by screeners, watchlists, dashboards, presets)
{
  "id": 123, "title": "My board", "type": "userDashboard", "viewType": "table",
  "version": 11,                       // monotonic int, optimistic concurrency token
  "isFavorite": false, "isDefault": false, "isVisible": true, "order": 0,
  "isShared": false, "sharedKey": null, "parentId": null, "isSelected": false, "isSync": false,
  "userId": "..", "deviceId": "..", "createdAt": "ISO", "updatedAt": "ISO", "deletedAt": null,
  "folder": { "id": 1, "name": "..", "type": "userDashboard", "order": 0, "parentId": null },
  "data": { "widgets": [ /* widget[] */ ] }
}

// one widget (BaseDashboardWidget; extra="allow" so unknown fields round-trip)
{
  "id": "<uuid string>",
  "type": "chart",                     // 17 types, see below
  "points": { "x": 0, "y": 0, "w": 12, "h": 6 },          // 36-column grid, x + w <= 36
  "constraints": { "minWidth": 0, "maxWidth": 0, "minHeight": 0, "maxHeight": 0 },   // 0 = none
  "symbol": null, "colorGroup": null, "screenerId": null, "templateId": null,
  "datapointIndex": null, "isPreset": false, "subType": "",
  // per-type extras flat on the widget: symbolSync/crosshairSync/dateRangeSync (chart),
  // datapointYIndex (heatMap, bubbleChart), datapointZIndex (bubbleChart),
  // headPeriod/ratingSystem/selectedQuadrants (rrgChart), deepListId/sortData (deepList), ...
}
```

Facts
- Grid: 36 columns (`DASHBOARD_GRID_COLUMNS = 36`, dashboard_models.py; "react-grid-layout grid", live-verified 29/05/2026 against a 17-widget dashboard). x/y/w/h zero-indexed ints. Row height in px: not found.
- 17 widget types on the wire: chart, screener, heatMap, bubbleChart, rrgChart, deepList, performanceChart, themeTracker, upgradesDowngrades, statsChart, marketBreadth, dataPanel, miniChart, industryRanks, marketNews, stageAnalysis, reports. Unknown types fall back to the base widget (read-tolerant).
- Widget config is flat on the widget (no nested `config` object); references to other objects are by id (`screenerId`, `deepListId`).
- Placement is stored inline in each widget (`points`). The MCP tool's input spec flattens it: `{"type":"chart","symbol":"AAPL","x":0,"y":0,"w":6,"h":4}` and the tool maps x/y/w/h to `points`.
- move_widget is a raw coordinate setter: no collision check, no repack ("the SPA's own layout engine repacks on next render", AC `_dashboards.py` docstring). Server overlap handling: not found.
- Writes are whole-blob: every add/remove/move is a client-side read-modify-write that PATCHes `data.widgets` in full (`replace_dashboard_widgets` -> `update_dashboard_item_typed`; "verb is misleading; treat as PUT").
- Concurrency: client sends `{"data": {...}, "title"?: .., "version": <expected_version>, "deviceId": .., "excludeSocketId": null}` in the PATCH body (no If-Match header). Server echoes the new `version` (monotonic; 11 after the 11th write). On conflict the api-client raises `StaleVersionError` for HTTP 409 or 412, or a 200 with an `error` body mentioning "version". The real failure shape has NOT been observed ("the stale-version PATCH failure mode" is listed under uncaptured surfaces in how-deepvue-works.md). The MCP tool does not retry; the agent must re-`get` and resubmit.
  - Quirk: the tool says omit `expected_version` to skip the check, but add/remove/move in the api-client default it to the version read inside the same call, so only replace_widgets/create skip it.
- Multi-device: the server fans dashboard mutations out over a WebSocket to other tabs; `excludeSocketId` suppresses echo to the writer.
- Presets: type `userDashboardPresets` (14 items, system-owned, `userId` null), each with `folder.name` as category ("Top Traders", "Deepvue", "Earnings", "Heatmaps") and a full `data.widgets`. `clone_dashboard_preset`: GET the preset item, regenerate every widget `id` with a fresh uuid4, keep everything else verbatim (points, screenerId, extras), POST a new `type:"userDashboard"` item (`viewType:"table"`, optional `folder`, optional `title`). `screenerId`s in presets are global so need no remap.
- Per-user vs shared: dashboards are per-user rows (`list` returns "the user's dashboards"); presets are global read-only. Item fields `isShared`/`sharedKey` exist; sharing flow not explored.
- Folders are a separate resource (`/api/v1/dashboard-item-folder`, key `name`, typed by item kind); item `folder` is written as an int and read back as an object. Ordering of items inside a container: POST `set-item-sort-order {itemId, placeAfterId}` (response shape not verified).
- Drift to note: DV prompts.py `build_dashboard` says "12 columns" and example widths up to 12, while the tool docstring and models say 36. The docstring is right.

### MCP surface (`dashboard` tool, one noun, `action=` dispatcher; sibling `folder` tool; 10 + 6 actions)

Tool `dashboard(action, confirm=False, dashboard_id, preset_id, title, widget_spec, widgets_json, widget_id, x, y, w, h, folder_id, expected_version, page=0, limit=100)`; `widget_spec` is a JSON object string, `widgets_json` a JSON array string.

| action | required | optional | notes |
|---|---|---|---|
| list | - | page, limit | `list_dashboard_items_typed(type="userDashboard")` |
| get | dashboard_id | - | returns id, title, version, widgets |
| create | title | widgets_json, folder_id | server assigns id, `version:1` |
| add_widget | dashboard_id, widget_spec | expected_version | append; refuses duplicate widget id |
| remove_widget | dashboard_id, widget_id, confirm=True | expected_version | errors if id not found (never silent) |
| move_widget | dashboard_id, widget_id, x, y | w, h, expected_version | one action for move and resize; w/h default to current; x,y>=0, w,h>0 |
| replace_widgets | dashboard_id, widgets_json, confirm=True | title, expected_version | full replacement |
| delete | dashboard_id, confirm=True | - | returns `{"deleted_dashboard": id}` |
| list_presets | - | page, limit | curated presets |
| clone_preset | preset_id | title, folder_id | new editable dashboard |

`folder(action, ...)`: list(item_type; page, limit), create(name, item_type), rename(folder_id, name), delete(folder_id, confirm=True), move_item(item_id; folder_id|null), reorder_item(item_id; place_after_id|null).

Design points of the tool worth copying: destructive actions need `confirm=True`; widget builders hide the discriminated union from the agent; returns the whole dashboard (with new `version`) after each write so writes can chain; errors surface, no retry.

---

## 2. Grafana

Sources: https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/view-dashboard-json-model/ ; https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/ ; https://grafana.com/docs/grafana/v11.6/developers/http_api/dashboard/ ; https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/create-dynamic-dashboard/ ; https://grafana.com/blog/2025/05/07/dynamic-dashboards-grafana-12/ ; repo grafana/grafana: public/app/core/constants.ts, kinds/dashboard/dashboard_kind.cue, apps/dashboard/kinds/v2/dashboard_spec.cue, pkg/services/dashboards/errors.go ; repo grafana/scenes: packages/scenes/src/components/layout/grid/SceneGridLayout.tsx and SceneGridLayoutRenderer.tsx, components/VizPanel/VizPanel.tsx.

### Classic model (v1)

```json
{ "uid": "..", "title": "..", "schemaVersion": 42, "version": 3,
  "panels": [
    { "id": 4, "type": "timeseries", "title": "..",
      "gridPos": { "x": 0, "y": 0, "w": 12, "h": 9 },
      "libraryPanel": { "uid": "..", "name": ".." } },
    { "id": 5, "type": "row", "title": "Group", "collapsed": false,
      "gridPos": { "x": 0, "y": 9, "w": 24, "h": 1 }, "panels": [ /* panels, used when collapsed */ ] }
  ] }
```
- `gridPos`: `w` 1-24 (24 columns, `GRID_COLUMN_COUNT = 24`), `h` in units of 30 px (`GRID_CELL_HEIGHT = 30`), with an 8 px gap (`GRID_CELL_VMARGIN = 8`), `x` 0-23, `y` >= 0. Defaults w=12, h=9. Optional `static` (panel not pushed by others). "The grid has a negative gravity that moves panels up if there is empty space above a panel" (docs): vertical compaction is the layout engine's job, not stored.
- Row panels: a panel with `type:"row"`, own `gridPos` (h=1, w=24), `collapsed`, `panels[]`. Collapsed row holds its children inside it; expanded row's children are siblings in the top-level `panels` after it. Position-based grouping, no parent pointer.
- `version`: "version of the dashboard (integer), incremented each time the dashboard is updated"; `schemaVersion` is the JSON schema version, separate.
- Library panels: a panel carries `libraryPanel {uid, name}`; the content lives in a shared library object, the dashboard keeps only the reference plus its own `gridPos`/`id`. Library panels are their own API resource (`librarypanels`, v0alpha1).

### Concurrency
- Legacy `POST /api/dashboards/db`: body `{dashboard, folderUid, overwrite, message}`. Stale write returns HTTP 412 with `{"message":"The dashboard has been changed by someone else","status":"version-mismatch"}` (docs v11.6 and errors.go: `ErrDashboardVersionMismatch`, StatusCode 412, Status "version-mismatch"). `overwrite: true` bypasses.
- New k8s-style API (`/apis/dashboard.grafana.app/{v1,v2}/namespaces/{ns}/dashboards/{uid}`): `PUT` carries `metadata.resourceVersion`; docs status table: "409 Conflict (the dashboard changed since you read it)". PUT without resourceVersion on a missing uid creates (201).
- Per-user vs shared: dashboards are org/stack resources in folders with RBAC (`dashboards:write`, `dashboards:uid:*`, `folders:*`); no per-user dashboards found in these docs.
- Presets/templates: grafana.com/dashboards library of exported JSON (docs call it "the Grafana dashboards collection"); import = POST of the JSON. A server-side "clone a preset" action: not found.

### Schema v2 / dynamic dashboards (Grafana 12, experimental in 12.0; v2 is "the current schema" in the 13.x docs)

```json
{ "apiVersion": "dashboard.grafana.app/v2", "kind": "Dashboard",
  "metadata": { "name": "gdxccn", "resourceVersion": "1", "annotations": { "grafana.app/folder": ".." } },
  "spec": {
    "title": "..", "variables": [], "timeSettings": {}, "cursorSync": "Off",
    "elements": {                       // map: unique name -> element. NO placement here
      "panel-1": { "kind": "Panel", "spec": { "id": 1, "title": "..", "data": { "kind": "QueryGroup", "spec": {..} },
                                              "vizConfig": { "kind": "VizConfig", "group": "timeseries", "version": "13.0.0", "spec": {..} } } },
      "panel-2": { "kind": "LibraryPanel", "spec": { "id": 2, "title": "..", "libraryPanel": { "uid": "..", "name": ".." } } }
    },
    "layout": { "kind": "GridLayout",   // | RowsLayout | AutoGridLayout | TabsLayout
      "spec": { "items": [ { "kind": "GridLayoutItem",
        "spec": { "x": 0, "y": 0, "width": 12, "height": 8,
                  "element": { "kind": "ElementReference", "name": "panel-1" } } } ] } } } }
```
Layouts (apps/dashboard/kinds/v2/dashboard_spec.cue):
- `GridLayout`: `items[]` of `GridLayoutItem {x, y, width, height, element: ElementReference, repeat?}`. Same 24-col grid, field names `width`/`height` instead of `w`/`h`.
- `RowsLayout`: `rows[]` of `RowsLayoutRow {title?, collapse?, hideHeader?, fillScreen?, conditionalRendering?, repeat?, layout}`; a row's `layout` is any of Grid/Auto/Tabs/Rows (nestable).
- `AutoGridLayout`: `{maxColumnCount (default 3), columnWidthMode narrow|standard|wide|custom, columnWidth?, rowHeightMode short|standard|tall|custom, rowHeight?, fillScreen, fitContent, minHeight*/maxHeight*, matchRowHeights (default true), items[] of AutoGridLayoutItem {element, repeat?, conditionalRendering?}}`. Items carry no coordinates: order only. Docs: max columns up to 10; Short 168 px, Standard 320 px, Tall 512 px; user cannot manually resize ("You can't make manual changes to this layout"); show/hide rules only work here.
- `TabsLayout`: `tabs[]` of `TabsLayoutTab {title?, layout, conditionalRendering?, repeat?}`.
- Why auto grid (Grafana blog 08/05/2025): "Some dashboard layouts are not responsive and struggle to adapt panel layouts for different screen sizes, leading to inconsistent experiences and manual adjustments"; "the auto-grid option, a flexible panel layout that adapts to varying screen sizes and dynamic content. Creators can now define the max number of columns or max height of panels". Also rows+tabs for navigation, show/hide rules so variable-dependent empty panels vanish. Grafana says new-user default layout is Auto, custom (GridLayout) remains available.
- Why the schema split (same blog): noisy diffs (a small UI tweak rewrites lots of JSON), migration headaches (tight data-source coupling), blurry boundaries between panel config and dashboard config. Panels are now declared once in `elements`; layout only references them by name.
- Both versions served by one endpoint set, convertible on read.

### Decoupling data loading from placement
- v2 schema: `elements` (what to query/draw) and `layout` (where) are separate; layout items hold only an `ElementReference.name`.
- Scenes runtime: `SceneGridLayout` wraps react-grid-layout with `cols=24`, `rowHeight=30`, `margin=[8,8]`. Each layout child has a stable `state.key`, used as the react-grid-layout item id (`i`) and as the React `key` (SceneGridLayoutRenderer.tsx). `onLayoutChange` -> `_applyLayout` copies `{x,y,width,height}` onto the child only when `!isItemSizeEqual` (SceneGridLayout.tsx). Queries belong to the panel object (`VizPanel` resolves `sceneGraph.getData(this)`, i.e. a `$data` SceneQueryRunner on the panel or an ancestor), so a move changes layout state only. `isLazy` wraps items in `LazyLoader mode="query"`, so panels off-screen do not query until visible.

---

## 3. Metabase

Sources: repo metabase/metabase (master): frontend/src/metabase/utils/dashboard_grid.ts, frontend/src/metabase/dashboard/components/DashboardGrid.tsx and grid/GridLayout.tsx, src/metabase/dashboards/constants.cljc, schema.clj, write.clj, src/metabase/dashboards_rest/api.clj (PUT "/:id", POST "/:from-dashboard-id/copy").

```json
// PUT /api/dashboard/:id   ("same structure as the response from GET /api/dashboard/:id")
{ "name": "..", "width": "fixed",                 // "fixed" | "full"
  "tabs": [ { "id": -1, "name": "Tab 1", "position": 0 } ],
  "dashcards": [
    { "id": -1, "card_id": 12, "dashboard_tab_id": -1,
      "row": 0, "col": 0, "size_x": 12, "size_y": 9,
      "parameter_mappings": [], "visualization_settings": {}, "series": [] } ] }
```
- Grid: `GRID_WIDTH = 24` (also `grid-width` 24 in constants.cljc, and the backend autoplace.clj must match); dashcard fields `col`, `row` (>= 0) and `size_x`, `size_y` (positive ints). Row height is derived from width: `width / GRID_WIDTH / GRID_ASPECT_RATIO` with `GRID_ASPECT_RATIO = 10/9`, floored at `MIN_ROW_HEIGHT = 40` px. Margins 6 px; below 752 px the grid is 1 column (mobile; moving/resizing allowed on desktop only).
- Default sizes per visualization: `card-size-defaults` in constants.cljc, e.g. table min 4x3 default 12x9; scalar min 2x2 default 6x3; line/bar min 4x3 default 12x6; fallback 4x4. New dashcard auto-place: first free slot scanning left-to-right, top-to-bottom (`getPositionForNewDashCard`, mirrored in autoplace.clj).
- Save: `PUT /api/dashboard/:id` with `dashcards` and `tabs` that "fully replace the current layout - entries with negative ids are created, missing entries are deleted" (`update-dashboard!`, one transaction). Edits are held client-side in edit mode and flushed on Save. The older `PUT /api/dashboard/:id/cards` is deprecated in favour of this.
- Tabs: separate `tabs[{id,name,position}]`; each dashcard points at one via `dashboard_tab_id`; negative tab id = new tab; on copy, dashcard tab ids are remapped to the new tab ids.
- Concurrency: no version/ETag/409 handling found in write.clj or dashboards_rest/api.clj; full replace, last write wins. A revisions history exists (revisions.clj, `dashboard.revision` schema storing cards+tabs) for undo/restore.
- Presets/templates: duplicate via `POST /api/dashboard/:from-dashboard-id/copy` (can deep-copy cards, remaps tab ids). X-ray auto-generated dashboards exist (xrays.clj); a curated preset catalogue: not found.
- Per-user vs shared: dashboards live in collections with collection permissions (shared); per-user dashboards: not found in these files.
- Decoupling: `DashboardGrid` keys each item with `String(dc.id)`; `onLayoutChange` compares only `h,w,x,y` against the dashcard's current layout and queues an attribute change only when different. Data per dashcard is addressed by dashcard id/card id, separate from `row/col/size`.

---

## 4. Home Assistant (Lovelace "sections" view, 2024)

Sources: https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/ ; https://www.home-assistant.io/dashboards/sections/ ; https://www.home-assistant.io/dashboards/cards/ (Resizing a card) ; https://developers.home-assistant.io/docs/frontend/custom-ui/custom-card/ ; repo home-assistant/frontend (dev): src/data/lovelace/config/{card,section,view}.ts, src/panels/lovelace/types.ts, src/panels/lovelace/sections/hui-grid-section.ts, views/hui-sections-view.ts ; repo home-assistant/core: components/lovelace/websocket.py, dashboard.py.

```yaml
views:
  - type: sections
    max_columns: 4                 # sections side by side (default 4)
    sections:
      - type: grid
        column_span: 1             # width in sections (view-level units)
        cards:                     # ARRAY ORDER is the position; no x/y stored
          - type: tile
            entity: light.x
            grid_options: { columns: 6, rows: 2 }      # also min_columns/max_columns/min_rows/max_rows; columns may be "full", rows may be "auto"
```
- Grid: each section is a 12-column grid (`--base-column-count: 12`; a section with `column_span: n` has 12n columns); rows are 56 px with an 8 px gap (`--row-height: 56px`, `--row-gap: 8px`; custom-card docs: "A section is a grid of 12 columns. Rows are 56 pixels high, with 8 pixels between them"). CSS grid auto-placement: `grid-column: span N; grid-row: span M`. A card of rows:2 is 120 px. Guidance: use multiples of 3 for columns.
- Views (the dashboard) place sections by "Z-Grid": left to right, new row when full; row height = tallest section; column width constant. `dense_section_placement` option exists.
- Why leave masonry (blog 04/03/2024): masonry layout depends on each card's height, "even a difference in height of 1 pixel would mean a card ... shifted all the way to the right"; they concluded "the Masonry layout, compatibility with multiple screen sizes, and easy drag and drop rearrangement of cards cannot co-exist". Sections give predictable drag-and-drop and keep spatial memory because the columns inside a section never change, only the number of sections per row does.
- Card default/min size: a card element implements `getGridOptions()` returning `{columns, rows, min_columns, max_columns, min_rows, max_rows}` (defaults columns 12, rows "auto"; without it: full section width, height follows content). `getLayoutOptions()` is the deprecated name (`@deprecated Use getGridOptions` in types.ts); config key `layout_options` likewise deprecated for `grid_options`. The user's `grid_options` in the card config overrides the card's recommended size ("Use recommended size" toggle in the editor; "Fit height to content", "Full width" toggles). `getCardSize()` (units of 50 px) remains for masonry only.
- Concurrency: `lovelace/config/save` (admin only) takes the whole config and calls `config.async_save(config)`; no version/etag; last write wins. (The `*_STORAGE_VERSION = 1` constants are the storage schema, not a concurrency token.)
- Per-user vs shared: dashboards are shared across users; only admins can save (`require_admin`). Per-user dashboards: not found. Visibility per user is via `visibility` conditions on cards/sections.
- Presets: dashboards can be generated by "strategies" (`strategy` config on views/sections, e.g. auto-generated). A catalogue of cloneable presets: not found.
- Decoupling: cards are web components that re-render from `hass` and request only the data they need (custom-card docs: "A card can ask for just a part of the data instead, by requesting a context"). Placement is pure config (order + spans), so reorder does not touch card logic.

---

## 5. Datadog

Sources: Datadog OpenAPI spec (repo DataDog/datadog-api-client-go, .generator/schemas/v1/openapi.yaml: schemas Dashboard, DashboardLayoutType, DashboardReflowType, Widget, WidgetLayout, DashboardTab; path /api/v1/dashboard/{dashboard_id}) which backs https://docs.datadoghq.com/api/latest/dashboards/ ; https://docs.datadoghq.com/dashboards/ (layout descriptions).

```json
// POST /api/v1/dashboard ; PUT /api/v1/dashboard/{id}
{ "title": "..", "layout_type": "ordered",       // required: "ordered" | "free"
  "reflow_type": "fixed",                        // only when ordered: "auto" | "fixed"
  "is_read_only": false,                         // deprecated
  "restricted_roles": ["<role uuid>"],
  "tags": ["team:x"], "notify_list": [], "template_variables": [], "template_variable_presets": [],
  "tabs": [ { "id": "<uuid>", "name": "..", "widget_ids": [123] } ],     // max 100 tabs
  "widgets": [ { "id": 123,                      // int64, server-assigned
                 "definition": { "type": "timeseries", "requests": [..] },
                 "layout": { "x": 0, "y": 0, "width": 4, "height": 2 } } ] }   // all required inside layout; is_column_break optional
```
- `layout_type`: `ordered` = the grid dashboard (docs call it "Dashboards": "maximum width of 12 grid squares"; the older "Timeboards" are automatic layouts), `free` = free-form (docs "Screenboards"). `layout` is required on every widget for `free`.
- `reflow_type` (new layout, ordered only): "If set to 'fixed', the dashboard expects all widgets to have a layout, and if it's set to 'auto', widgets should not have layouts." So Datadog has both modes in one model: auto = ordered list with no coordinates, fixed = x/y/width/height. `is_column_break` (only one widget may set it) marks the first widget on the second column in high-density mode.
- Grid width 12: from docs text "maximum width of 12 grid squares"; row unit in px: not found. `free` unit (pixels vs grid): not found in these sources.
- Widget `layout` field names: `x`, `y`, `width`, `height` (non-negative ints). Group widgets nest `widgets` with their own `layout`, `layout_type: ordered` (WidgetLayoutType enum has only "ordered").
- Concurrency: `PUT /api/v1/dashboard/{id}` is a full replace; documented responses 200/400/403/404/429; no version field, no 409/412. Dashboard has read-only `modified_at`/`created_at`, not sent back as a precondition. Not found: any optimistic-lock mechanism.
- Authorisation: `restricted_roles` ("Only the author and users associated with at least one of these roles can edit"); `is_read_only` deprecated in favour of the Restriction Policies API.
- Per-user vs shared: org-wide dashboards with per-dashboard edit restriction; `author_handle`, `notify_list`; per-user dashboards: not found.
- Presets: `template_variable_presets` are saved views of template-variable values, not layout presets. OOTB integration dashboards exist (docs mention "Create great integration dashboards") but the API for cloning one: not found.
- Decoupling data from layout: not found in public docs.

---

## 6. Cross-product answer: data loading vs placement

| product | placement stored | data/config stored | identity key used by the renderer | evidence |
|---|---|---|---|---|
| Grafana classic | `gridPos` inside each panel | in the same panel object | panel `id` / scene `key` | dashboard_kind.cue |
| Grafana v2 | `layout` items hold only an `ElementReference.name` | `elements` map keyed by name | element name; Scenes `state.key` is the react-grid-layout `i` and the React `key` | dashboard_spec.cue; SceneGridLayoutRenderer.tsx |
| Metabase | `row/col/size_x/size_y` on the dashcard | `card_id` + `visualization_settings` on the same row | dashcard id (`key={String(dc.id)}`) | DashboardGrid.tsx |
| Home Assistant | array order + `column_span` + `grid_options` | card config | none stored; card is a component | hui-grid-section.ts |
| Datadog | optional `layout` per widget (absent when reflow auto) | `definition` | widget `id` | openapi.yaml |
| Deepvue | `points` per widget | flat widget fields | widget `id` (uuid) | dashboard_models.py |

Mechanisms found in public code:
- Layout change handlers write only `x,y,w,h` and only when they differ from current (Grafana Scenes `_applyLayout`/`isItemSizeEqual`; Metabase `onLayoutChange` compares `["h","w","x","y"]`). Stable ids as React keys mean a drag does not remount the panel.
- Grafana runs queries from a data-provider object attached to the panel (`$data`), not from the layout; lazy-mounted via `LazyLoader mode="query"`, so a panel that has not been in view has not queried.
- Whether Grafana re-runs queries on a pure move: no explicit statement found; inferred only from the above (layout state is separate from the panel's SceneQueryRunner). Treat as unverified.
- Home Assistant avoids the problem by having cards own their data via `hass`/context subscriptions.

---

## Comparison table

| | Grafana classic | Grafana v2 | Metabase | Home Assistant sections | Datadog | Deepvue |
|---|---|---|---|---|---|---|
| Columns | 24 | 24 (GridLayout); AutoGrid: max 10 by min px width | 24 (1 under 752 px) | 12 per section; sections 4 per view by default | 12 (ordered); free-form for `free` | 36 |
| Row unit | 30 px + 8 px gap | same | width/24/(10/9), min 40 px; 6 px gap | 56 px + 8 px gap | not found | not found |
| Item position fields | `gridPos {x,y,w,h}` | `x,y,width,height` (Grid); order only (Auto) | `col,row,size_x,size_y` | none; order + `grid_options {columns,rows,min_*,max_*}` | `layout {x,y,width,height}`; none when reflow auto | `points {x,y,w,h}` + `constraints` |
| Item identity | `id` int | element name | dashcard `id` (negative = new) | none | `id` int64 | `id` uuid |
| Grouping | row panels (`type:"row"`, `collapsed`) | Rows/Tabs layouts, nestable | tabs (`dashboard_tab_id`) | sections | group widget, tabs (`widget_ids`) | none (folders group dashboards, not widgets) |
| Whole-doc write | POST `dashboard` JSON | PUT resource | PUT dashcards+tabs (full replace) | save whole config | PUT full | PATCH `data.widgets` full blob |
| Concurrency | `version`; 412 `version-mismatch` (legacy), `overwrite` bypass | `metadata.resourceVersion`; 409 | none found (last write wins; revisions kept) | none (last write wins; admin only) | none found | `version` in body; 409/412/in-body error mapped to `StaleVersionError` (real shape unobserved) |
| Presets/templates | grafana.com library import | same | copy endpoint; X-ray | strategies; no catalogue found | OOTB dashboards (clone API not found) | `userDashboardPresets` list + clone (new uuid widget ids) |
| Per-user vs shared | shared, folder RBAC | shared | shared, collection permissions | shared, admin-only edit | shared, `restricted_roles` | per-user rows; presets global |
| Reusable panel | `libraryPanel {uid,name}` | `LibraryPanel` element | saved question `card_id` | n/a | n/a | `screenerId`/`deepListId` references |
| Auto/responsive | negative gravity compaction | AutoGridLayout | 1 column on mobile | Z-grid, sections wrap | reflow `auto` | none (client repacks) |

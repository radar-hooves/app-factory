# Dashboards

Status: **building** (#253; the operator ruled 14/12/2026 that every household app gets user-arranged dashboards). Research and the decision: [`docs/research/2026-12-14-user-arranged-dashboards.md`](../research/2026-12-14-user-arranged-dashboards.md).

## Decision

**A person arranges a grid of the app's own components, and an agent edits the same grid over MCP.** The server declares what exists and stores each person's arrangement; the grid is `@poodle64/ui/dashboard`. The backend is the `dashboards` slice of the `app-slices` kit, mounted by every stamp; an app that declares no component serves nothing and registers no MCP tool.

```text
api/<domain>/dashboards.py ──declare_component / declare_preset──┐
                                                                  ▼
 browser <Dashboard>  ──REST /api/dashboards──►  app_slices.dashboards.service ◄── MCP `dashboards` tool
  (drag, resize, toggle)  ETag, version            dashboards (one row per person, surface, name)   (the person's own token)
```

## The contract

- **One table**, `dashboards`: `id`, `user_id` (NOT NULL, `ON DELETE CASCADE`), `surface` (the app's page, so one app can host several), `name`, `position`, `layout` (JSONB `{"items": [{id, component, config, x, y, w, h, pinned}]}`), `version`, `created_at`, `updated_at`. Personal-subject: exempt from workspace scoping in `db/registry.py`, and every call filters by `user_id`; another person's id is a 404.
- **24 columns.** The server never compacts: it checks `0 <= x`, `1 <= w`, `x + w <= 24`, `y >= 0`, `h >= 1`, the component's min and max, unique item ids, the component being declared for the dashboard's surface, and the config validating. The client compacts on render.
- **Writes are optimistic.** `UPDATE … WHERE id AND user_id AND version = :expected`, `version + 1`; no row is a 409 carrying the current dashboard. Every write returns the whole dashboard.
- **First visit** to a surface creates the person's dashboard by cloning the default preset (the one flagged `default`, else the first) with fresh item ids, named for the preset; with no preset, an empty "Dashboard". Presets are never edited in place. Toggling a card off removes the item; on adds it again, client side.

REST, under `/api` and any signed-in member's gate (`require_app_module`):

| Route | Answers |
| --- | --- |
| `GET /dashboards/components?surface=` | `[{key, surface, title, description, size, min, max, config_schema}]` |
| `GET /dashboards/presets?surface=` | `[{key, surface, title, default, items}]` |
| `GET /dashboards?surface=` | `[{id, surface, name, position, version}]`, never empty |
| `POST /dashboards` `{surface, name, preset?}` | the dashboard, 201, after the person's last |
| `GET /dashboards/{id}` | `{id, surface, name, position, version, items}` with `ETag: "<version>"`; a matching `If-None-Match` is 304 |
| `PUT /dashboards/{id}` `{name?, items, version}` | the dashboard; 409 `{error: "stale_version", message, dashboard}`; 422 `{error, message}` |
| `POST /dashboards/{id}/reset` `{version, preset?}` | the dashboard, its layout from a preset (the default if none named) |
| `DELETE /dashboards/{id}` | 204 |

The browser asks `If-None-Match` every 2 s while visible and idle, so an agent's edit shows without a reload.

## What an app does

1. **Declare** in `api/<domain>/dashboards.py`, found by that name as settings are (`discover`):

```python
from app_slices.dashboards import declare_component, declare_preset
from typing import Literal

from pydantic import BaseModel

class TotalConfig(BaseModel):
    period: Literal["month", "year"] = "month"

declare_component("spending.total", surface="spending", title="Spend", description="Total spend",
                  size=(6, 4), min=(3, 2), max=(12, 8), config=TotalConfig)
declare_preset("overview", surface="spending", title="Overview", default=True,
               items=[{"component": "spending.total", "config": {}, "x": 0, "y": 0, "w": 6, "h": 4}])
```

   The config model's JSON Schema is what the API and the MCP tool serve. A preset naming an undeclared component, or an item out of bounds, stops the app at start.
2. **Map** each key to its Svelte card in `frontend/src/lib/dashboard-components.ts` (the app's own file). `test_dashboard_components.py` fails for a declared key it does not find there.
3. **Place** `<Dashboard components={dashboardComponents} …>` from `@poodle64/ui/dashboard` on the page. A card loads its own data from its `config`; the grid owns placement only.

## MCP

One tool, `dashboards`, acting for the person behind the exchanged token (a machine caller or stdio is refused; the person is the `users` row whose `authentik_uid` is the token's `sub`). Actions: `components`, `presets`, `list`, `get`, `create`, `add`, `move`, `remove`, `replace`, `delete`. `remove`, `replace` and `delete` refuse without `confirm=True`; every write returns the whole dashboard; a stale `expected_version` is an error naming the current version, and omitting it writes over whatever is there.

## Cost

One table and migration, one exemption line, one router, one dispatcher, one stub file. No new dependency, no new copier answer: every app is stamped with it and the tool appears only once a component is declared, which keeps an app's MCP tool count where it was.

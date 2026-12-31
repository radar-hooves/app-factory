"""User-arranged dashboards: a grid of an app's own components that a person arranges and an agent edits.

Mount: include `router(...)` in the app's API router under `/dashboards` import `models` in
`db/registry.py` and list `migrations` in `alembic.ini`. Configure: `router`'s arguments. Add: `declare_component` and `declare_preset`
in an `api/<domain>/dashboards.py`. Design: `app-factory docs/design/dashboards.md`.
"""

from app_slices.dashboards import service
from app_slices.dashboards.declare import (
    Component,
    Preset,
    all_components,
    all_presets,
    declare_component,
    declare_preset,
    discover,
)
from app_slices.dashboards.routes import router
from app_slices.dashboards.service import DashboardsError, Invalid, NotFound, StaleVersion

__all__ = [
    "Component",
    "DashboardsError",
    "Invalid",
    "NotFound",
    "Preset",
    "StaleVersion",
    "all_components",
    "all_presets",
    "declare_component",
    "declare_preset",
    "discover",
    "router",
    "service",
]

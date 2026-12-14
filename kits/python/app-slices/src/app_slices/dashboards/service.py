"""Business logic for the dashboards slice.

Every function takes the caller's `user_id` and filters by it: another person's dashboard is
`NotFound`, never forbidden. A write is optimistic: it names the `version` it read, and the row
changes only if it still holds it (`StaleVersion` otherwise, carrying the current dashboard).
The server never compacts a layout; it checks bounds, and the client lays out what it is given
(`app-factory docs/design/dashboards.md`).

Functions flush and never commit: the caller's session does.
"""

import uuid
from collections.abc import Mapping, Sequence
from typing import Any

from pydantic import ValidationError
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app_slices.dashboards import models, schemas
from app_slices.dashboards.declare import (
    COLUMNS,
    Component,
    Preset,
    all_components,
    all_presets,
    get_component,
    get_preset,
)

# The advisory-lock namespace a person's first visit or a create takes, so two concurrent
# first visits to one surface make one dashboard, not two.
_LOCK_CLASS = 0xDA5B


class DashboardsError(Exception):
    """A request this slice refuses, with the status and code the router answers it with."""

    status_code = 500
    error_code = "internal_error"


class NotFound(DashboardsError, LookupError):
    """No such dashboard (or item) for this person."""

    status_code = 404
    error_code = "not_found"


class Invalid(DashboardsError, ValueError):
    """A layout that breaks the grid's bounds, a component's limits or its config schema."""

    status_code = 422
    error_code = "validation_error"


class StaleVersion(DashboardsError):
    """The write named a version the dashboard has moved past; `dashboard` is the current one."""

    status_code = 409
    error_code = "stale_version"

    def __init__(self, dashboard: schemas.Dashboard) -> None:
        super().__init__(f"The dashboard is at version {dashboard.version}; reload it and try again")
        self.dashboard = dashboard


# ── Declarations ─────────────────────────────────────────────────────────────


def _declared(surface: str) -> None:
    """Refuse a surface the app declares nothing for: no row is ever written for one.

    Raises:
        NotFound: no component or preset is declared for `surface`.
    """
    if not all_components(surface) and not all_presets(surface):
        raise NotFound(f"No dashboard surface {surface[:100]!r} is declared")


def list_components(surface: str) -> list[schemas.DashboardComponent]:
    """The components declared for `surface`, with their config schemas."""
    _declared(surface)
    return [_component_read(component) for component in all_components(surface)]


def list_presets(surface: str) -> list[schemas.DashboardPreset]:
    """The presets declared for `surface`."""
    _declared(surface)
    return [
        schemas.DashboardPreset(
            key=p.key,
            surface=p.surface,
            title=p.title,
            default=p.default,
            items=[schemas.PresetItem.model_validate(item) for item in p.items],
        )
        for p in all_presets(surface)
    ]


def validate_presets() -> None:
    """Raise `ValueError` for a preset whose item names an undeclared component or breaks the grid."""
    for preset in all_presets():
        try:
            _instantiate(preset)
        except (Invalid, ValidationError) as exc:
            raise ValueError(f"Preset {preset.key!r} for surface {preset.surface!r}: {exc}") from exc


def _component_read(component: Component) -> schemas.DashboardComponent:
    return schemas.DashboardComponent(
        key=component.key,
        surface=component.surface,
        title=component.title,
        description=component.description,
        size=schemas.Extent(w=component.size[0], h=component.size[1]),
        min=schemas.Extent(w=component.min[0], h=component.min[1]),
        max=None if component.max is None else schemas.Extent(w=component.max[0], h=component.max[1]),
        config_schema=None if component.config is None else component.config.model_json_schema(),
    )


# ── Validation ───────────────────────────────────────────────────────────────


def _summary(exc: ValidationError) -> str:
    return "; ".join(f"{'.'.join(str(part) for part in e['loc'])}: {e['msg']}" for e in exc.errors())


def parse_items(raw: Sequence[Mapping[str, Any]]) -> list[schemas.Item]:
    """Items as an agent writes them; one with no `id` gets a fresh one."""
    try:
        return [schemas.Item.model_validate({"id": _new_id(), **item}) for item in raw]
    except ValidationError as exc:
        raise Invalid(_summary(exc)) from exc


def validate_items(surface: str, items: Sequence[schemas.Item]) -> list[schemas.Item]:
    """Check every item against the grid and its component; return them with config normalised.

    Raises:
        Invalid: a bound, a min or max, an id, the component's surface or its config schema fails.
    """
    if len(items) > schemas.MAX_ITEMS:
        raise Invalid(f"A dashboard holds at most {schemas.MAX_ITEMS} items")
    seen: set[str] = set()
    checked: list[schemas.Item] = []
    for item in items:
        if item.id in seen:
            raise Invalid(f"Item id {item.id!r} appears twice")
        seen.add(item.id)
        checked.append(_validate_item(surface, item))
    return checked


def _validate_item(surface: str, item: schemas.Item) -> schemas.Item:
    component = get_component(item.component)
    if component is None or component.surface != surface:
        raise Invalid(f"Component {item.component!r} is not declared for surface {surface!r}")
    where = f"Item {item.id!r} ({item.component})"
    if item.x < 0 or item.w < 1 or item.x + item.w > COLUMNS:
        raise Invalid(f"{where}: x {item.x} and w {item.w} must sit within the {COLUMNS} columns")
    if item.y < 0 or item.h < 1:
        raise Invalid(f"{where}: y must be 0 or more and h at least 1")
    if item.w < component.min[0] or item.h < component.min[1]:
        raise Invalid(f"{where}: {item.w}x{item.h} is below the minimum {component.min[0]}x{component.min[1]}")
    if component.max is not None and (item.w > component.max[0] or item.h > component.max[1]):
        raise Invalid(f"{where}: {item.w}x{item.h} is above the maximum {component.max[0]}x{component.max[1]}")
    if component.config is None:
        if item.config:
            raise Invalid(f"{where}: this component takes no config")
        return item
    try:
        config = component.config.model_validate(item.config).model_dump(mode="json")
    except ValidationError as exc:
        raise Invalid(f"{where}: config {_summary(exc)}") from exc
    return item.model_copy(update={"config": config})


def _new_id() -> str:
    return str(uuid.uuid7())


def _instantiate(preset: Preset) -> list[schemas.Item]:
    """The preset's items as a person's own: fresh ids, then checked like any layout."""
    items = [schemas.Item.model_validate({**item, "id": _new_id()}) for item in preset.items]
    return validate_items(preset.surface, items)


def _items_from(surface: str, preset_key: str | None, *, named_only: bool = False) -> list[schemas.Item]:
    """The items a clone of `preset_key` (or the surface's default) gives; none when there is no preset."""
    if preset_key is None and named_only:
        return []
    preset = get_preset(surface, preset_key)
    if preset is None:
        if preset_key is not None:
            raise Invalid(f"No preset {preset_key!r} is declared for surface {surface!r}")
        return []
    return _instantiate(preset)


# ── Reading ──────────────────────────────────────────────────────────────────


def _read(row: models.Dashboard) -> schemas.Dashboard:
    return schemas.Dashboard(
        id=row.id,
        surface=row.surface,
        name=row.name,
        position=row.position,
        version=row.version,
        items=[schemas.Item.model_validate(item) for item in row.layout["items"]],
    )


def _own(db: Session, user_id: uuid.UUID, dashboard_id: uuid.UUID) -> models.Dashboard:
    row = db.scalar(
        select(models.Dashboard)
        .where(models.Dashboard.id == dashboard_id, models.Dashboard.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if row is None:
        raise NotFound(f"No dashboard {dashboard_id}")
    return row


def get_dashboard(db: Session, user_id: uuid.UUID, dashboard_id: uuid.UUID) -> schemas.Dashboard:
    """One of the caller's dashboards, whole."""
    return _read(_own(db, user_id, dashboard_id))


def list_dashboards(db: Session, user_id: uuid.UUID, surface: str) -> list[schemas.DashboardSummary]:
    """The caller's dashboards on `surface`, by position. A first visit clones the default preset."""
    _declared(surface)
    rows = _rows(db, user_id, surface)
    if not rows:
        _lock(db, user_id, surface)
        rows = _rows(db, user_id, surface)  # another request may have made it while this one waited
        if not rows:
            default = get_preset(surface)
            rows = [
                _insert(db, user_id, surface, default.title if default else "Dashboard", 0, _items_from(surface, None))
            ]
    return [schemas.DashboardSummary.model_validate(row, from_attributes=True) for row in rows]


def _rows(db: Session, user_id: uuid.UUID, surface: str) -> list[models.Dashboard]:
    return list(
        db.scalars(
            select(models.Dashboard)
            .where(models.Dashboard.user_id == user_id, models.Dashboard.surface == surface)
            .order_by(models.Dashboard.position, models.Dashboard.created_at)
            .execution_options(populate_existing=True)
        )
    )


def _lock(db: Session, user_id: uuid.UUID, surface: str) -> None:
    db.execute(select(func.pg_advisory_xact_lock(_LOCK_CLASS, func.hashtext(f"{user_id}/{surface}"))))


def _insert(
    db: Session, user_id: uuid.UUID, surface: str, name: str, position: int, items: list[schemas.Item]
) -> models.Dashboard:
    row = models.Dashboard(
        user_id=user_id,
        surface=surface,
        name=name,
        position=position,
        layout={"items": [item.model_dump() for item in items]},
        version=1,
    )
    db.add(row)
    db.flush()
    db.refresh(row)
    return row


# ── Writing ──────────────────────────────────────────────────────────────────


def create_dashboard(
    db: Session, user_id: uuid.UUID, surface: str, name: str, preset: str | None = None
) -> schemas.Dashboard:
    """A new dashboard after the caller's last on `surface`: empty, or cloned from the named preset."""
    _declared(surface)
    items = _items_from(surface, preset, named_only=True)
    _lock(db, user_id, surface)
    last = db.scalar(
        select(func.max(models.Dashboard.position)).where(
            models.Dashboard.user_id == user_id, models.Dashboard.surface == surface
        )
    )
    return _read(_insert(db, user_id, surface, name, 0 if last is None else last + 1, items))


def _write(db: Session, user_id: uuid.UUID, dashboard_id: uuid.UUID, expected: int, **values: Any) -> schemas.Dashboard:
    """`UPDATE … WHERE version = :expected`, bumping it. No row means stale (or not the caller's)."""
    row = db.execute(
        update(models.Dashboard)
        .where(
            models.Dashboard.id == dashboard_id,
            models.Dashboard.user_id == user_id,
            models.Dashboard.version == expected,
        )
        .values(**values, version=models.Dashboard.version + 1, updated_at=func.now())
        .returning(models.Dashboard)
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()
    if row is None:
        raise StaleVersion(get_dashboard(db, user_id, dashboard_id))
    return _read(row)


def _layout(items: Sequence[schemas.Item]) -> dict[str, Any]:
    return {"items": [item.model_dump() for item in items]}


def update_dashboard(
    db: Session,
    user_id: uuid.UUID,
    dashboard_id: uuid.UUID,
    *,
    version: int,
    items: Sequence[schemas.Item],
    name: str | None = None,
) -> schemas.Dashboard:
    """Replace the whole layout (and the name, if given) of a dashboard read at `version`."""
    row = _own(db, user_id, dashboard_id)
    checked = validate_items(row.surface, items)
    values: dict[str, Any] = {"layout": _layout(checked)}
    if name is not None:
        values["name"] = name
    return _write(db, user_id, dashboard_id, version, **values)


def reset_dashboard(
    db: Session, user_id: uuid.UUID, dashboard_id: uuid.UUID, *, version: int, preset: str | None = None
) -> schemas.Dashboard:
    """Replace the layout from `preset`, or the surface's default (empty when it has none)."""
    row = _own(db, user_id, dashboard_id)
    items = _items_from(row.surface, preset)
    return _write(db, user_id, dashboard_id, version, layout=_layout(items))


def delete_dashboard(db: Session, user_id: uuid.UUID, dashboard_id: uuid.UUID) -> None:
    """Delete one of the caller's dashboards."""
    gone = db.execute(
        delete(models.Dashboard)
        .where(models.Dashboard.id == dashboard_id, models.Dashboard.user_id == user_id)
        .returning(models.Dashboard.id)
    ).scalar_one_or_none()
    if gone is None:
        raise NotFound(f"No dashboard {dashboard_id}")


# ── One item at a time, for an agent ─────────────────────────────────────────
# Each reads the dashboard, changes it and writes it in one call, at `expected_version` when
# the caller gave one and otherwise at the version it just read.


def add_item(
    db: Session,
    user_id: uuid.UUID,
    dashboard_id: uuid.UUID,
    component: str,
    config: Mapping[str, Any] | None = None,
    *,
    x: int | None = None,
    y: int | None = None,
    w: int | None = None,
    h: int | None = None,
    expected_version: int | None = None,
) -> schemas.Dashboard:
    """Add a card. With no position it goes below the lowest card, at the component's declared size."""
    row = _own(db, user_id, dashboard_id)
    declared = get_component(component)
    if declared is None or declared.surface != row.surface:
        raise Invalid(f"Component {component!r} is not declared for surface {row.surface!r}")
    items = [schemas.Item.model_validate(item) for item in row.layout["items"]]
    new = schemas.Item(
        id=_new_id(),
        component=component,
        config=dict(config or {}),
        x=0 if x is None else x,
        y=max((item.y + item.h for item in items), default=0) if y is None else y,
        w=declared.size[0] if w is None else w,
        h=declared.size[1] if h is None else h,
    )
    checked = validate_items(row.surface, [*items, new])
    return _write(db, user_id, dashboard_id, _at(row, expected_version), layout=_layout(checked))


def move_item(
    db: Session,
    user_id: uuid.UUID,
    dashboard_id: uuid.UUID,
    item_id: str,
    *,
    x: int | None = None,
    y: int | None = None,
    w: int | None = None,
    h: int | None = None,
    pinned: bool | None = None,
    expected_version: int | None = None,
) -> schemas.Dashboard:
    """Move, resize or pin one card; any of the fields may be given."""
    row = _own(db, user_id, dashboard_id)
    changes = {k: v for k, v in {"x": x, "y": y, "w": w, "h": h, "pinned": pinned}.items() if v is not None}
    items = [schemas.Item.model_validate(item) for item in row.layout["items"]]
    if item_id not in {item.id for item in items}:
        raise NotFound(f"No item {item_id!r} on dashboard {dashboard_id}")
    moved = [item.model_copy(update=changes) if item.id == item_id else item for item in items]
    return _write(
        db, user_id, dashboard_id, _at(row, expected_version), layout=_layout(validate_items(row.surface, moved))
    )


def remove_item(
    db: Session,
    user_id: uuid.UUID,
    dashboard_id: uuid.UUID,
    item_id: str,
    *,
    expected_version: int | None = None,
) -> schemas.Dashboard:
    """Remove one card."""
    row = _own(db, user_id, dashboard_id)
    items = [schemas.Item.model_validate(item) for item in row.layout["items"]]
    kept = [item for item in items if item.id != item_id]
    if len(kept) == len(items):
        raise NotFound(f"No item {item_id!r} on dashboard {dashboard_id}")
    return _write(db, user_id, dashboard_id, _at(row, expected_version), layout=_layout(kept))


def replace_items(
    db: Session,
    user_id: uuid.UUID,
    dashboard_id: uuid.UUID,
    items: Sequence[Mapping[str, Any]],
    *,
    expected_version: int | None = None,
) -> schemas.Dashboard:
    """Replace every card at once; an item with no `id` gets a fresh one."""
    row = _own(db, user_id, dashboard_id)
    checked = validate_items(row.surface, parse_items(items))
    return _write(db, user_id, dashboard_id, _at(row, expected_version), layout=_layout(checked))


def _at(row: models.Dashboard, expected_version: int | None) -> int:
    return row.version if expected_version is None else expected_version

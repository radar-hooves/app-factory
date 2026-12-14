"""Declare what a dashboard can hold: components and presets, where the app's page lives.

A ``Component`` is a card an app can draw (its key, size limits, and the shape of its
config); a ``Preset`` is a layout an app ships for a surface. Neither is a person's
data: that is a row in ``dashboards``. Declaring touches no database and needs no
migration.

Call ``declare_component`` and ``declare_preset`` at IMPORT time in the domain's
``api/<domain>/dashboards.py``, which ``discover`` imports by that name, as settings
does for ``api/<domain>/settings.py`` (`app-factory docs/design/dashboards.md`).
"""

import importlib
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from types import ModuleType
from typing import Any

from pydantic import BaseModel

COLUMNS = 24

Size = tuple[int, int]


@dataclass(frozen=True)
class Component:
    """One card an app can draw: placed by a key the frontend maps to a Svelte component."""

    key: str
    surface: str
    title: str
    description: str
    size: Size
    min: Size
    max: Size | None
    config: type[BaseModel] | None


@dataclass(frozen=True)
class Preset:
    """One layout an app ships for a surface. Items carry no ids: a clone gives them fresh ones."""

    key: str
    surface: str
    title: str
    items: tuple[Mapping[str, Any], ...]
    default: bool


_COMPONENTS: dict[str, Component] = {}
_PRESETS: dict[tuple[str, str], Preset] = {}


def _size(name: str, key: str, value: Size) -> Size:
    width, height = value
    if not (1 <= width <= COLUMNS and height >= 1):
        raise ValueError(f"Component {key!r}: {name} {value} must be 1..{COLUMNS} columns wide and at least 1 tall")
    return (width, height)


def declare_component(
    key: str,
    *,
    surface: str,
    title: str,
    description: str,
    size: Size,
    min: Size = (1, 1),
    max: Size | None = None,
    config: type[BaseModel] | None = None,
) -> Component:
    """Register a component and return it. Raises at import time, not at use.

    ``size`` is the default (columns, rows) when a card is added with none given;
    ``min`` and ``max`` bound every resize. ``config`` is a Pydantic model: its JSON
    Schema is what the API and the MCP tool serve, and ``model_validate`` checks an
    item's config.

    Raises:
        ValueError: ``key`` is already declared, or a size is out of the grid or outside min/max.
    """
    if key in _COMPONENTS:
        raise ValueError(f"Component {key!r} is already declared")
    size = _size("size", key, size)
    min = _size("min", key, min)
    max = None if max is None else _size("max", key, max)
    if not (size[0] >= min[0] and size[1] >= min[1] and (max is None or (size[0] <= max[0] and size[1] <= max[1]))):
        raise ValueError(f"Component {key!r}: size {size} is outside its min {min} and max {max}")
    if max is not None and (max[0] < min[0] or max[1] < min[1]):
        raise ValueError(f"Component {key!r}: max {max} is below its min {min}")
    component = Component(
        key=key, surface=surface, title=title, description=description, size=size, min=min, max=max, config=config
    )
    _COMPONENTS[key] = component
    return component


def declare_preset(
    key: str,
    *,
    surface: str,
    title: str,
    items: Sequence[Mapping[str, Any]],
    default: bool = False,
) -> Preset:
    """Register a preset and return it.

    Each item is ``{component, config, x, y, w, h, pinned?}``. Whether its components are
    declared for ``surface``, and whether every item is in bounds, is checked once everything
    is declared (``discover``, or ``service.validate_presets``), so declaration order across
    modules does not matter.

    Raises:
        ValueError: ``key`` is already declared for ``surface``.
    """
    if (surface, key) in _PRESETS:
        raise ValueError(f"Preset {key!r} is already declared for surface {surface!r}")
    preset = Preset(key=key, surface=surface, title=title, items=tuple(dict(item) for item in items), default=default)
    _PRESETS[(surface, key)] = preset
    return preset


def get_component(key: str) -> Component | None:
    """The declared component for ``key``, or ``None``."""
    return _COMPONENTS.get(key)


def all_components(surface: str | None = None) -> list[Component]:
    """Every declared component, in declaration order, optionally for one surface."""
    return [c for c in _COMPONENTS.values() if surface is None or c.surface == surface]


def all_presets(surface: str | None = None) -> list[Preset]:
    """Every declared preset, in declaration order, optionally for one surface."""
    return [p for p in _PRESETS.values() if surface is None or p.surface == surface]


def get_preset(surface: str, key: str | None = None) -> Preset | None:
    """The preset ``key`` for ``surface``; with no key, its default, else the first declared; None if it has none."""
    if key is not None:
        return _PRESETS.get((surface, key))
    declared = all_presets(surface)
    return next((p for p in declared if p.default), declared[0] if declared else None)


def discover(domains: ModuleType) -> None:
    """Import every ``<domain>/dashboards.py`` under the package ``domains``, then check the presets.

    Found by that one convention rather than listed, so adding or deleting a domain never edits a
    list. A glob rather than ``pkgutil``, because the domain folders are namespace packages.
    Importing is idempotent, so mounting the router and registering the MCP tool may both call it.
    """
    for root in domains.__path__:
        for module in sorted(Path(root).glob("*/dashboards.py")):
            importlib.import_module(f"{domains.__name__}.{module.parent.name}.dashboards")
    from app_slices.dashboards.service import validate_presets

    validate_presets()

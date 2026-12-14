"""Pydantic schemas for the dashboards slice: the wire shapes the frontend builds to."""

import uuid
from typing import Annotated, Any

from pydantic import BaseModel, Field

MAX_ITEMS = 100


class Extent(BaseModel):
    """A size in grid columns and rows."""

    w: int
    h: int


class DashboardComponent(BaseModel):
    """One declared component: what a card is, how big it may be, and the shape of its config."""

    key: str
    surface: str
    title: str
    description: str
    size: Extent
    min: Extent
    max: Extent | None
    config_schema: dict[str, Any] | None


class PresetItem(BaseModel):
    """A preset's item: a layout item with no id."""

    component: str
    config: dict[str, Any] = Field(default_factory=dict)
    x: int
    y: int
    w: int
    h: int
    pinned: bool = False


class DashboardPreset(BaseModel):
    """One declared preset."""

    key: str
    surface: str
    title: str
    default: bool
    items: list[PresetItem]


class Item(BaseModel):
    """One card on a dashboard, keyed by a stable id."""

    id: Annotated[str, Field(min_length=1, max_length=64)]
    component: str
    config: dict[str, Any] = Field(default_factory=dict)
    x: int
    y: int
    w: int
    h: int
    pinned: bool = False


class DashboardSummary(BaseModel):
    """A dashboard in the person's switcher."""

    id: uuid.UUID
    surface: str
    name: str
    position: int
    version: int


class Dashboard(DashboardSummary):
    """A whole dashboard with its items."""

    items: list[Item]


class DashboardCreate(BaseModel):
    """Request body for `POST /api/dashboards`."""

    surface: Annotated[str, Field(min_length=1, max_length=100)]
    name: Annotated[str, Field(min_length=1, max_length=200)]
    preset: str | None = None


class DashboardUpdate(BaseModel):
    """Request body for `PUT /api/dashboards/{id}`: the whole layout and the version it was read at."""

    name: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    items: Annotated[list[Item], Field(max_length=MAX_ITEMS)]
    version: int


class DashboardReset(BaseModel):
    """Request body for `POST /api/dashboards/{id}/reset`."""

    version: int
    preset: str | None = None

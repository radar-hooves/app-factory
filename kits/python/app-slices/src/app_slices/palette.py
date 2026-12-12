"""The app's colour palette, edited in the app and served as one stylesheet.

Mount: include `router(...)` in the app's API router under `/palette` and link
`/api/palette/stylesheet.css` from `app.html`. Design: `@poodle64/ui`'s
`PaletteEditor` README section.

A palette is a colour per CSS custom property, per mode: the operator's
overrides of what the app ships. It lives in the settings slice's own tables
(`setting_overrides`, one row per colour, key `palette/<mode>/<--name>`;
`setting_changes` keeps who changed which colour when), so it needs no
migration of its own and never reaches the settings page, which lists only
declared settings. The stylesheet is the one place it is applied.
"""

import hashlib
import logging
import re
import uuid
from collections.abc import Callable, Iterator
from typing import Annotated, Protocol

from fastapi import APIRouter, Depends, Header, Response, params
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app_slices.settings.models import SettingChange, SettingOverride
from app_slices.settings.service import _lock

logger = logging.getLogger(__name__)

MODES = ("light", "dark")
_PREFIX = "palette/"
_LOCK_KEY = "palette"
MAX_COLOURS_PER_MODE = 200

# What reaches a stylesheet every signed-in person loads is a name and a hex
# colour, nothing else: no `;`, `}`, `url(` or `</style>` can be spelled in it.
_NAME = re.compile(r"--[a-z][a-z0-9-]{0,62}")
_COLOUR = re.compile(r"#[0-9a-f]{6}(?:[0-9a-f]{2})?")


class Actor(Protocol):
    """Whoever the `actor` dependency resolves: the app's user row, or anything with its id."""

    @property
    def id(self) -> uuid.UUID: ...


class Palette(BaseModel):
    """The operator's colours: custom property name to `#rrggbb` (or `#rrggbbaa`), per mode."""

    light: dict[str, str] = Field(default_factory=dict)
    dark: dict[str, str] = Field(default_factory=dict)

    @field_validator("light", "dark")
    @classmethod
    def _colours(cls, colours: dict[str, str]) -> dict[str, str]:
        if len(colours) > MAX_COLOURS_PER_MODE:
            raise ValueError(f"at most {MAX_COLOURS_PER_MODE} colours per mode")
        cleaned: dict[str, str] = {}
        for name, value in colours.items():
            if not _NAME.fullmatch(name):
                raise ValueError(f"{name!r} is not a custom property name (--lowercase-with-dashes)")
            if not _COLOUR.fullmatch(value.lower()):
                raise ValueError(f"{name}: {value!r} is not a hex colour (#rrggbb)")
            cleaned[name] = value.lower()
        return cleaned


def read_palette(session: Session) -> Palette:
    """The stored colours, fresh from the session."""
    colours: dict[str, dict[str, str]] = {mode: {} for mode in MODES}
    for row in session.scalars(select(SettingOverride).where(SettingOverride.key.startswith(_PREFIX))):
        mode, _, name = row.key.removeprefix(_PREFIX).partition("/")
        if mode in colours:
            colours[mode][name] = str(row.value)
    return Palette(**colours)


def write_palette(session: Session, palette: Palette, *, actor_user_id: uuid.UUID) -> None:
    """Replace the stored colours with `palette`; an empty one returns the app to what it ships.

    One change row per colour that moved, `new_value` empty for one given back
    to the shipped value. Writers take turns, so each row records what it replaced.
    """
    _lock(session, _LOCK_KEY)
    wanted = {f"{_PREFIX}{mode}/{name}": value for mode in MODES for name, value in getattr(palette, mode).items()}
    stored = {
        row.key: str(row.value)
        for row in session.scalars(select(SettingOverride).where(SettingOverride.key.startswith(_PREFIX)))
    }
    for key, value in wanted.items():
        if stored.get(key) == value:
            continue
        session.execute(
            insert(SettingOverride)
            .values(key=key, value=value, updated_by_id=actor_user_id)
            .on_conflict_do_update(
                index_elements=[SettingOverride.key], set_={"value": value, "updated_by_id": actor_user_id}
            )
        )
        session.add(SettingChange(key=key, old_value=stored.get(key), new_value=value, changed_by_id=actor_user_id))
    gone = [key for key in stored if key not in wanted]
    if gone:
        session.execute(delete(SettingOverride).where(SettingOverride.key.in_(gone)))
        session.add_all(
            SettingChange(key=key, old_value=stored[key], new_value="", changed_by_id=actor_user_id) for key in gone
        )
    session.flush()


def stylesheet(palette: Palette) -> str:
    """The palette as CSS: one block per mode, always both, so a page can edit them in place.

    `!important` is what lets it beat the shipped palette whatever order the
    sheets load in or how specific their selectors are.
    """

    def block(selector: str, colours: dict[str, str]) -> str:
        return f"{selector}{{{''.join(f'{name}:{value}!important;' for name, value in sorted(colours.items()))}}}\n"

    return block(":root:not(.dark)", palette.light) + block(":root.dark", palette.dark)


def router(
    *,
    session: Callable[..., Iterator[Session]],
    actor: Callable[..., Actor],
    read: params.Depends,
    write: params.Depends,
) -> APIRouter:
    """The palette routes, bound to this app.

    Args:
        session: the app's session generator, taken with `scope="function"` as
            the settings router takes it.
        actor: a dependency resolving the caller, recorded on every change.
        read: the gate on reading the stored colours.
        write: the further gate on writing them.

    The stylesheet takes neither gate: every signed-in person's page loads it,
    and a colour names nobody. The proxy in front of the app is what signs them in.
    """
    routes = APIRouter()

    @routes.get("/stylesheet.css", include_in_schema=False)
    def get_stylesheet(
        db: Annotated[Session, Depends(session, scope="function")],
        if_none_match: Annotated[str | None, Header()] = None,
    ) -> Response:
        """The palette as CSS, revalidated on every load so an edit reaches the next page without a deploy."""
        try:
            css = stylesheet(read_palette(db))
        except SQLAlchemyError:
            # A page's colours must not take the page down: with the store unreachable it paints as shipped.
            logger.exception("Could not read the palette; serving the shipped one")
            return Response(content=stylesheet(Palette()), media_type="text/css", headers={"Cache-Control": "no-store"})
        etag = f'"{hashlib.sha256(css.encode()).hexdigest()[:16]}"'
        headers = {"ETag": etag, "Cache-Control": "no-cache"}
        if if_none_match == etag:
            return Response(status_code=304, headers=headers)
        return Response(content=css, media_type="text/css", headers=headers)

    @routes.get("/", response_model=Palette, dependencies=[read], operation_id="getPalette")
    def get_palette(db: Annotated[Session, Depends(session, scope="function")]) -> Palette:
        """The stored colours: what the operator changed, nothing the app ships."""
        return read_palette(db)

    @routes.put("/", response_model=Palette, dependencies=[read, write], operation_id="putPalette")
    def put_palette(
        data: Palette,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> Palette:
        """Replace the stored colours. An empty palette returns the app to what it ships."""
        write_palette(db, data, actor_user_id=caller.id)
        return read_palette(db)

    return routes

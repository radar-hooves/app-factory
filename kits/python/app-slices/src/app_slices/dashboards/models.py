"""ORM model for the dashboards slice: one person's arrangement of one page.

References the users slice's `users.id`, so an app mounting this slice has that table on the
shared MetaData (`app_slices.db`). Its creation migration is the app's own, seeded by the
factory (`add_dashboards_table`); this model is what that migration creates, column for column.
"""

import datetime
import uuid
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app_slices.db import KitBase


class Dashboard(KitBase):
    """One saved dashboard of one person on one surface.

    Personal-subject, not workspace-scoped: an app's `db/registry.py` exempts it, and every
    service call filters by `user_id`. `layout` is `{"items": [...]}`; `version` is bumped by
    every write and is what an optimistic update matches.
    """

    __tablename__ = "dashboards"
    __table_args__ = (Index("ix_dashboards_user_id_surface_position", "user_id", "surface", "position"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    surface: Mapped[str] = mapped_column(String(100), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    layout: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


#: Why each table has no workspace column; an app's `db/registry.py` spreads it into its own.
WORKSPACE_EXEMPT: dict[type, str] = {
    Dashboard: "personal-subject: the person who arranged it — one person's arrangement of a page; merging two members onto one row breaks the feature",
}

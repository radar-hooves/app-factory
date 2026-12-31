"""ORM models for chores: when each is next due, and a record of every run."""

import datetime
import uuid

from sqlalchemy import DateTime, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app_slices.db import KitBase

SCHEDULE = "schedule"
HAND = "hand"

RUNNING = "running"
SUCCEEDED = "succeeded"
FAILED = "failed"
INTERRUPTED = "interrupted"


class ChoreState(KitBase):
    """When a declared chore is next due: one row per name, on the database's clock.

    Not workspace-scoped: a chore is the app's, not a workspace's (`WORKSPACE_EXEMPT`).
    """

    __tablename__ = "chores"

    name: Mapped[str] = mapped_column(String(100), primary_key=True)
    next_due: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # When the standing silence was last alerted; null when none stands.
    silence_raised_at: Mapped[datetime.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ChoreRun(KitBase):
    """One run of a chore, written `running` before it starts and settled when it ends.

    `interrupted` is a run its process stopped for a shutdown; it raises and
    clears no alert. Not workspace-scoped, as `ChoreState` is not.
    """

    __tablename__ = "chore_runs"
    __table_args__ = (Index("ix_chore_runs_chore_started_at", "chore", text("started_at DESC")),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid7)
    chore: Mapped[str] = mapped_column(String(100), nullable=False)
    trigger: Mapped[str] = mapped_column(String(16), nullable=False)
    # Who ran it by hand; null for a scheduled run.
    actor: Mapped[str | None] = mapped_column(String(255), nullable=True)
    started_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)


#: Why each table has no workspace column; an app's `db/registry.py` spreads it into its own.
WORKSPACE_EXEMPT: dict[type, str] = {
    ChoreState: "no per-workspace division: when each chore the app declares is next due, one row per chore for the whole deployment",
    ChoreRun: "no per-workspace division: the record of a chore's run, which is the app's and names no workspace",
}

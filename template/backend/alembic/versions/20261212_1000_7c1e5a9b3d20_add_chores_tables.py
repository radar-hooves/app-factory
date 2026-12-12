"""add chores and chore_runs tables

Revision ID: 7c1e5a9b3d20
Revises: e2a8b4c6d1f7
Create Date: 2026-12-12 10:00:00.000000+00:00

Adds the factory's chores (`app-factory docs/design/chores.md`): `chores` holds when each
declared chore is next due, on the database's clock, which is what lets it run once per period
across every process; `chore_runs` records every run, `running` before it starts.

Neither is workspace-scoped (`db/registry.py`): a chore is the app's, not a workspace's.

An app taking this by `copier update` must repoint ``down_revision`` at its own current head.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7c1e5a9b3d20"
down_revision: str | None = "e2a8b4c6d1f7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "chores",
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("next_due", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("name"),
    )
    op.create_table(
        "chore_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("chore", sa.String(length=100), nullable=False),
        sa.Column("trigger", sa.String(length=16), nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("outcome", sa.String(length=16), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_chore_runs_chore_started_at", "chore_runs", ["chore", sa.text("started_at DESC")])


def downgrade() -> None:
    op.drop_index("ix_chore_runs_chore_started_at", table_name="chore_runs")
    op.drop_table("chore_runs")
    op.drop_table("chores")

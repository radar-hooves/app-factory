"""add chore silence

Revision ID: 3f9a1c7d52e8
Revises: b4d8f1a6c3e7
Create Date: 2026-12-24 10:00:00.000000+00:00

When each chore's standing silence was last alerted (`app-factory docs/design/chores.md`).

An app taking this by `copier update` must repoint ``down_revision`` at its own
current head.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "3f9a1c7d52e8"
down_revision: str | None = "b4d8f1a6c3e7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("chores", sa.Column("silence_raised_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("chores", "silence_raised_at")

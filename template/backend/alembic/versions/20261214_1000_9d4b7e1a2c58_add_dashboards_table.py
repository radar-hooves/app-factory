"""add the dashboards table

Revision ID: 9d4b7e1a2c58
Revises: 7c1e5a9b3d20
Create Date: 2026-12-14 10:00:00.000000+00:00

Adds the factory's dashboards slice (`app-factory docs/design/dashboards.md`): one row per
dashboard a person has arranged on one of the app's pages, its layout one JSONB document, its
`version` bumped by every write.

Personal-subject, not workspace-scoped (`db/registry.py`): it is one person's arrangement, and every
query filters by `user_id`. Depends on the barrier, which retyped `users.id`
(`docs/development/migrations.md`).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "9d4b7e1a2c58"
down_revision: str | None = "7c1e5a9b3d20"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = "2bce3d4f6105"


def upgrade() -> None:
    op.create_table(
        "dashboards",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("surface", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("layout", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_dashboards_user_id_surface_position", "dashboards", ["user_id", "surface", "position"])


def downgrade() -> None:
    op.drop_index("ix_dashboards_user_id_surface_position", table_name="dashboards")
    op.drop_table("dashboards")

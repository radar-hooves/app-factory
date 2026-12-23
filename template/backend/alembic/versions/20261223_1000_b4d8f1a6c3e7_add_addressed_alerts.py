"""add addressed alerts

Revision ID: b4d8f1a6c3e7
Revises: 6f2a8c4e9b10
Create Date: 2026-12-23 10:00:00.000000+00:00

Alerts addressed to one person or to the holders of an entitlement
(`app-factory docs/design/alerts.md`). New tables, so a release that does not
know them lists none of them to the operator.

An app taking this by `copier update` must repoint ``down_revision`` at its own
current head.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b4d8f1a6c3e7"
down_revision: str | None = "6f2a8c4e9b10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _content() -> list[sa.Column[object]]:
    now = sa.text("now()")
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("key", sa.String(length=255), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("link", sa.String(length=2048), nullable=True),
        sa.Column("raised_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
    ]


def _user() -> sa.Column[object]:
    return sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)


def upgrade() -> None:
    op.create_table(
        "user_alerts",
        *_content(),
        _user(),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", "key"),
    )
    op.create_table(
        "entitlement_alerts",
        *_content(),
        sa.Column("entitlement", sa.String(length=255), nullable=False),
        sa.UniqueConstraint("entitlement", "key"),
    )
    op.create_table(
        "alert_receipts",
        sa.Column("alert_id", sa.Uuid(), sa.ForeignKey("entitlement_alerts.id", ondelete="CASCADE"), nullable=False),
        _user(),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("alert_id", "user_id"),
    )


def downgrade() -> None:
    op.drop_table("alert_receipts")
    op.drop_table("entitlement_alerts")
    op.drop_table("user_alerts")

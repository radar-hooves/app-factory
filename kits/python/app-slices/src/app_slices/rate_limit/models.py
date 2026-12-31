"""ORM model for the rate limiter: one row per live bucket."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column

from app_slices.db import KitBase


class RateLimitCounter(KitBase):
    __tablename__ = "rate_limit_counters"

    key: Mapped[str] = mapped_column(Text, primary_key=True)
    count: Mapped[int] = mapped_column(BigInteger, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)


#: Why each table has no workspace column; an app's `db/registry.py` spreads it into its own.
WORKSPACE_EXEMPT: dict[type, str] = {
    RateLimitCounter: "no per-workspace division: deployment-wide caller/route quotas, enforced before identity or workspace resolution",
}

"""PostgreSQL fixed-window counters, as a `limits` storage."""

from collections.abc import Callable, Generator
from contextlib import contextmanager
from typing import ClassVar

from limits.storage import Storage
from sqlalchemy import Engine, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import SQLAlchemyError

SCHEME = "household-postgres"

_INCREMENT = text("""
    INSERT INTO rate_limit_counters AS counter (key, count, expires_at)
    VALUES (:key, :amount, statement_timestamp() + make_interval(secs => :expiry))
    ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN counter.expires_at <= statement_timestamp()
                     THEN EXCLUDED.count ELSE counter.count + EXCLUDED.count END,
        expires_at = CASE WHEN counter.expires_at <= statement_timestamp()
                          THEN statement_timestamp() + make_interval(secs => :expiry)
                          ELSE counter.expires_at END
    RETURNING count
""")


class PostgresStorage(Storage):
    STORAGE_SCHEME: ClassVar[list[str]] = [SCHEME]  # type: ignore[misc]

    def __init__(
        self,
        uri: str | None = None,
        wrap_exceptions: bool = False,
        *,
        engine: Callable[[], Engine],
        unavailable: type[Exception],
    ) -> None:
        super().__init__(uri, wrap_exceptions)
        self._engine = engine
        self._unavailable = unavailable

    @property
    def base_exceptions(self) -> type[Exception]:
        return self._unavailable

    @contextmanager
    def _transaction(self) -> Generator[Connection]:
        # Independent of the request's transaction: a failed handler still spent its quota.
        try:
            with self._engine().begin() as connection:
                connection.execute(text("SET LOCAL statement_timeout = '1000ms'"))
                yield connection
        except SQLAlchemyError:
            # Driver exceptions may contain credentials or bound caller keys.
            raise self._unavailable() from None

    def incr(self, key: str, expiry: int, amount: int = 1) -> int:
        with self._transaction() as connection:
            return int(connection.execute(_INCREMENT, {"key": key, "expiry": expiry, "amount": amount}).scalar_one())

    def get(self, key: str) -> int:
        with self._transaction() as connection:
            return int(
                connection.execute(
                    text(
                        "SELECT count FROM rate_limit_counters WHERE key = :key AND expires_at > statement_timestamp()"
                    ),
                    {"key": key},
                ).scalar_one_or_none()
                or 0
            )

    def get_expiry(self, key: str) -> float:
        with self._transaction() as connection:
            return float(
                connection.execute(
                    text(
                        "SELECT extract(epoch FROM COALESCE("
                        "(SELECT expires_at FROM rate_limit_counters WHERE key = :key AND expires_at > statement_timestamp()), "
                        "statement_timestamp()))"
                    ),
                    {"key": key},
                ).scalar_one()
            )

    def check(self) -> bool:
        with self._transaction() as connection:
            connection.execute(text("SELECT 1 FROM rate_limit_counters LIMIT 1"))
        return True

    def reset(self) -> int:
        with self._transaction() as connection:
            return connection.execute(text("DELETE FROM rate_limit_counters")).rowcount

    def clear(self, key: str) -> None:
        with self._transaction() as connection:
            connection.execute(text("DELETE FROM rate_limit_counters WHERE key = :key"), {"key": key})

    def prune(self) -> str:
        with self._transaction() as connection:
            deleted = connection.execute(
                text("DELETE FROM rate_limit_counters WHERE expires_at <= statement_timestamp()")
            ).rowcount
        return f"deleted {deleted} expired rate-limit counter(s)"

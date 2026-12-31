"""One rate limiter for an app: slowapi over PostgreSQL counters every worker shares.

Mount: construct one `RateLimiter` at import, decorate routes with its `.limit("5/minute")`
(the route takes `request: Request`), and in the app factory call `install`, then give the
API router the dependency it returns: SlowAPI's middleware only sees top-level routes, so
it misses handlers mounted through `include_router()`. `chore` prunes expired counters.
Tables: `models` in `db/registry.py`, and `migrations` in `alembic.ini`.
"""

import logging
from collections.abc import Callable
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import timedelta
from typing import TYPE_CHECKING, Any

from fastapi import FastAPI
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from sqlalchemy import Engine
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app_slices.rate_limit.storage import SCHEME, PostgresStorage

if TYPE_CHECKING:
    from app_slices.chores import Chore

logger = logging.getLogger(__name__)

# The default limit of the app whose request is being checked.
_DEFAULT: ContextVar[str] = ContextVar("rate_limit_default")


@dataclass
class Policy:
    """What one installed app enforces, on its `state.rate_limit`; a test may turn `enabled` on."""

    default: str
    enabled: bool


class RateLimiter(Limiter):
    _storage: PostgresStorage

    def __init__(
        self,
        *,
        engine: Callable[[], Engine],
        key: Callable[[Request], str],
        unavailable: type[Exception],
    ) -> None:
        """Bind the limiter to this app.

        Args:
            engine: the app's engine, asked at each use.
            key: whom a request counts against.
            unavailable: raised, with no arguments, when the counters cannot be reached.
        """
        super().__init__(
            key_func=key,
            default_limits=[lambda: _DEFAULT.get()],
            strategy="fixed-window",
            storage_uri=f"{SCHEME}://",
            storage_options={"engine": engine, "unavailable": unavailable},  # type: ignore[dict-item]
            swallow_errors=False,
            in_memory_fallback_enabled=False,
        )

    def get_app_config[T](self, key: str, default_value: T | None = None) -> T | None:  # type: ignore[override]
        """Take the constructor's arguments alone, never `.env` or the environment: storage fails closed."""
        return default_value

    def install(self, app: FastAPI, *, default: str, enabled: bool) -> Callable[[Request], None]:
        """Hold `app` to these settings and answer its 429s; return the API router's dependency."""
        app.state.limiter = self
        app.state.rate_limit = Policy(default, enabled)
        app.add_exception_handler(RateLimitExceeded, self.handler)
        return self._check_route

    def _check_route(self, request: Request) -> None:
        """Check the route's limits in a worker thread, including for async routes."""
        endpoint = request.scope.get("endpoint")
        if endpoint is None:
            return
        name = f"{endpoint.__module__}.{endpoint.__name__}"
        if name in self._exempt_routes:
            return
        decorated = name in self._route_limits or name in self._dynamic_route_limits
        self._check_request_limit(request, endpoint, not decorated)
        if decorated:
            # SlowAPI's decorator sees this flag and skips its inline storage check.
            request.state._rate_limiting_complete = True

    def _check_request_limit(
        self, request: Request, endpoint_func: Callable[..., Any] | None, in_middleware: bool = True
    ) -> None:
        # Both the router dependency and a decorator's inline check come through here.
        policy: Policy = request.app.state.rate_limit
        if not policy.enabled:
            request.state.view_rate_limit = None  # the decorator reads it after the handler
            return
        token = _DEFAULT.set(policy.default)
        try:
            super()._check_request_limit(request, endpoint_func, in_middleware)
        finally:
            _DEFAULT.reset(token)

    def handler(self, request: Request, exc: Exception) -> Response:
        """Return 429 with Retry-After, and log the hit as a security event.

        `security-standards.md` requires every 429 to be logged and to carry
        Retry-After; slowapi's own handler does neither consistently. The
        caller's key is logged (an address or an account id) — never a
        credential, and never the request body.
        """
        retry_after = getattr(exc, "retry_after", None) or 60
        logger.warning(
            "Rate limit exceeded",
            extra={
                "event": "rate_limit_exceeded",
                "client_key": self._key_func(request),
                "path": request.url.path,
                "method": request.method,
                "retry_after": retry_after,
            },
        )
        return JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded. Please retry later."},
            headers={"Retry-After": str(retry_after)},
        )

    @property
    def chore(self) -> Chore:
        """Delete expired buckets; in an app's declared chores while it limits."""
        from app_slices.chores import Chore  # importing it registers the chores part's tables

        return Chore(
            name="rate-limit-retention",
            run_once=self._storage.prune,
            period=timedelta(minutes=5),
            purpose="Delete expired rate-limit buckets so inactive callers leave no counters behind.",
            kind="operational",
            acts=True,
            autonomy="R2",
        )

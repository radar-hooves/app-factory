"""The limiter as an app installs it: shared PostgreSQL ceilings, per-app settings and fail-closed recovery."""

import json
import os
import select
import subprocess
import sys
import textwrap
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import timedelta

import pytest
from app_slices.rate_limit import RateLimiter
from fastapi import APIRouter, Depends, FastAPI, Request
from httpx import ASGITransport, AsyncClient
from sqlalchemy import Engine, text
from starlette.responses import JSONResponse


class Unavailable(Exception):
    pass


def _unavailable(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse({"error": "unavailable"}, status_code=503, headers={"Retry-After": "1"})


def _key(request: Request) -> str:
    return request.headers.get("x-key") or os.environ.get("RATE_LIMIT_TEST_KEY", "anyone")


# Built and decorated at import, as an app's are; each test or worker says whose engine it counts in.
_ENGINES: list[Engine] = []
limiter = RateLimiter(engine=lambda: _ENGINES[-1], key=_key, unavailable=Unavailable)
api = APIRouter()


@api.get("/plain")
async def plain() -> None:
    return None


@api.get("/cheap")
@limiter.limit("2/hour")
async def cheap(request: Request) -> None:
    return None


@api.get("/exempt")
@limiter.exempt  # type: ignore[untyped-decorator]
async def exempt() -> None:
    return None


@limiter.limit("2/hour")
def outside(request: Request) -> None:
    return None


def _app(*, default: str = "3/hour", enabled: bool = True) -> FastAPI:
    """What an app factory does: install, then give the API router the dependency."""
    app = FastAPI()
    app.add_exception_handler(Unavailable, _unavailable)
    check = limiter.install(app, default=default, enabled=enabled)
    app.include_router(api, prefix="/api", dependencies=[Depends(check)])
    # Off the router, as an app's own `register` adds one: only the decorator's inline check covers it.
    app.get("/outside")(outside)
    return app


@pytest.fixture(autouse=True)
def _counting_in(engine: Engine) -> Iterator[None]:
    _ENGINES.append(engine)
    yield
    _ENGINES.pop()


async def _codes(app: FastAPI, path: str, times: int = 6, key: str = "") -> list[int]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return [(await client.get(path, headers={"x-key": key})).status_code for _ in range(times)]


async def test_two_apps_in_one_process_each_hold_their_own_settings() -> None:
    three = _app(default="3/hour")
    five = _app(default="5/hour")
    off = _app(default="1/hour", enabled=False)
    key = uuid.uuid4().hex

    assert (await _codes(three, "/api/plain", key=key)).count(200) == 3
    assert (await _codes(five, "/api/plain", key=key)).count(200) == 5
    for path in ("/api/plain", "/api/cheap", "/outside"):
        assert await _codes(off, path, key=key) == [200] * 6, path
    assert (await _codes(three, "/outside", key=key)).count(200) == 2
    assert (await _codes(three, "/api/cheap", key=key)).count(200) == 2
    assert await _codes(three, "/api/exempt", key=key) == [200] * 6


async def test_a_429_carries_retry_after_and_logs_the_key_it_counted(caplog: pytest.LogCaptureFixture) -> None:
    app = _app(default="1/hour")
    key = f"account-{uuid.uuid4().hex}"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.get("/api/plain", headers={"x-key": key})
        refused = await client.get("/api/plain", headers={"x-key": key})
    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) > 0
    assert refused.json() == {"detail": "Rate limit exceeded. Please retry later."}
    [logged] = [r for r in caplog.records if r.message == "Rate limit exceeded"]
    assert (logged.__dict__["client_key"], logged.__dict__["event"]) == (key, "rate_limit_exceeded")


def test_the_chore_deletes_expired_buckets_alone(engine: Engine) -> None:
    chore = limiter.chore
    assert (chore.name, chore.period) == ("rate-limit-retention", timedelta(minutes=5))
    rows = text(
        "INSERT INTO rate_limit_counters VALUES (:old, 1, now() - interval '1 second'), (:new, 1, now() + interval '1 hour')"
    )
    old, new = uuid.uuid4().hex, uuid.uuid4().hex
    with engine.begin() as connection:
        connection.execute(rows, {"old": old, "new": new})
    note = chore.run_once()
    assert isinstance(note, str) and note.startswith("deleted ")
    with engine.connect() as connection:
        left: set[str] = set(connection.execute(text("SELECT key FROM rate_limit_counters")).scalars())
    assert new in left and old not in left


# Each worker is a process of its own with its own limiter and app. Only Postgres is shared.
_WORKER = textwrap.dedent(
    """
    import asyncio, json, os, sys, threading

    from httpx import ASGITransport, AsyncClient
    from sqlalchemy import create_engine, event
    from test_rate_limit import _ENGINES, _app

    engine = create_engine(os.environ["RATE_LIMIT_TEST_DATABASE"])

    @event.listens_for(engine, "before_cursor_execute")
    def check_counter_thread(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().startswith("INSERT INTO rate_limit_counters"):
            assert threading.current_thread() is not threading.main_thread(), "counter write ran on the event loop"

    _ENGINES.append(engine)
    app = _app()

    async def run():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            for line in sys.stdin:
                results = []
                for path in json.loads(line):
                    response = await client.get(path)
                    results.append([response.status_code, response.headers.get("retry-after")])
                print("RATE_LIMIT_RESULT " + json.dumps(results), flush=True)

    asyncio.run(run())
    """
)


class _Worker:
    def __init__(self, engine: Engine, key: str) -> None:
        env = {
            **os.environ,
            "PYTHONPATH": os.path.dirname(__file__),
            "RATE_LIMIT_TEST_DATABASE": engine.url.render_as_string(hide_password=False),
            "RATE_LIMIT_TEST_KEY": key,
            # Ambient SlowAPI knobs must not weaken the policy.
            "RATELIMIT_ENABLED": "false",
            "RATELIMIT_STORAGE_URL": "memory://",
            "RATELIMIT_SWALLOW_ERRORS": "true",
            "RATELIMIT_IN_MEMORY_FALLBACK_ENABLED": "true",
        }
        self.process = subprocess.Popen(
            [sys.executable, "-u", "-c", _WORKER],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            # Driver errors may contain connection detail; keep them out of the runner's transcript.
            stderr=subprocess.DEVNULL,
            bufsize=0,
            env=env,
        )

    def request(self, paths: list[str]) -> list[list[int | str | None]]:
        assert self.process.stdin is not None and self.process.stdout is not None
        self.process.stdin.write((json.dumps(paths) + "\n").encode())
        self.process.stdin.flush()
        pending = b""
        while True:
            assert select.select([self.process.stdout], [], [], 30)[0], "rate limiter worker timed out"
            chunk = os.read(self.process.stdout.fileno(), 65536)
            assert chunk, "rate limiter worker exited before responding"
            pending += chunk
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                if line.startswith(b"RATE_LIMIT_RESULT "):
                    results: list[list[int | str | None]] = json.loads(line.removeprefix(b"RATE_LIMIT_RESULT "))
                    return results

    def close(self) -> None:
        self.process.kill()
        self.process.communicate(timeout=5)


@pytest.fixture
def workers(engine: Engine) -> Iterator[tuple[list[_Worker], str]]:
    key = f"rate-limit-test-{uuid.uuid4().hex}"
    pair = []
    with ExitStack() as stack:
        for _ in range(2):
            worker = _Worker(engine, key)
            stack.callback(worker.close)
            pair.append(worker)
        yield pair, key


@pytest.mark.parametrize(("path", "ceiling"), [("/api/plain", 3), ("/api/cheap", 2)])
def test_one_ceiling_across_processes_and_window_rollover(
    engine: Engine, workers: tuple[list[_Worker], str], path: str, ceiling: int
) -> None:
    pair, key = workers
    for window in ("first", "after expiry"):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda worker: worker.request([path] * 5), pair))
        codes = [row[0] for result in results for row in result]
        assert (codes.count(200), codes.count(429)) == (ceiling, 10 - ceiling), (window, codes)
        assert all(int(row[1] or 0) > 0 for result in results for row in result if row[0] == 429)
        # Expire the persisted window without sleeping: the same processes must not keep local counts.
        with engine.begin() as connection:
            expired = connection.execute(
                text("UPDATE rate_limit_counters SET expires_at = now() - interval '1 second' WHERE key LIKE :key"),
                {"key": f"%{key}%"},
            )
            assert expired.rowcount > 0


def test_a_counter_outage_refuses_and_the_ceiling_survives_it(
    engine: Engine, workers: tuple[list[_Worker], str]
) -> None:
    pair, _ = workers
    assert pair[0].request(["/api/plain"])[0][0] == 200
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE rate_limit_counters RENAME TO rate_limit_counters_unavailable"))
    try:
        for worker in pair:
            results = worker.request(["/api/plain", "/api/cheap", "/api/exempt"])
            assert [row[0] for row in results] == [503, 503, 200], results
    finally:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE rate_limit_counters_unavailable RENAME TO rate_limit_counters"))
    # The first hit remains counted; neither worker gained a fresh in-memory allowance.
    codes = [row[0] for worker in pair for row in worker.request(["/api/plain"] * 3)]
    assert (codes.count(200), codes.count(429)) == (2, 4), codes

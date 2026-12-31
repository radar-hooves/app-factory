"""What an app loses by miswiring chores, tested as the app's own.

The app's `tests/test_chores_wiring.py` is `from app_slices.chores.wiring import *`, and its
conftest names the plugin `app_slices.wiring`. Beside the app's `app`, `client` and `session`
fixtures these take `chores_wiring`, with:

    chores      the app's `Chores`
    main        the module holding `create_app` and `lifespan_tasks`
    hooks       the module whose `CHORES` the app declares
    mcp         a callable giving the app's MCP server
    security    the settings section holding `rate_limit_enabled`
    surface     False where the app omits the chores routes and tool
"""

import asyncio
import contextlib
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app_slices.chores import Chore
from app_slices.db import metadata


def _chore(name: str) -> Chore:
    return Chore(
        name=name,
        run_once=lambda: None,
        period=timedelta(days=1),
        purpose="A probe.",
        kind="operational",
        acts=False,
        autonomy="R0",
    )


def test_a_bad_declaration_refuses_startup(chores_wiring: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(chores_wiring.hooks, "CHORES", (_chore("Bad_Name"),), raising=False)
    with pytest.raises(RuntimeError, match="Bad_Name"):
        chores_wiring.main.create_app()


def test_expired_rate_limit_counters_are_pruned_while_the_app_limits(
    chores_wiring: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(chores_wiring.security, "rate_limit_enabled", True)
    assert "rate-limit-retention" in {chore.name for chore in chores_wiring.chores.declared()}


async def test_the_app_runs_its_chores_while_it_serves(
    chores_wiring: Any, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    supervised = asyncio.Event()

    async def supervise(stopping: asyncio.Event) -> None:
        supervised.set()
        await stopping.wait()

    monkeypatch.setattr(chores_wiring.chores, "supervise", supervise)
    # The app's own pollers are not under test, and are not started for it.
    monkeypatch.setattr(chores_wiring.main, "lifespan_tasks", lambda app: contextlib.nullcontext())
    app = chores_wiring.main.create_app()
    async with app.router.lifespan_context(app):
        await asyncio.wait_for(supervised.wait(), timeout=5)


async def test_running_a_chore_needs_admin_write(chores_wiring: Any, app: FastAPI, client: AsyncClient) -> None:
    if not chores_wiring.surface:
        pytest.skip("this app omits the chores routes")
    routes = {
        operation.get("operationId"): path
        for path, operations in app.openapi()["paths"].items()
        for operation in operations.values()
    }
    run = routes["runChore"].replace("{name}", "nope")
    reader = {"x-authentik-uid": "reader", "x-authentik-username": "reader", "x-authentik-entitlements": "admin"}
    assert (await client.post(run, headers=reader)).status_code == 403
    writer = {**reader, "x-authentik-entitlements": "admin:write"}
    assert (await client.post(run, headers=writer)).status_code == 404


async def test_the_chores_tool_is_gated_on_admin_write(chores_wiring: Any) -> None:
    if not chores_wiring.surface:
        pytest.skip("this app omits the chores tool")
    tool = await chores_wiring.mcp().get_tool("chores")
    assert tool is not None, "mcp/server.py does not register the chores tool"
    assert (tool.meta or {}).get("requires") == {"module": "admin", "write": True}


def test_a_chores_alert_is_raised_and_cleared_in_the_apps_alerts(chores_wiring: Any, session: Session) -> None:
    alerts = metadata.tables.get("alerts")
    if alerts is None:
        pytest.skip("this app takes no alerts")
    sink = chores_wiring.chores._alerts
    assert sink is not None, "the app has alerts and `Chores(alerts=)` names none"
    raised = select(alerts.c.title, alerts.c.body, alerts.c.link).where(alerts.c.key == "chore:probe")
    sink.raise_alert(session, key="chore:probe", title="probe failed", body="boom", link="/settings/chores")
    assert session.execute(raised).one() == ("probe failed", "boom", "/settings/chores")
    sink.clear_alert(session, "chore:probe")
    assert session.execute(raised).one_or_none() is None

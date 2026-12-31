"""What a host app can leave out or replace, the `chores` tool, and the OpenAPI an app's types come from."""

import json
import sys
import types
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import timedelta
from zoneinfo import ZoneInfo

import pytest
from app_slices.chores import Chore, Chores
from app_slices.openapi import app_openapi, main
from fastapi import FastAPI, params
from fastmcp import Client, FastMCP
from fastmcp.exceptions import ToolError
from httpx import ASGITransport, AsyncClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker


@dataclass
class Caller:
    id: str = "a-machine"
    username: str = "a-person"


def _session() -> Iterator[Session]:
    raise AssertionError("no route here reaches the database")


def _chore(name: str) -> Chore:
    return Chore(
        name=name,
        run_once=lambda: "did it",
        period=timedelta(days=1),
        purpose="A probe.",
        kind="operational",
        acts=False,
        autonomy="R0",
    )


@pytest.fixture
def chores(engine: Engine) -> Iterator[Chores]:
    factory = sessionmaker(engine, expire_on_commit=False)
    declared = (_chore("probe"), _chore("spare"))
    yield Chores(
        declared=lambda: tuple(chore for chore in declared if chore.name != "spare"),
        engine=lambda: engine,
        sessions=lambda: factory,
        zone=lambda: ZoneInfo("UTC"),
        scheduled=lambda: False,
    )
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM chore_runs"))
        connection.execute(text("DELETE FROM chores"))


def _include(app: FastAPI, chores: Chores) -> None:
    gate = params.Depends(lambda: None)
    app.include_router(chores.router(session=_session, actor=Caller, read=gate, write=gate), prefix="/api/chores")


async def test_an_app_takes_the_lifespan_without_the_router_the_tool_or_a_chore(chores: Chores) -> None:
    app = FastAPI(lifespan=chores.lifespan)
    async with app.router.lifespan_context(app):
        assert app.state.chores_supervisor is not None
    assert app.openapi()["paths"] == {}
    async with Client(FastMCP(on_duplicate="error")) as client:
        assert await client.list_tools() == []
    assert [chore.name for chore in chores.declared()] == ["probe"]


async def test_a_route_registered_first_replaces_the_kits(chores: Chores) -> None:
    app = FastAPI()

    @app.get("/api/chores/", operation_id="ownChores")
    def own() -> list[str]:
        return ["own"]

    _include(app, chores)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        assert (await http.get("/api/chores/")).json() == ["own"]
    # FastAPI serves the first and documents the last: /openapi.json shows the kit's operation,
    # the app's own types its own.
    assert app.openapi()["paths"]["/api/chores/"]["get"]["operationId"] == "listChores"
    assert app_openapi(app)["paths"] == {"/api/chores/": {"get": app_openapi(app)["paths"]["/api/chores/"]["get"]}}
    assert app_openapi(app)["paths"]["/api/chores/"]["get"]["operationId"] == "ownChores"


def test_the_app_document_leaves_out_the_kits_routes_and_schemas(
    chores: Chores, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    app = FastAPI()
    app.add_api_route("/api/own", lambda: None)
    _include(app, chores)
    assert "ChoreRead" in app.openapi()["components"]["schemas"]

    module = types.ModuleType("probe_app")
    module.__dict__["app"] = app
    monkeypatch.setitem(sys.modules, "probe_app", module)
    main("probe_app:app")

    document = json.loads(capsys.readouterr().out)
    assert list(document["paths"]) == ["/api/own"]
    assert "ChoreRead" not in json.dumps(document)


async def test_an_app_replaces_the_tool_by_registering_its_own(chores: Chores) -> None:
    mcp = FastMCP(on_duplicate="error")

    @mcp.tool(name="chores")
    def own() -> str:
        return "own"

    async with Client(mcp) as client:
        assert (await client.call_tool("chores", {})).data == "own"
    with pytest.raises(ValueError, match="chores"):
        chores.register_tool(mcp, meta={}, actor=Caller)


async def test_the_tool_lists_runs_and_runs_by_hand(chores: Chores) -> None:
    mcp = FastMCP(on_duplicate="error")
    chores.register_tool(mcp, meta={"requires": "admin"}, actor=Caller)

    async with Client(mcp) as client:
        [tool] = await client.list_tools()
        assert (tool.name, (tool.meta or {})["requires"]) == ("chores", "admin")
        listed = (await client.call_tool("chores", {"action": "list"})).structured_content
        assert listed is not None
        assert [(chore["name"], chore["escalation"]) for chore in listed["result"]] == [("probe", "silent")]
        ran = (await client.call_tool("chores", {"action": "run", "name": "probe"})).structured_content
        assert ran is not None
        assert (ran["result"]["actor"], ran["result"]["outcome"]) == ("a-machine", "running")
        await chores.shutdown()
        runs = (await client.call_tool("chores", {"action": "runs", "name": "probe"})).structured_content
        assert runs is not None
        assert [run["actor"] for run in runs["result"]] == ["a-machine"]
        with pytest.raises(ToolError) as refused:
            await client.call_tool("chores", {"action": "run", "name": "nope"})
        assert json.loads(str(refused.value)) == {"error": "not_found", "message": "Chore nope not found"}

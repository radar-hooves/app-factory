"""The dashboards slice: declarations, the service against a real Postgres, and the routes over HTTP.

Each test declares its own components and presets into a fresh registry (`conftest.py`), so the
slice is proved whatever an app declares.
"""

import re
import sys
import threading
import types
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal

import pytest
from app_slices.dashboards import (
    Invalid,
    NotFound,
    StaleVersion,
    declare_component,
    declare_preset,
    discover,
    models,
    router,
    schemas,
    service,
)
from app_slices.dashboards.declare import all_components, get_preset
from fastapi import params
from fastapi.routing import APIRoute
from httpx import AsyncClient
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

SURFACE = "spending"
TOTAL = "spend.total"
LIST = "spend.list"
MEMBER = {"x-grade": "member"}


class TotalConfig(BaseModel):
    period: Literal["month", "year"] = "month"


@pytest.fixture(autouse=True)
def _declared() -> None:
    declare_component(
        TOTAL,
        surface=SURFACE,
        title="Spend",
        description="Total spend",
        size=(6, 4),
        min=(3, 2),
        max=(12, 8),
        config=TotalConfig,
    )
    declare_component(LIST, surface=SURFACE, title="List", description="Recent spend", size=(12, 6))
    declare_component("other.card", surface="other", title="Other", description="", size=(4, 4))
    declare_preset(
        "overview",
        surface=SURFACE,
        title="Overview",
        default=True,
        items=[
            {"component": TOTAL, "config": {"period": "year"}, "x": 0, "y": 0, "w": 6, "h": 4},
            {"component": LIST, "config": {}, "x": 6, "y": 0, "w": 12, "h": 6, "pinned": True},
        ],
    )
    declare_preset("empty", surface=SURFACE, title="Blank", items=[])


def _as(user: str) -> dict[str, str]:
    return MEMBER | {"x-user": user}


def _first(sessions: sessionmaker[Session], user: uuid.UUID, surface: str = SURFACE) -> schemas.Dashboard:
    with sessions.begin() as db:
        summary = service.list_dashboards(db, user, surface)[0]
        return service.get_dashboard(db, user, summary.id)


# ── Declarations ─────────────────────────────────────────────────────────────


def test_a_duplicate_component_or_preset_is_refused() -> None:
    with pytest.raises(ValueError, match="already declared"):
        declare_component(TOTAL, surface=SURFACE, title="x", description="", size=(1, 1))
    with pytest.raises(ValueError, match="already declared"):
        declare_preset("overview", surface=SURFACE, title="x", items=[])
    declare_preset("overview", surface="other", title="Same key, another surface", items=[])


@pytest.mark.parametrize(
    "sizes",
    [
        {"size": (25, 2)},
        {"size": (0, 2)},
        {"size": (2, 0)},
        {"size": (2, 2), "min": (3, 1)},
        {"size": (6, 2), "max": (5, 4)},
        {"size": (2, 2), "min": (3, 3), "max": (2, 2)},
    ],
)
def test_a_component_sized_outside_the_grid_or_its_own_limits_is_refused(sizes: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        declare_component("bad", surface=SURFACE, title="Bad", description="", **sizes)


def test_a_preset_naming_an_undeclared_component_or_out_of_bounds_fails_validation() -> None:
    service.validate_presets()
    declare_preset(
        "ghost", surface=SURFACE, title="Ghost", items=[{"component": "spend.nope", "x": 0, "y": 0, "w": 2, "h": 2}]
    )
    with pytest.raises(ValueError, match="ghost"):
        service.validate_presets()


def test_a_preset_for_another_surface_is_not_this_surfaces_component() -> None:
    declare_preset(
        "wrong", surface="other", title="Wrong", items=[{"component": TOTAL, "x": 0, "y": 0, "w": 4, "h": 4}]
    )
    with pytest.raises(ValueError, match="not declared for surface"):
        service.validate_presets()


def test_the_default_preset_is_the_flagged_one_else_the_first() -> None:
    assert get_preset(SURFACE) is not None and get_preset(SURFACE).key == "overview"  # type: ignore[union-attr]
    declare_preset("a", surface="s2", title="A", items=[])
    declare_preset("b", surface="s2", title="B", items=[], default=True)
    declare_preset("c", surface="s3", title="C", items=[])
    declare_preset("d", surface="s3", title="D", items=[])
    assert get_preset("s2").key == "b"  # type: ignore[union-attr]
    assert get_preset("s3").key == "c"  # type: ignore[union-attr]
    assert get_preset("nowhere") is None


def test_discover_imports_each_domains_dashboards_module(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = f"domains_{uuid.uuid4().hex[:8]}"
    domain = tmp_path / package / "ledger"
    domain.mkdir(parents=True)
    (domain / "dashboards.py").write_text(
        "from app_slices.dashboards import declare_component\n"
        "declare_component('ledger.balance', surface='ledger', title='Balance', description='', size=(4, 3))\n"
    )
    (tmp_path / package / "other").mkdir()
    (tmp_path / package / "other" / "settings.py").write_text("raise RuntimeError('not a dashboards module')\n")
    monkeypatch.syspath_prepend(str(tmp_path))
    domains = __import__(package)
    discover(domains)
    discover(domains)  # idempotent
    assert [c.key for c in all_components("ledger")] == ["ledger.balance"]
    sys.modules.pop(package, None)


# ── Validation ───────────────────────────────────────────────────────────────


def _item(**changes: Any) -> dict[str, Any]:
    return {"id": "a", "component": TOTAL, "config": {}, "x": 0, "y": 0, "w": 6, "h": 4} | changes


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"x": -1}, "within the 24 columns"),
        ({"w": 0}, "within the 24 columns"),
        ({"x": 20, "w": 6}, "within the 24 columns"),
        ({"y": -1}, "y must be 0"),
        ({"h": 0}, "h at least 1"),
        ({"w": 2}, "below the minimum"),
        ({"h": 1}, "below the minimum"),
        ({"w": 13}, "above the maximum"),
        ({"h": 9}, "above the maximum"),
        ({"component": "spend.nope"}, "not declared"),
        ({"component": "other.card"}, "not declared for surface"),
        ({"config": {"period": "decade"}}, "config"),
        ({"component": LIST, "w": 12, "h": 6, "config": {"x": 1}}, "takes no config"),
    ],
)
def test_an_item_outside_the_grid_or_its_components_limits_is_refused(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID], changes: dict[str, Any], message: str
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db, pytest.raises(Invalid, match=message):
        service.replace_items(db, user, board.id, [_item(**changes)])


def test_the_edges_of_the_grid_are_in_bounds(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        done = service.replace_items(
            db, user, board.id, [_item(x=18, w=6, y=0), _item(id="b", w=12, h=8, x=0, y=100, config={"period": "year"})]
        )
    assert [(i.x, i.w) for i in done.items] == [(18, 6), (0, 12)]


def test_two_items_may_not_share_an_id(sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db, pytest.raises(Invalid, match="appears twice"):
        service.replace_items(db, user, board.id, [_item(), _item(y=4)])


def test_a_config_is_stored_as_the_component_validated_it(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        done = service.replace_items(db, user, board.id, [_item()])
    assert done.items[0].config == {"period": "month"}


# ── First visit ──────────────────────────────────────────────────────────────


def test_a_first_visit_clones_the_default_preset_with_fresh_ids(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    ana, ben = make_user(), make_user()
    one, two = _first(sessions, ana), _first(sessions, ben)

    assert (one.name, one.position, one.version) == ("Overview", 0, 1)
    assert [(i.component, i.config, i.w, i.pinned) for i in one.items] == [
        (TOTAL, {"period": "year"}, 6, False),
        (LIST, {}, 12, True),
    ]
    ids = {i.id for i in one.items} | {i.id for i in two.items}
    assert len(ids) == 4
    for item in one.items:
        assert uuid.UUID(item.id)


def test_a_second_visit_finds_the_same_dashboard(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    first = _first(sessions, user)
    with sessions.begin() as db:
        again = service.list_dashboards(db, user, SURFACE)
    assert [d.id for d in again] == [first.id]


def test_a_surface_with_no_preset_starts_with_an_empty_dashboard(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    board = _first(sessions, make_user(), "other")
    assert (board.name, board.items) == ("Dashboard", [])


def test_an_undeclared_surface_is_refused_and_writes_no_row(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    with sessions.begin() as db:
        for call in (
            lambda: service.list_dashboards(db, user, "junk"),
            lambda: service.create_dashboard(db, user, "junk", "X"),
            lambda: service.list_components("junk"),
            lambda: service.list_presets("junk"),
        ):
            with pytest.raises(NotFound):
                call()
        assert db.scalar(select(func.count()).select_from(models.Dashboard)) == 0


def test_two_first_visits_at_once_make_one_dashboard(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    barrier = threading.Barrier(2)
    seen: list[list[uuid.UUID]] = []

    def visit() -> None:
        with sessions.begin() as db:
            barrier.wait()
            seen.append([d.id for d in service.list_dashboards(db, user, SURFACE)])

    threads = [threading.Thread(target=visit) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    with sessions.begin() as db:
        assert len(service.list_dashboards(db, user, SURFACE)) == 1
    assert seen[0] == seen[1]


def test_create_adds_after_the_last_and_clones_a_named_preset(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    _first(sessions, user)
    with sessions.begin() as db:
        blank = service.create_dashboard(db, user, SURFACE, "Mine")
        cloned = service.create_dashboard(db, user, SURFACE, "Copy", "overview")
        with pytest.raises(Invalid, match="No preset"):
            service.create_dashboard(db, user, SURFACE, "Nope", "missing")
    assert (blank.position, blank.items, cloned.position, len(cloned.items)) == (1, [], 2, 2)


# ── Writes and the lock ──────────────────────────────────────────────────────


def test_a_write_returns_the_whole_dashboard_at_the_next_version(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        done = service.update_dashboard(db, user, board.id, version=1, items=board.items[:1], name="Renamed")
    assert (done.version, done.name, len(done.items)) == (2, "Renamed", 1)
    assert _first(sessions, user).version == 2


def test_a_stale_write_is_refused_with_the_current_dashboard(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        service.update_dashboard(db, user, board.id, version=1, items=board.items[:1])
    with sessions.begin() as db, pytest.raises(StaleVersion) as stale:
        service.update_dashboard(db, user, board.id, version=1, items=[], name="Lost")
    assert stale.value.dashboard.version == 2 and len(stale.value.dashboard.items) == 1
    assert _first(sessions, user).name == "Overview"


def test_add_goes_below_the_lowest_card_at_the_declared_size(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)  # lowest card ends at y = 6
    with sessions.begin() as db:
        done = service.add_item(db, user, board.id, TOTAL, {"period": "month"})
        placed = service.add_item(db, user, board.id, LIST, x=3, y=1, w=5, h=2)
    added = done.items[-1]
    assert (added.x, added.y, added.w, added.h, added.pinned) == (0, 6, 6, 4, False)
    assert uuid.UUID(added.id)
    last = placed.items[-1]
    assert (last.x, last.y, last.w, last.h) == (3, 1, 5, 2)
    assert placed.version == 3


def test_add_refuses_a_component_of_another_surface_or_a_bad_config(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        with pytest.raises(Invalid, match="not declared for surface"):
            service.add_item(db, user, board.id, "other.card")
        with pytest.raises(Invalid, match="config"):
            service.add_item(db, user, board.id, TOTAL, {"period": "never"})


def test_an_item_write_checks_the_version_only_when_one_is_given(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        service.add_item(db, user, board.id, TOTAL)  # no expected_version: uses the version it read
        service.add_item(db, user, board.id, TOTAL, expected_version=2)
    with sessions.begin() as db, pytest.raises(StaleVersion) as stale:
        service.add_item(db, user, board.id, TOTAL, expected_version=1)
    assert stale.value.dashboard.version == 3
    assert str(stale.value.dashboard.version) in str(stale.value)


def test_move_changes_only_what_is_given_and_refuses_what_breaks_the_grid(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    target = board.items[0]
    with sessions.begin() as db:
        moved = service.move_item(db, user, board.id, target.id, x=2, pinned=True, expected_version=1)
        with pytest.raises(Invalid):
            service.move_item(db, user, board.id, target.id, w=99)
        with pytest.raises(NotFound):
            service.move_item(db, user, board.id, "no-such-item")
    first = moved.items[0]
    assert (first.x, first.y, first.w, first.h, first.pinned) == (2, 0, 6, 4, True)
    assert moved.version == 2


def test_remove_drops_one_item(sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        done = service.remove_item(db, user, board.id, board.items[0].id)
        with pytest.raises(NotFound):
            service.remove_item(db, user, board.id, board.items[0].id)
    assert [i.component for i in done.items] == [LIST]


def test_replace_gives_an_item_with_no_id_a_fresh_one(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    raw = {"component": LIST, "x": 0, "y": 0, "w": 12, "h": 6}
    with sessions.begin() as db:
        done = service.replace_items(db, user, board.id, [raw, raw])
    assert len({i.id for i in done.items}) == 2


def test_reset_replaces_the_layout_from_a_preset(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        service.update_dashboard(db, user, board.id, version=1, items=[])
        blank = service.reset_dashboard(db, user, board.id, version=2, preset="empty")
        back = service.reset_dashboard(db, user, board.id, version=3)
        with pytest.raises(Invalid, match="No preset"):
            service.reset_dashboard(db, user, board.id, version=4, preset="missing")
        with pytest.raises(StaleVersion):
            service.reset_dashboard(db, user, board.id, version=1)
    assert blank.items == [] and blank.version == 3
    assert (len(back.items), back.version, back.name) == (2, 4, "Overview")
    assert {i.id for i in back.items}.isdisjoint({i.id for i in board.items})


def test_delete_removes_the_dashboard(sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]) -> None:
    user = make_user()
    board = _first(sessions, user)
    with sessions.begin() as db:
        service.delete_dashboard(db, user, board.id)
        with pytest.raises(NotFound):
            service.get_dashboard(db, user, board.id)
        with pytest.raises(NotFound):
            service.delete_dashboard(db, user, board.id)


# ── One person's dashboards are theirs ───────────────────────────────────────


def test_another_persons_dashboard_is_not_found_by_every_call(
    sessions: sessionmaker[Session], make_user: Callable[[], uuid.UUID]
) -> None:
    ana, ben = make_user(), make_user()
    board = _first(sessions, ana)
    item = board.items[0].id
    calls: list[Callable[[Session], object]] = [
        lambda db: service.get_dashboard(db, ben, board.id),
        lambda db: service.update_dashboard(db, ben, board.id, version=1, items=[]),
        lambda db: service.reset_dashboard(db, ben, board.id, version=1),
        lambda db: service.delete_dashboard(db, ben, board.id),
        lambda db: service.add_item(db, ben, board.id, TOTAL),
        lambda db: service.move_item(db, ben, board.id, item, x=1),
        lambda db: service.remove_item(db, ben, board.id, item),
        lambda db: service.replace_items(db, ben, board.id, []),
    ]
    for call in calls:
        with sessions.begin() as db, pytest.raises(NotFound):
            call(db)
    with sessions.begin() as db:
        assert [d.id for d in service.list_dashboards(db, ben, SURFACE)] != [board.id]
    assert _first(sessions, ana) == board


# ── Over HTTP ────────────────────────────────────────────────────────────────


async def test_every_route_takes_the_gate(client: AsyncClient) -> None:
    assert (await client.get("/api/dashboards?surface=spending", headers={"x-user": "ana"})).status_code == 403
    assert (
        await client.get("/api/dashboards/components?surface=spending", headers={"x-user": "ana"})
    ).status_code == 403


async def test_the_declarations_are_served(client: AsyncClient) -> None:
    components = (await client.get(f"/api/dashboards/components?surface={SURFACE}", headers=_as("ana"))).json()
    total = next(c for c in components if c["key"] == TOTAL)
    assert total["size"] == {"w": 6, "h": 4}
    assert total["min"] == {"w": 3, "h": 2}
    assert total["max"] == {"w": 12, "h": 8}
    assert total["config_schema"]["properties"]["period"]["enum"] == ["month", "year"]
    listed = next(c for c in components if c["key"] == LIST)
    assert (listed["max"], listed["config_schema"]) == (None, None)

    presets = (await client.get(f"/api/dashboards/presets?surface={SURFACE}", headers=_as("ana"))).json()
    assert [(p["key"], p["default"]) for p in presets] == [("overview", True), ("empty", False)]
    assert presets[0]["items"][1] == {
        "component": LIST,
        "config": {},
        "x": 6,
        "y": 0,
        "w": 12,
        "h": 6,
        "pinned": True,
    }


async def test_listing_clones_the_preset_and_get_returns_the_whole_dashboard_with_its_etag(
    client: AsyncClient,
) -> None:
    listed = (await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))).json()
    assert [(d["name"], d["position"], d["version"]) for d in listed] == [("Overview", 0, 1)]
    assert set(listed[0]) == {"id", "surface", "name", "position", "version"}

    got = await client.get(f"/api/dashboards/{listed[0]['id']}", headers=_as("ana"))
    assert got.status_code == 200 and got.headers["etag"] == '"1"'
    body = got.json()
    assert set(body) == {"id", "surface", "name", "position", "version", "items"}
    assert set(body["items"][0]) == {"id", "component", "config", "x", "y", "w", "h", "pinned"}


async def test_a_request_naming_the_current_etag_gets_304_and_no_body(client: AsyncClient) -> None:
    board = (await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))).json()[0]
    url = f"/api/dashboards/{board['id']}"
    for tag in ('"1"', 'W/"1"', '"0", "1"', "*"):
        same = await client.get(url, headers=_as("ana") | {"if-none-match": tag})
        assert (same.status_code, same.content) == (304, b""), tag
    assert same.headers["etag"] == '"1"'
    moved = await client.get(url, headers=_as("ana") | {"if-none-match": '"0"'})
    assert moved.status_code == 200


async def test_put_replaces_the_layout_and_a_stale_put_is_409_with_the_current_dashboard(
    client: AsyncClient,
) -> None:
    board = (await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))).json()[0]
    url = f"/api/dashboards/{board['id']}"
    items = (await client.get(url, headers=_as("ana"))).json()["items"]

    written = await client.put(url, json={"name": "Mine", "items": items[:1], "version": 1}, headers=_as("ana"))
    assert written.status_code == 200
    assert (written.json()["version"], written.json()["name"], len(written.json()["items"])) == (2, "Mine", 1)
    assert (await client.get(url, headers=_as("ana"))).headers["etag"] == '"2"'

    stale = await client.put(url, json={"items": [], "version": 1}, headers=_as("ana"))
    assert stale.status_code == 409
    body = stale.json()
    assert (body["error"], body["dashboard"]["version"], len(body["dashboard"]["items"])) == ("stale_version", 2, 1)
    assert "version 2" in body["message"]


async def test_an_invalid_layout_is_422_in_the_household_error_body(client: AsyncClient) -> None:
    board = (await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))).json()[0]
    bad = {"id": "x", "component": TOTAL, "config": {}, "x": 20, "y": 0, "w": 6, "h": 4, "pinned": False}
    refused = await client.put(
        f"/api/dashboards/{board['id']}", json={"items": [bad], "version": 1}, headers=_as("ana")
    )
    assert refused.status_code == 422
    assert set(refused.json()) == {"error", "message"}
    assert "24 columns" in refused.json()["message"]


async def test_create_reset_and_delete_over_http(client: AsyncClient) -> None:
    await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))
    made = await client.post(
        "/api/dashboards", json={"surface": SURFACE, "name": "Second", "preset": "overview"}, headers=_as("ana")
    )
    assert made.status_code == 201
    board = made.json()
    assert (board["position"], len(board["items"])) == (1, 2)

    reset = await client.post(
        f"/api/dashboards/{board['id']}/reset", json={"version": 1, "preset": "empty"}, headers=_as("ana")
    )
    assert (reset.status_code, reset.json()["items"], reset.json()["version"]) == (200, [], 2)
    stale = await client.post(f"/api/dashboards/{board['id']}/reset", json={"version": 1}, headers=_as("ana"))
    assert (stale.status_code, stale.json()["error"]) == (409, "stale_version")

    assert (await client.delete(f"/api/dashboards/{board['id']}", headers=_as("ana"))).status_code == 204
    assert (await client.delete(f"/api/dashboards/{board['id']}", headers=_as("ana"))).status_code == 404
    unknown = await client.post(
        "/api/dashboards", json={"surface": SURFACE, "name": "X", "preset": "nope"}, headers=_as("ana")
    )
    assert unknown.status_code == 422


async def test_an_undeclared_surface_is_404_and_writes_no_row(
    client: AsyncClient, sessions: sessionmaker[Session]
) -> None:
    for url in ("/api/dashboards?surface=junk", "/api/dashboards/components?surface=junk"):
        refused = await client.get(url, headers=_as("ana"))
        assert (refused.status_code, refused.json()["error"]) == (404, "not_found")
    made = await client.post("/api/dashboards", json={"surface": "junk", "name": "X"}, headers=_as("ana"))
    assert made.status_code == 404
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(models.Dashboard)) == 0


async def test_an_over_long_surface_is_422(client: AsyncClient) -> None:
    long = "s" * 101
    assert (await client.get(f"/api/dashboards?surface={long}", headers=_as("ana"))).status_code == 422
    assert (await client.get(f"/api/dashboards/presets?surface={long}", headers=_as("ana"))).status_code == 422
    made = await client.post("/api/dashboards", json={"surface": long, "name": "X"}, headers=_as("ana"))
    assert made.status_code == 422


async def test_another_persons_dashboard_is_404_on_every_route(client: AsyncClient) -> None:
    board = (await client.get(f"/api/dashboards?surface={SURFACE}", headers=_as("ana"))).json()[0]
    url = f"/api/dashboards/{board['id']}"
    other = _as("ben")
    assert (await client.get(url, headers=other)).status_code == 404
    assert (await client.put(url, json={"items": [], "version": 1}, headers=other)).status_code == 404
    assert (await client.post(f"{url}/reset", json={"version": 1}, headers=other)).status_code == 404
    assert (await client.delete(url, headers=other)).status_code == 404
    assert (await client.get(url, headers=_as("ana"))).status_code == 200


def _nobody() -> Any:
    return None


def test_every_route_has_a_camel_case_operation_id() -> None:
    no_domains = types.ModuleType("no_domains")
    no_domains.__path__ = []
    routes = router(domains=no_domains, session=lambda: iter(()), actor=_nobody, gate=params.Depends(_nobody)).routes
    ids = [r.operation_id for r in routes if isinstance(r, APIRoute)]
    assert len(ids) == 8
    assert all(i is not None and re.fullmatch(r"[a-z]+(?:[A-Z][a-z]+)*", i) for i in ids), ids

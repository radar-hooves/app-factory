"""The palette slice, driven through HTTP: what is stored, what is served, what is refused."""

import pytest
from app_slices import palette as palette_module
from app_slices.palette import Palette, stylesheet
from app_slices.settings.models import SettingChange
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

BG = "--ds-color-background"


def _as(user: str, grade: str | None = None) -> dict[str, str]:
    return {"x-user": user} | ({"x-grade": grade} if grade else {})


async def test_an_empty_palette_serves_both_blocks_empty(client: AsyncClient) -> None:
    response = await client.get("/api/palette/stylesheet.css")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/css")
    assert response.headers["cache-control"] == "no-cache"
    assert response.text == ":root:not(.dark){}\n:root.dark{}\n"


async def test_a_write_reaches_the_stylesheet_and_revalidates(client: AsyncClient) -> None:
    body = {"light": {BG: "#ABCDEF"}, "dark": {BG: "#102030"}}
    put = await client.put("/api/palette/", json=body, headers=_as("an-admin", "write"))
    assert put.status_code == 200
    assert put.json() == {"light": {BG: "#abcdef"}, "dark": {BG: "#102030"}}

    sheet = await client.get("/api/palette/stylesheet.css")
    assert sheet.text == f":root:not(.dark){{{BG}:#abcdef!important;}}\n:root.dark{{{BG}:#102030!important;}}\n"
    again = await client.get("/api/palette/stylesheet.css", headers={"if-none-match": sheet.headers["etag"]})
    assert again.status_code == 304


async def test_an_empty_put_returns_the_app_to_what_it_ships(client: AsyncClient) -> None:
    await client.put("/api/palette/", json={"light": {BG: "#abcdef"}}, headers=_as("an-admin", "write"))
    await client.put("/api/palette/", json={}, headers=_as("an-admin", "write"))
    assert (await client.get("/api/palette/", headers=_as("an-admin", "read"))).json() == {"light": {}, "dark": {}}


async def test_history_records_each_colour_that_moved(client: AsyncClient, sessions: sessionmaker[Session]) -> None:
    await client.put("/api/palette/", json={"light": {BG: "#111111"}}, headers=_as("an-admin", "write"))
    await client.put("/api/palette/", json={"light": {BG: "#111111"}}, headers=_as("an-admin", "write"))
    await client.put("/api/palette/", json={"light": {BG: "#222222"}}, headers=_as("an-admin", "write"))
    await client.put("/api/palette/", json={}, headers=_as("an-admin", "write"))
    with sessions() as db:
        changes = [
            (c.old_value, c.new_value) for c in db.scalars(select(SettingChange).order_by(SettingChange.changed_at))
        ]
    assert changes == [(None, "#111111"), ("#111111", "#222222"), ("#222222", "")]


async def test_gates(client: AsyncClient) -> None:
    assert (await client.get("/api/palette/", headers=_as("nobody"))).status_code == 403
    assert (await client.put("/api/palette/", json={}, headers=_as("viewer", "read"))).status_code == 403


@pytest.mark.parametrize(
    "light",
    [
        {BG: "red;}body{display:none"},
        {BG: "url(//evil)"},
        {BG: "</style>"},
        {BG: "#12345"},
        {BG: "oklch(0.5 0.1 20)"},
        {"--x;}body{": "#ffffff"},
        {"color": "#ffffff"},
        {"--Upper": "#ffffff"},
    ],
)
async def test_nothing_but_a_name_and_a_hex_colour_is_accepted(client: AsyncClient, light: dict[str, str]) -> None:
    response = await client.put("/api/palette/", json={"light": light}, headers=_as("an-admin", "write"))
    assert response.status_code == 422


def test_stylesheet_is_sorted_and_stable() -> None:
    palette = Palette(light={"--b": "#000000", "--a": "#ffffff"})
    assert stylesheet(palette) == ":root:not(.dark){--a:#ffffff!important;--b:#000000!important;}\n:root.dark{}\n"


async def test_an_unreachable_store_serves_the_shipped_palette_not_a_500(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def down(_: Session) -> Palette:
        raise OperationalError("select", {}, Exception("down"))

    monkeypatch.setattr(palette_module, "read_palette", down)
    response = await client.get("/api/palette/stylesheet.css")
    assert response.status_code == 200
    assert response.text == ":root:not(.dark){}\n:root.dark{}\n"
    assert response.headers["cache-control"] == "no-store"

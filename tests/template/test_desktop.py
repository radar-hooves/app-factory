"""The desktop skeleton: a Tauri app's shell links only what its own stamp ships."""

import json
import re
from pathlib import Path

import pytest
from render import render


def stamp_desktop(dark_first: str = "false") -> Path:
    return render(
        skeleton="desktop",
        project_name="desk",
        frontend_port="1499",
        bundle_identifier="com.example.desk",
        dark_first=dark_first,
    )


@pytest.mark.parametrize("dark_first", ["true", "false"])
def test_app_html_links_only_files_the_stamp_ships(dark_first: str) -> None:
    app = stamp_desktop(dark_first)
    html = (app / "src/app.html").read_text()
    linked = re.findall(r'(?:src|href)="/?(?:%sveltekit\.assets%/)?([^"]+)"', html)
    assert [p for p in linked if not (app / "static" / p).is_file()] == []
    assert ("/dark-seed.js" in html) == (dark_first == "true")


def test_stamp_supplies_a_per_user_nsis_bundle() -> None:
    tauri = stamp_desktop() / "src-tauri"
    config = json.loads((tauri / "tauri.conf.json").read_text())
    windows = json.loads((tauri / "tauri.windows.conf.json").read_text())
    assert config["build"]["runner"].endswith("cargo-codesign.sh")
    assert windows["build"] == {"runner": None, "beforeBundleCommand": None}
    assert windows["bundle"]["targets"] == ["nsis"]
    assert windows["bundle"]["windows"]["nsis"]["installMode"] == "currentUser"
    assert windows["bundle"]["windows"]["webviewInstallMode"]["type"] == "downloadBootstrapper"
    assert any(icon.endswith(".ico") and (tauri / icon).is_file() for icon in config["bundle"]["icon"])

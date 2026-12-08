"""The desktop skeleton: a Tauri app's shell links only what its own stamp ships."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def stamp_desktop(tmp_path: Path, dark_first: str = "false") -> None:
    uvx = shutil.which("uvx")
    assert uvx
    answers = {
        "skeleton": "desktop",
        "project_name": "desk",
        "description": "scratch",
        "frontend_port": "1499",
        "bundle_identifier": "com.example.desk",
        "dark_first": dark_first,
    }
    subprocess.run(
        [uvx, "copier", "copy", "--defaults", "--trust", "--vcs-ref=HEAD"]
        + [f"--data={k}={v}" for k, v in answers.items()]
        + [str(ROOT), str(tmp_path)],
        check=True,
        capture_output=True,
    )


@pytest.mark.parametrize("dark_first", ["true", "false"])
def test_app_html_links_only_files_the_stamp_ships(tmp_path: Path, dark_first: str) -> None:
    stamp_desktop(tmp_path, dark_first)
    html = (tmp_path / "src/app.html").read_text()
    linked = re.findall(r'(?:src|href)="/?(?:%sveltekit\.assets%/)?([^"]+)"', html)
    assert [p for p in linked if not (tmp_path / "static" / p).is_file()] == []
    assert ("/dark-seed.js" in html) == (dark_first == "true")


def test_stamp_supplies_a_per_user_nsis_bundle(tmp_path: Path) -> None:
    stamp_desktop(tmp_path)
    tauri = tmp_path / "src-tauri"
    config = json.loads((tauri / "tauri.conf.json").read_text())
    windows = json.loads((tauri / "tauri.windows.conf.json").read_text())
    assert config["build"]["runner"].endswith("cargo-codesign.sh")
    assert windows["build"] == {"runner": None, "beforeBundleCommand": None}
    assert windows["bundle"]["targets"] == ["nsis"]
    assert windows["bundle"]["windows"]["nsis"]["installMode"] == "currentUser"
    assert windows["bundle"]["windows"]["webviewInstallMode"]["type"] == "downloadBootstrapper"
    release = (tmp_path / ".github/workflows/release.yaml").read_text()
    assert "args: '--runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis'" in release
    assert release.count("runner: [self-hosted, atlas]") == 2
    flake = (tmp_path / "flake.nix").read_text()
    assert "cargo-xwin" in flake and "nsis" in flake
    assert any(icon.endswith(".ico") and (tauri / icon).is_file() for icon in config["bundle"]["icon"])

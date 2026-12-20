"""An app updated across the release that dropped `check-colour-surface.mjs` ends with a `lint:colour` that resolves."""

import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BEFORE = "v2026.12.32"
ANSWERS = {
    "factory_selftest": "true",
    "project_name": "colour-migration",
    "description": "scratch",
    "backend_port": "8398",
    "frontend_port": "5198",
    "frontend_e2e_port": "5228",
    "postgres_host": "127.0.0.1",
    "postgres_port": "5432",
    "portcullis_url": "http://127.0.0.1:1",
    "private_index_name": "scratch",
    "private_index_url": "http://127.0.0.1:1/+simple/",
    "registry_host": "registry.invalid",
    "registry_credential_file": "/dev/null",
}


def _git(cwd: Path, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "user.email=a@b", "-c", "user.name=t", *args], cwd=cwd, check=True, capture_output=True
    )


def _copier(cwd: Path, *args: str) -> None:
    data = [f"--data={k}={v}" for k, v in ANSWERS.items()]
    subprocess.run(
        ["uvx", "copier", *args, "--defaults", "--trust", *data],
        cwd=cwd,
        check=True,
        capture_output=True,
    )


def test_update_across_the_dropped_script_repoints_lint_colour(tmp_path: Path) -> None:
    tags = subprocess.run(["git", "tag", "-l", BEFORE], cwd=ROOT, capture_output=True, text=True).stdout
    if BEFORE not in tags:
        pytest.skip(f"{BEFORE} is not fetched")
    app = tmp_path / "app"
    _copier(tmp_path, "copy", f"--vcs-ref={BEFORE}", str(ROOT), str(app))
    scripts = json.loads((app / "frontend/package.json").read_text())["scripts"]
    assert scripts["lint:colour"] == "node scripts/check-colour-surface.mjs"
    _git(app, "init", "-q")
    _git(app, "add", ".")
    _git(app, "commit", "-qm", "chore: stamp")
    _copier(app, "update", "--vcs-ref=HEAD")
    scripts = json.loads((app / "frontend/package.json").read_text())["scripts"]
    assert scripts["lint:colour"] == "ds-check-colour-surface"
    assert not re.search(r"check-colour-surface\.mjs", (app / "frontend/package.json").read_text())
    assert not (app / "frontend/scripts/check-colour-surface.mjs").exists()

"""An app updated across the release that dropped `check-colour-surface.mjs` ends with a `lint:colour` that resolves."""

import json
import os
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


def _copier(cwd: Path, *args: str, env: dict[str, str] | None = None) -> None:
    # copier's commits in its throwaway repos start git's detached `maintenance run --auto`, which packs objects while
    # copier deletes the repo (`Directory not empty: .git/objects/pack`).
    env = {
        **(env or os.environ),
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": "maintenance.auto",
        "GIT_CONFIG_VALUE_0": "false",
    }
    data = [f"--data={k}={v}" for k, v in ANSWERS.items()]
    done = subprocess.run(
        ["uvx", "copier", *args, "--defaults", "--trust", *data],
        cwd=cwd,
        capture_output=True,
        text=True,
        env=env,
    )
    assert done.returncode == 0, done.stderr[-2000:]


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
    # The update's floor task re-locks with uv and pnpm, which need the private index; the lock is not under test.
    # BEFORE's own tasks also call the retired parity command (no later release does) and read the manifest it writes;
    # that manifest is not under test either.
    shims = tmp_path / "shims"
    shims.mkdir()
    bodies = {
        "uv": "#!/bin/sh\nexit 0\n",
        "pnpm": "#!/bin/sh\nexit 0\n",
        "household-precommit-template-parity": "#!/bin/sh\necho '{\"deps\": {}}' > .template-parity.json\n",
    }
    for tool, body in bodies.items():
        (shims / tool).write_text(body)
        (shims / tool).chmod(0o755)
    env = {**os.environ, "PATH": f"{shims}:{os.environ['PATH']}"}
    _copier(app, "update", "--vcs-ref=HEAD", env=env)
    scripts = json.loads((app / "frontend/package.json").read_text())["scripts"]
    assert scripts["lint:colour"] == "ds-check-colour-surface"
    assert not re.search(r"check-colour-surface\.mjs", (app / "frontend/package.json").read_text())
    assert not (app / "frontend/scripts/check-colour-surface.mjs").exists()

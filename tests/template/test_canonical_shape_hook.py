"""The canonical-shape hook refuses a household commit that fails the check, except a repo's first."""

import os
import re
import shlex
import subprocess
from pathlib import Path

import pytest

CONFIG = Path(__file__).parents[2] / "template" / ".pre-commit-config.yaml.jinja"
MARKER = "/etc/household/dev-homes.json"
NOTICE = "this machine is not a household host, so this gate did not run"


@pytest.mark.parametrize(
    ("household", "committed", "status", "passes"),
    [
        (False, True, 1, True),
        (True, False, 1, True),
        (True, True, 1, False),
        (True, True, 0, True),
    ],
    ids=["off-household", "first-commit", "later-commit", "passing"],
)
def test_canonical_shape_hook(tmp_path: Path, household: bool, committed: bool, status: int, passes: bool) -> None:
    entry = re.search(r"- id: canonical-shape\n.*?entry: \|-\n\s+(.+?)\n", CONFIG.read_text(), re.S)[1]
    assert MARKER in entry
    # A test cannot write under /etc, so the marker is a path of its own.
    marker = tmp_path / "dev-homes.json"
    if household:
        marker.touch()

    calls = tmp_path / "calls"
    stub = tmp_path / "household-precommit-canonical-shape"
    stub.write_text(f'#!/bin/sh\necho "$@" >>{shlex.quote(str(calls))}\nexit "$STATUS"\n')
    stub.chmod(0o755)

    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env |= {
        "PATH": f"{tmp_path}{os.pathsep}{env['PATH']}",
        "STATUS": str(status),
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
    }
    app = tmp_path / "app"
    subprocess.run(["git", "init", "-q", app], env=env, check=True)
    if committed:
        identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]
        subprocess.run(["git", *identity, "commit", "-qm", "base", "--allow-empty"], cwd=app, env=env, check=True)

    done = subprocess.run(
        shlex.split(entry.replace(MARKER, str(marker))), cwd=app, env=env, capture_output=True, text=True
    )

    assert (done.returncode == 0) == passes, done.stdout + done.stderr
    assert (NOTICE in done.stdout) != household
    assert (calls.read_text() if calls.exists() else "") == (".\n" if household else "")

"""The container's entrypoint: which folder each step runs from (app-factory#311)."""

import os
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).parents[2] / "template" / "backend" / "entrypoint.sh.jinja"


def _steps(tmp_path: Path, *args: str) -> list[str]:
    """Run the script over a throwaway `/app`, and say what ran where."""
    app, bin_dir, log = tmp_path / "app", tmp_path / "bin", tmp_path / "log"
    (app / "backend").mkdir(parents=True)
    bin_dir.mkdir()
    for name in ("alembic", "python", "gunicorn"):
        stub = bin_dir / name
        stub.write_text(f'#!/bin/sh\necho "{name} ${{PWD#{tmp_path}}}" >> "{log}"\n')
        stub.chmod(0o755)
    script = SCRIPT.read_text().replace("{{ package_name }}", "example").replace("cd /app", f"cd {app}")
    subprocess.run(
        ["sh", "-c", script, "entrypoint.sh", *args],
        check=True,
        capture_output=True,
        env={**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"},
    )
    return log.read_text().splitlines()


def test_only_the_migration_runs_from_the_backend_folder(tmp_path):
    """The stamp imports `app_hooks`, which may read the app's `config/`: found from /app alone."""
    assert _steps(tmp_path) == ["alembic /app/backend", "python /app", "gunicorn /app"]


def test_migrate_stops_after_the_stamp(tmp_path):
    assert _steps(tmp_path, "migrate") == ["alembic /app/backend", "python /app"]

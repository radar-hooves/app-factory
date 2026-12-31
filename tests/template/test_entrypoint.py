"""The container's entrypoint: which folder each step runs from (app-factory#311)."""

import os
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).parents[2] / "template" / "backend" / "entrypoint.sh.jinja"


def _run(tmp_path: Path, *args: str, migration: str = "", check: str = "") -> tuple[int, list[str]]:
    """Run the script over a throwaway `/app`: its exit, and what ran where.

    `migration` and `check` are what the `alembic` and `python -m app_slices.rollback` stubs do.
    """
    app, bin_dir, log = tmp_path / "app", tmp_path / "bin", tmp_path / "log"
    (app / "backend").mkdir(parents=True)
    bin_dir.mkdir()
    for name, then in (("alembic", migration), ("python", ""), ("gunicorn", "")):
        stub = bin_dir / name
        stub.write_text(
            f'#!/bin/sh\necho "{name} ${{PWD#{tmp_path}}}" >> "{log}"\n'
            + (f'case "$2" in app_slices.rollback) echo "check $*" >> "{log}"; {check} ;; esac\n' if check else "")
            + f"{then}\n"
        )
        stub.chmod(0o755)
    script = SCRIPT.read_text().replace("{{ package_name }}", "example").replace("cd /app", f"cd {app}")
    done = subprocess.run(
        ["sh", "-c", script, "entrypoint.sh", *args],
        capture_output=True,
        env={**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"},
    )
    return done.returncode, log.read_text().splitlines()


def _steps(tmp_path: Path, *args: str) -> list[str]:
    code, steps = _run(tmp_path, *args)
    assert code == 0
    return steps


def test_only_the_migration_runs_from_the_backend_folder(tmp_path):
    """The stamp imports `app_hooks`, which may read the app's `config/`: found from /app alone."""
    assert _steps(tmp_path) == ["alembic /app/backend", "python /app", "gunicorn /app"]


def test_migrate_stops_after_the_stamp(tmp_path):
    assert _steps(tmp_path, "migrate") == ["alembic /app/backend", "python /app"]


UNKNOWN_REVISION = "echo \"Can't locate revision identified by 'abc'\"; exit 1"
CHECK = "check -m app_slices.rollback example.db.registry:Base example.db.session:get_engine"


def test_a_rollback_is_checked_from_the_app_folder_and_starts(tmp_path):
    code, steps = _run(tmp_path, migration=UNKNOWN_REVISION, check="exit 0")
    assert code == 0
    assert steps == ["alembic /app/backend", "python /app", CHECK, "python /app", "gunicorn /app"]


def test_a_rollback_the_check_refuses_does_not_start(tmp_path):
    code, steps = _run(tmp_path, migration=UNKNOWN_REVISION, check="exit 1")
    assert code == 1
    assert steps == ["alembic /app/backend", "python /app", CHECK]


def test_any_other_failed_migration_stops_the_start(tmp_path):
    code, steps = _run(tmp_path, migration="echo 'relation already exists'; exit 1")
    assert (code, steps) == (1, ["alembic /app/backend"])

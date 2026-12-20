"""The app's own parity check refuses an edit to a factory file; the manifest is written by the factory's tool; the floors task raises short floors."""

import datetime as dt
import hashlib
import json
import os
import stat
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
CONFIG = yaml.safe_load((ROOT / "copier.yaml").read_text())
CHECK = ROOT / "template/.github/template-parity.py"
MANIFEST_TOOL = ROOT / "tools/template-parity-manifest.py"


def sha(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def run(script: str, cwd: Path, bin_dir: Path) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"}
    return subprocess.run([sys.executable, "-c", script], cwd=cwd, env=env, capture_output=True, text=True)


def stamped_app(tmp_path: Path, **manifest: object) -> Path:
    app = tmp_path / "app"
    (app / "backend").mkdir(parents=True)
    (app / "Dockerfile").write_text("FROM python\n")
    (app / "backend/gunicorn.conf.py").write_text("workers = 4\n")
    (app / ".copier-answers.yml").write_text("project_name: demo\n")
    stamp = {
        "files": {"Dockerfile": sha("FROM python\n"), "backend/gunicorn.conf.py": sha("workers = 4\n")},
        "deps": {},
        "app_owned": [],
        **manifest,
    }
    (app / ".template-parity.json").write_text(json.dumps(stamp))
    return app


def check(app: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, str(CHECK), str(app)], capture_output=True, text=True)


def line(key: str, days_from: int, days: int = 10) -> str:
    today = dt.date.today() + dt.timedelta(days=days_from)
    return f"{key}  {today}  until:{today + dt.timedelta(days=days)}  x/y#1  # why\n"


def test_the_check_passes_an_app_that_matches_its_stamp(tmp_path: Path) -> None:
    assert check(stamped_app(tmp_path)).returncode == 0


def test_an_edit_to_a_factory_file_is_refused_and_named(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    (app / "Dockerfile").write_text("FROM python\nRUN edited\n")
    result = check(app)
    assert result.returncode == 1 and "  Dockerfile\n" in result.stdout


def test_a_base64url_manifest_passes_and_a_wrong_digest_does_not(tmp_path: Path) -> None:
    import base64

    def b64(text: str) -> str:
        return base64.urlsafe_b64encode(bytes.fromhex(sha(text))).rstrip(b"=").decode()

    app = stamped_app(
        tmp_path, files={"Dockerfile": b64("FROM python\n"), "backend/gunicorn.conf.py": sha("workers = 4\n")}
    )
    assert check(app).returncode == 0
    (app / "Dockerfile").write_text("edited\n")
    assert check(app).returncode == 1


def test_a_deleted_factory_file_is_refused(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    (app / "Dockerfile").unlink()
    assert check(app).returncode == 1


def test_an_app_owned_file_and_a_ratified_variant_may_differ(tmp_path: Path) -> None:
    app = stamped_app(tmp_path, app_owned=["Dockerfile"], variants={"backend/gunicorn.conf.py": "why"})
    (app / "Dockerfile").write_text("mine\n")
    (app / "backend/gunicorn.conf.py").write_text("mine\n")
    assert check(app).returncode == 0


def test_the_app_tail_below_the_marker_is_not_compared(tmp_path: Path) -> None:
    marker = "# App-owned below this line; the factory owns everything above it."
    app = stamped_app(tmp_path)
    stamp = json.loads((app / ".template-parity.json").read_text())
    stamp["files"]["Dockerfile"] = sha("FROM python\n" + marker)
    (app / ".template-parity.json").write_text(json.dumps(stamp))
    (app / "Dockerfile").write_text("FROM python\n" + marker + "\nRUN mine\n")
    assert check(app).returncode == 0
    (app / "Dockerfile").write_text("FROM python\nRUN mine\n")
    assert check(app).returncode == 1


def test_a_live_exception_covers_an_edit_and_an_expired_one_does_not(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    (app / "Dockerfile").write_text("edited\n")
    (app / ".canonical-exceptions").write_text(line("parity:Dockerfile", 0))
    assert check(app).returncode == 0
    (app / ".canonical-exceptions").write_text(line("parity:Dockerfile", -40))
    result = check(app)
    assert result.returncode == 1 and "expired" in result.stdout


def test_a_malformed_exception_line_fails(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    (app / ".canonical-exceptions").write_text("not an exception\n")
    assert check(app).returncode == 1


def test_the_check_retires_only_the_lines_whose_file_matches_its_stamp_again(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    (app / "backend/gunicorn.conf.py").write_text("edited\n")
    kept = line("parity:backend/gunicorn.conf.py", 0)
    (app / ".canonical-exceptions").write_text("# header\n" + kept + line("parity:Dockerfile", 0))
    assert check(app).returncode == 0
    assert (app / ".canonical-exceptions").read_text() == "# header\n" + kept


def test_a_dependency_floor_below_the_stamp_fails_and_one_above_passes(tmp_path: Path) -> None:
    app = stamped_app(tmp_path, deps={"left-pad": "^2.1"})
    (app / "frontend").mkdir()
    package = app / "frontend/package.json"
    package.write_text('{"dependencies": {"left-pad": "^1.0"}}')
    assert check(app).returncode == 1
    package.write_text('{"dependencies": {"left-pad": "^2.3"}}')
    assert check(app).returncode == 0


def test_the_manifest_tool_stands_down_outside_an_apps_own_repo_root(tmp_path: Path) -> None:
    app = stamped_app(tmp_path)
    before = (app / ".template-parity.json").read_text()
    subprocess.run([sys.executable, str(MANIFEST_TOOL), "HEAD"], cwd=app, check=True)
    assert (app / ".template-parity.json").read_text() == before


def test_the_update_task_runs_the_factorys_tool_from_the_clone_copier_made() -> None:
    command = CONFIG["_tasks"][0]["command"]
    assert command[1].endswith("/tools/template-parity-manifest.py") and "_copier_conf.src_path" in command[1]
    assert "household-precommit" not in (ROOT / "copier.yaml").read_text()


FLOORS = CONFIG["_tasks"][1]["command"][2]
PYPROJECT = 'dependencies = [\n    "api-common[telemetry]>=2026.9.4",\n    "fastapi>=0.140",\n    "mine>=1",\n    "held>=1",\n]\n'
PACKAGE = '{\n\t"dependencies": {\n\t\t"@poodle64/ui": "^2026.11.5",\n\t\t"impeccable": "3.6.0",\n\t\t"bits-ui": "^2.19",\n\t\t"mine": "^1"\n\t}\n}\n'
WANT = '{"deps": {"api-common": ">=2026.9.5", "fastapi": ">=0.139", "held": ">=2", "@poodle64/ui": "^2026.11.11", "impeccable": "3.6.1", "bits-ui": "^2.19"}}'


def floors_app(tmp_path: Path) -> tuple[Path, Path]:
    app, bin_dir = tmp_path / "app", tmp_path / "bin"
    (app / "backend").mkdir(parents=True)
    (app / "frontend").mkdir()
    bin_dir.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=app, check=True)
    (app / "backend/pyproject.toml").write_text(PYPROJECT)
    (app / "frontend/package.json").write_text(PACKAGE)
    (app / ".template-parity.json").write_text(WANT)
    (app / ".canonical-exceptions").write_text("deps:held  2026-11-13  until:2026-12-13  x#1  # why\n")
    for tool in ("uv", "pnpm"):
        fake = bin_dir / tool
        fake.write_text(f'#!/bin/sh\necho "{tool} $@ $(basename $PWD)" >> {bin_dir}/calls\n')
        fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    return app, bin_dir


def test_floors_are_raised_where_short_and_the_changed_locks_resolved(tmp_path: Path) -> None:
    app, bin_dir = floors_app(tmp_path)
    assert run(FLOORS, app, bin_dir).returncode == 0
    py = (app / "backend/pyproject.toml").read_text()
    assert '"api-common[telemetry]>=2026.9.5"' in py  # raised, extras kept
    assert '"fastapi>=0.140"' in py  # above the floor: untouched
    assert '"held>=1"' in py and '"mine>=1"' in py  # excepted, app-only
    pkg = (app / "frontend/package.json").read_text()
    assert '"@poodle64/ui": "^2026.11.11"' in pkg and '"impeccable": "3.6.1"' in pkg
    assert '"mine": "^1"' in pkg
    assert (bin_dir / "calls").read_text().splitlines() == ["uv lock backend", "pnpm install --lockfile-only frontend"]


def test_nothing_short_means_no_edit_and_no_relock(tmp_path: Path) -> None:
    app, bin_dir = floors_app(tmp_path)
    (app / "backend/pyproject.toml").write_text(PYPROJECT.replace("2026.9.4", "2026.9.9"))
    (app / "frontend/package.json").write_text(PACKAGE.replace("2026.11.5", "2026.12.1").replace("3.6.0", "3.7.0"))
    assert run(FLOORS, app, bin_dir).returncode == 0
    assert not (bin_dir / "calls").exists()


def test_floors_task_is_inert_inside_the_gates_own_render(tmp_path: Path) -> None:
    app, bin_dir = floors_app(tmp_path)
    subprocess.run(["rm", "-rf", str(app / ".git")], check=True)
    assert run(FLOORS, app, bin_dir).returncode == 0
    assert (app / "frontend/package.json").read_text() == PACKAGE


PIN_A = "@sha256:" + "a" * 64
PIN_B = "@sha256:" + "b" * 64


def test_a_renovate_digest_bump_is_parity_neutral_and_an_old_manifest_still_passes(tmp_path: Path) -> None:
    pinned = f"FROM python:3.13{PIN_A}\n"
    app = stamped_app(tmp_path, files={"Dockerfile": sha(f"FROM python:3.13{'@sha256:'}\n")})
    (app / "Dockerfile").write_text(pinned)
    assert check(app).returncode == 0
    (app / "Dockerfile").write_text(pinned.replace(PIN_A, PIN_B))
    assert check(app).returncode == 0
    (app / "Dockerfile").write_text(f"FROM python:3.14{PIN_B}\n")
    assert check(app).returncode == 1

    old = stamped_app(tmp_path / "old", files={"Dockerfile": sha(pinned)})
    (old / "Dockerfile").write_text(pinned)
    assert check(old).returncode == 0

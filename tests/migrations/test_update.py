"""An app stamped from the latest release updates to HEAD cleanly, and ends as a fresh stamp of HEAD would."""

import os
import re
import subprocess
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "template"))
from render import ROOT, copier, copy, render

CONFIG = yaml.safe_load((ROOT / "copier.yaml").read_text())


def _git(cwd: Path, *args: str) -> str:
    command = ["git", "-c", "user.email=a@b", "-c", "user.name=t", *args]
    return subprocess.run(command, cwd=cwd, check=True, capture_output=True, text=True).stdout


def _theirs() -> re.Pattern[str]:
    """What an update leaves alone: copier's record, the manifest, the app's own files and the first-stamp seeds."""
    seeds = [
        m[1]
        for e in CONFIG["_exclude"]
        if (m := re.fullmatch(r"\{% if _copier_operation != 'copy' %\}(.+)\{% endif %\}", e))
    ]
    names = [".copier-answers.yml", ".template-parity.json", *CONFIG["_skip_if_exists"], *seeds]
    paths = [re.sub(r"\{\{\s*package_name\s*\}\}", "factory_selftest", n).rstrip("/") for n in names]
    return re.compile(rf"({'|'.join(map(re.escape, paths))})(/|$)")


def _tree(app: Path) -> dict[str, bytes]:
    theirs = _theirs()
    files = {p.relative_to(app).as_posix(): p for p in app.rglob("*") if p.is_file()}
    return {
        name: p.read_bytes() for name, p in files.items() if not name.startswith(".git/") and not theirs.match(name)
    }


def test_an_app_on_the_latest_release_updates_to_head(tmp_path: Path) -> None:
    latest = _git(ROOT, "tag", "--list", "v*", "--sort=-v:refname").split()[0]
    # A release up to v2026.12.45 requires this answer; the update drops it.
    app = copy(tmp_path / "app", ref=latest, frontend_e2e_port="5228")
    # Files the app wrote itself, which only a migration can delete.
    for name in ("record", "rulings"):
        (app / f"frontend/.layout-gate-{name}.json").write_text("{}\n")
    _git(app, "init", "-q")
    _git(app, "add", ".")
    _git(app, "commit", "-qm", "chore: stamp")
    # The update's floor task re-locks with uv and pnpm, which need the index; the lock is not under test.
    shims = tmp_path / "shims"
    shims.mkdir()
    for tool in ("uv", "pnpm"):
        (shims / tool).write_text("#!/bin/sh\nexit 0\n")
        (shims / tool).chmod(0o755)
    env = {
        **os.environ,
        "PATH": f"{shims}:{os.environ['PATH']}",
        # copier's commits in its throwaway repos start git's detached `maintenance run --auto`, which packs objects
        # while copier deletes the repo (`Directory not empty: .git/objects/pack`).
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": "maintenance.auto",
        "GIT_CONFIG_VALUE_0": "false",
    }
    copier(app, "update", "--vcs-ref=HEAD", env=env)

    updated, fresh = _tree(app), _tree(render())
    # A factory-only test HEAD drops stays in this scratch app, never in a real one: copier's old render has no
    # `factory_selftest`, so it never held the file to delete.
    released = yaml.safe_load(_git(ROOT, "show", f"{latest}:copier.yaml"))["_exclude"]
    only = r"\{% if not factory_selftest %\}(.+)\{% endif %\}"
    selftest = [m[1] for e in released if (m := re.fullmatch(only, e))]
    updated = {
        name: body
        for name, body in updated.items()
        if name in fresh or not any(name == path or name.startswith(f"{path}/") for path in selftest)
    }
    assert [n for n, body in updated.items() if re.search(rb"^<<<<<<< ", body, re.M)] == []
    assert sorted(updated.keys() ^ fresh.keys()) == []
    assert [n for n in fresh if updated[n] != fresh[n]] == []

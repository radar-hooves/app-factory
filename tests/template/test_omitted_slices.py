"""`omitted_slices` is the app's recorded list of factory slices it does not take, and what leaves its render."""

import fnmatch
import re
import shutil
import subprocess
import sys

import pytest
import yaml
from render import ROOT, render

TEMPLATE = ROOT / "template"


def _question() -> dict:
    return yaml.safe_load((ROOT / "copier.yaml").read_text())["omitted_slices"]


def _slices() -> dict[str, list[str]]:
    return yaml.safe_load((ROOT / "slices.yaml").read_text())


def _template_paths() -> list[str]:
    return [
        re.sub(r"\.jinja$", "", p.relative_to(TEMPLATE).as_posix()).replace("{{package_name}}", "{package}")
        for p in TEMPLATE.rglob("*")
        if p.is_file()
    ]


def test_defaults_to_none() -> None:
    assert _question()["default"] == []


def test_is_a_web_multiselect() -> None:
    q = _question()
    assert q["multiselect"] is True
    assert "skeleton == 'web'" in q["when"]


def test_choices_are_exactly_the_slices_slices_yaml_maps() -> None:
    assert sorted(_question()["choices"]) == sorted(_slices())


RENDERED_OUT = {"agent", "feedback", "alerts", "chores", "files"}


def _excluded() -> dict[str, list[str]]:
    """Each slice's `_exclude` entries, as slices.yaml spells a path."""
    out: dict[str, list[str]] = {}
    for entry in yaml.safe_load((ROOT / "copier.yaml").read_text())["_exclude"]:
        if match := re.fullmatch(r"\{% if '(\w+)' in omitted_slices %\}(.+)\{% endif %\}", entry):
            out.setdefault(match[1], []).append(match[2].replace("{{ package_name }}", "{package}"))
    return out


def test_the_slices_nothing_composes_on_are_the_ones_the_render_drops() -> None:
    assert set(_excluded()) == RENDERED_OUT


def test_what_the_render_drops_for_a_slice_is_what_slices_yaml_maps_to_it() -> None:
    slices = _slices()
    stray = [
        (name, path)
        for name, paths in _excluded().items()
        for path in paths
        if not any(fnmatch.fnmatchcase(path, pat) or fnmatch.fnmatchcase(path + "/x", pat) for pat in slices[name])
    ]
    assert stray == []


def test_every_pattern_matches_a_template_file() -> None:
    paths = _template_paths()
    dead = [
        (s, pat)
        for s, pats in _slices().items()
        for pat in pats
        if not pat.startswith("deps:") and not any(fnmatch.fnmatchcase(p, pat) for p in paths)
    ]
    assert dead == []


def test_the_dashboards_files_that_import_the_users_slice_leave_with_it() -> None:
    owned = _slices()["users"]
    for path in (
        "backend/src/{package}/mcp/dispatchers/dashboards.py",
        "backend/tests/test_dashboard_components.py",
        "backend/tests/test_dashboards_api.py",
    ):
        assert path in owned


def test_the_chores_surface_leaves_with_its_slices_and_the_runner_stays() -> None:
    """An app with no users slice (no entitlements to gate chores on) and a full MCP tool budget omits it."""
    app = render(omitted_slices="[users, chores]")
    src = app / "backend/src/factory_selftest"
    assert not (src / "api/chores/router.py").exists()
    assert not (src / "mcp/dispatchers/chores.py").exists()
    assert (src / "api/chores/runner.py").exists()
    assert not (app / "frontend/src/routes/(protected)/settings/chores").exists()

    def naming(pattern: bytes, *trees: str) -> list[str]:
        files = (p for tree in trees for p in (app / tree).rglob("*") if p.is_file())
        return [str(p.relative_to(app)) for p in files if re.search(pattern, p.read_bytes())]

    assert naming(rb"settings/chores", "frontend/src", "frontend/tests") == []
    assert naming(rb"chores\.router|dispatchers\.chores", "backend/src") == []
    assert sys.version_info >= (3, 15), "the stamp's Python"
    for path in (p for tree in ("src", "tests") for p in (app / "backend" / tree).rglob("*.py")):
        compile(path.read_bytes(), str(path), "exec")


def test_a_lean_render_carries_no_agent() -> None:
    app = render(omitted_slices="[agent, alerts, feedback, files]")
    assert not (app / "backend/src/factory_selftest/api/agent").exists()
    assert "claude" not in (app / "Dockerfile").read_text(), "Claude Code installed without the agent slice"


@pytest.mark.parametrize("omitted", ["[]", "[agent, alerts, feedback, files, users, chores]"])
@pytest.mark.parametrize("name", ["ab", "abcdefghijklmnopqrst"])
def test_every_shape_is_ruff_clean_at_project_name_extremes(name: str, omitted: str) -> None:
    """The app's formatter wraps by line length, so a shorter or longer name can fail a file another never saw.
    The ruff is the one the rendered pre-commit config pins: the one an app's commit hook runs."""
    app = render(project_name=name, omitted_slices=omitted)
    pin = re.search(r"ruff-pre-commit\s+rev: v([\d.]+)", (app / ".pre-commit-config.yaml").read_text())
    uvx = shutil.which("uvx")
    assert pin and uvx
    for command in (["format", "--check"], ["check"]):
        done = subprocess.run(
            [uvx, f"ruff@{pin[1]}", *command, "--no-cache", "."], cwd=app / "backend", capture_output=True, text=True
        )
        assert done.returncode == 0, done.stdout + done.stderr

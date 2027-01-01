"""The change action's cases on throwaway git repos. Needs git, uv and jq on PATH."""

from __future__ import annotations

import fcntl
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import pytest

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import plan as planner  # noqa: E402

# A runner's own GITHUB_*/RUNNER_* (its PR event, its work paths) never reach a case.
ENV = {
    **{k: v for k, v in os.environ.items() if not k.startswith(("GITHUB_", "RUNNER_"))},
    "UV_OFFLINE": "1",
    # The fixtures pin .python-version 3.12 only to be a pin; offline, uv needs an interpreter it has.
    "UV_PYTHON": sys.executable,
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@t",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@t",
}


def run(cwd: Path, *args: str) -> str:
    r = subprocess.run(args, cwd=cwd, env=ENV, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f"{args} exit {r.returncode}: {r.stderr}")
    return r.stdout.strip()


def write(root: Path, files: dict[str, str]) -> None:
    for path, text in files.items():
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text(text)


def commit(repo: Path, msg: str = "c") -> str:
    run(repo, "git", "add", "-A")
    run(repo, "git", "commit", "-q", "--allow-empty", "-m", msg)
    return run(repo, "git", "rev-parse", "HEAD")


def init(repo: Path, files: dict[str, str]) -> None:
    repo.mkdir()
    run(repo, "git", "init", "-q", "-b", "main")
    write(repo, files)


def wheel(dist: Path, version: str, name: str = "dep", requires: str = "") -> None:
    dist.mkdir(exist_ok=True)
    info = f"{name}-{version}.dist-info"
    with zipfile.ZipFile(dist / f"{name}-{version}-py3-none-any.whl", "w") as z:
        z.writestr(
            f"{info}/METADATA",
            f"Metadata-Version: 2.1\nName: {name}\nVersion: {version}\n{requires}",
        )
        z.writestr(
            f"{info}/WHEEL",
            "Wheel-Version: 1.0\nGenerator: t\nRoot-Is-Purelib: true\nTag: py3-none-any\n",
        )
        z.writestr(f"{info}/RECORD", "")


def lock(repo: Path, dist: Path, *extra: str) -> None:
    run(repo, "uv", "lock", "--no-index", "--find-links", str(dist), *extra)


def bump(repo: Path, dist: Path, name: str) -> str:
    wheel(dist, "2.0", name)
    lock(repo, dist, "--upgrade-package", name)
    return commit(repo)


def project(name: str, *deps: str, extra: str = "") -> str:
    return f'[project]\nname = "{name}"\nversion = "0.1.0"\nrequires-python = ">=3.12"\ndependencies = {list(deps)!r}\n{extra}'


ROOT = """[tool.uv.workspace]
members = ["packages/*"]
exclude = ["packages/emb"]
[tool.uv]
default-groups = ["dev", "clients"]
[tool.uv.sources]
lib = { workspace = true }
ext = { path = "ext", editable = true }
[dependency-groups]
dev = ["tool"]
clients = [CLIENTS]
embedded = ["edep"]
"""
B_EXTRA = (
    '[project.optional-dependencies]\nstealth = ["xdep"]\n[tool.change]\nreads = "packages/*/server_config.json"\n'
)


@pytest.fixture(autouse=True)
def no_github_repository(monkeypatch):
    monkeypatch.delenv("GITHUB_REPOSITORY", raising=False)


@pytest.fixture
def mono(tmp_path: Path) -> tuple[Path, str]:
    """A uv workspace shaped like mcp-servers: a library, two MCP servers, one embedded image."""
    repo, dist = tmp_path / "mono", tmp_path / "dist"
    for name in ("dep", "tool", "edep", "xdep"):
        wheel(dist, "1.0", name)
    init(
        repo,
        {
            "pyproject.toml": ROOT.replace("CLIENTS", ""),
            "ext/pyproject.toml": project("ext"),
            ".python-version": "3.12\n",
            "packages/lib/pyproject.toml": project("lib"),
            "packages/lib/lib.py": "x = 1\n",
            "packages/a/pyproject.toml": project("a", "lib", "dep"),
            "packages/a/server_config.json": "{}\n",
            "packages/a/a.py": "x = 1\n",
            "packages/a/prompt.md": "p\n",
            "packages/a/tests/test_a.py": "x = 1\n",
            "packages/b/pyproject.toml": project("b", "lib", extra=B_EXTRA),
            "packages/b/server_config.json": "{}\n",
            "packages/b/b.py": "x = 1\n",
            "packages/emb/pyproject.toml": project("emb", extra='[tool.change]\ngroup = "embedded"\n'),
            "packages/emb/Dockerfile": "FROM scratch\n",
            "tools/x.py": "x = 1\n",
            "README.md": "r\n",
        },
    )
    lock(repo, dist)
    return repo, commit(repo)


@pytest.fixture
def app(tmp_path: Path) -> tuple[Path, str]:
    """A stamped app: backend/ (uv, own lock), frontend/ (pnpm), one root image."""
    repo, dist = tmp_path / "sample-app", tmp_path / "dist"
    wheel(dist, "1.0")
    wheel(dist, "1.0", "tool")
    init(
        repo,
        {
            "Dockerfile": 'FROM scratch AS f\nCOPY frontend/src \\\n  /f\nFROM scratch\nCOPY --chown=1:1 ["backend/", "/b"]\nCOPY --from=f /f /f\n',
            "cli/go.mod": "module github.com/x/sample-app/cli/v2\n\ngo 1.25.0\n",
            "cli/main.go": "package main\n",
            ".github/image-smoke.sh": "true\n",
            "backend/pyproject.toml": project("sample-app", "dep", extra='[dependency-groups]\ndev = ["tool"]\n'),
            "backend/app.py": "x = 1\n",
            "frontend/package.json": '{"name": "frontend", "packageManager": "pnpm@10.0.0"}\n',
            "frontend/pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
            "frontend/src/x.ts": "1\n",
            "config/x.yaml": "a: 1\n",
        },
    )
    lock(repo / "backend", dist)
    return repo, commit(repo)


def change(repo: Path, files: dict[str, str] | None = None, delete: tuple[str, ...] = ()) -> str:
    write(repo, files or {})
    for path in delete:
        run(repo, "git", "rm", "-q", path)
    return commit(repo)


def plan(
    repo: Path,
    head: str,
    *bases: str,
    roll: str = "",
    source: tuple[str, ...] = (),
    fast: bool = False,
    whole: tuple[str, ...] = (),
) -> dict:
    return planner.plan(str(repo), head, list(bases), roll, source, fast, whole)


def member(p: dict, name: str) -> dict:
    return next(m for m in p["members"] if m["name"] == name)


def shipped(p: dict) -> list[str]:
    return [m["name"] for m in p["members"] if m["deploy_now"]]


def test_discovery(mono, app):
    p = plan(mono[0], mono[1], mono[1])
    assert {m["name"]: (m["path"], m["deploy"], m["library"]) for m in p["members"]} == {
        "lib": ("packages/lib", "none", True),
        "a": ("packages/a", "mcp", False),
        "b": ("packages/b", "mcp", False),
        "emb": ("packages/emb", "image", False),
    }
    p = plan(app[0], app[1], app[1])
    assert [(m["name"], m["toolchain"]) for m in p["members"]] == [
        ("sample-app", "uv"),
        ("cli", "go"),
        ("frontend", "pnpm"),
    ]
    assert p["artefacts"] == [
        {
            "image": "sample-app",
            "members": ["sample-app", "frontend"],
            "build": False,
            "source": False,
            "build_on": ["self-hosted", "household", "light", "release"],
            "deploy_on": ["self-hosted", "household", "light", "release"],
        }
    ]


def test_image_name_from_github_repository(app, monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY", "radar-hooves/sample-app-app")
    assert plan(app[0], app[1], app[1])["artefacts"][0]["image"] == "sample-app-app"


def test_image_name_is_lowercase(app, monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY", "Example-Owner/Sample-App")
    assert plan(app[0], app[1], app[1])["artefacts"][0]["image"] == "sample-app"


def test_root_image_declares_its_name_and_runners(app):
    repo, head = app
    head = change(
        repo,
        {"pyproject.toml": '[tool.change]\nimage = "Sample-app-Backend"\nbuild_on = ["self-hosted", "builder"]\n'},
    )
    art = plan(repo, head, head)["artefacts"][0]
    assert art["image"] == "sample-app-backend"
    assert art["build_on"] == ["self-hosted", "builder"]
    assert art["deploy_on"] == ["self-hosted", "household", "light", "release"]


def test_runner_labels_must_be_a_list(app):
    repo, _ = app
    head = change(repo, {"pyproject.toml": '[tool.change]\ndeploy_on = "sample-host"\n'})
    with pytest.raises(SystemExit, match="deploy_on must be a list"):
        plan(repo, head, head)


def _workers(app, table: str):
    repo, _ = app
    head = change(
        repo,
        {"backend/pyproject.toml": project("sample-app", "dep", extra=table)},
    )
    return head


def test_skip_drops_members_and_their_files_from_the_plan(mono):
    repo, head = mono
    root = (repo / "pyproject.toml").read_text()
    head = change(repo, {"pyproject.toml": root + '\n[tool.change]\nskip = ["packages/**"]\n'})
    base = head
    head = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    p = plan(repo, head, base)
    assert p["members"] == []
    assert not p["repo_suites"]


def test_a_member_runs_two_test_workers_unless_it_declares_more(app):
    repo, head = app
    assert member(plan(repo, head, head), "sample-app")["workers"] == 2
    head = _workers(app, "[tool.change]\nworkers = 4\n")
    assert member(plan(repo, head, head), "sample-app")["workers"] == 4


@pytest.mark.parametrize("bad", ["0", "9", '"4"', "true", "2.5"])
def test_worker_count_must_be_a_small_integer(app, bad):
    head = _workers(app, f"[tool.change]\nworkers = {bad}\n")
    with pytest.raises(SystemExit, match="workers must be an integer"):
        plan(app[0], head, head)


def test_pnpm_workspace_without_packages_keeps_the_root(tmp_path):
    repo = tmp_path / "web"
    settings = "onlyBuiltDependencies:\n  - esbuild\n"
    init(
        repo,
        {
            "package.json": '{"name": "web"}',
            "pnpm-lock.yaml": "",
            "pnpm-workspace.yaml": settings,
        },
    )
    head = commit(repo)
    assert [m["name"] for m in plan(repo, head, head)["members"]] == ["web"]
    flow = "packages: ['apps/*', \"!apps/skip\"]\n"
    write(repo, {"pnpm-workspace.yaml": flow, "apps/one/package.json": '{"name": "one"}'})
    write(repo, {"apps/skip/package.json": '{"name": "skip"}'})
    head = commit(repo)
    assert [m["name"] for m in plan(repo, head, head)["members"]] == ["one"]


def test_one_member_edit(mono):
    repo, base = mono
    p = plan(repo, change(repo, {"packages/a/a.py": "x = 2\n"}), base)
    assert p["legs"] == ["a"] and shipped(p) == ["a"] and not p["repo_suites"]


def test_a_members_markdown_is_runtime_but_docs_are_not(mono):
    repo, base = mono
    mid = change(repo, {"packages/a/prompt.md": "q\n"})
    assert shipped(plan(repo, mid, base)) == ["a"]
    p = plan(
        repo,
        change(
            repo,
            {
                "NOTES.md": "n\n",
                "CLAUDE.md": "c\n",
                ".claude/rules/x.md": "c\n",
                "packages/b/README.md": "r\n",
                "HANDOFF.html": "<li>h</li>\n",
                "HANDOFF.md": "- h\n",
                "changelog.d/b-fix.md": "Fixed\n- **b**: x\n",
            },
        ),
        mid,
    )
    assert p["legs"] == [] and not p["repo_suites"]
    p = plan(repo, change(repo, {"packages/b/config/persona/CLAUDE.md": "c\n"}), mid)
    assert shipped(p) == ["b"]


def test_tests_only_edit(mono):
    repo, base = mono
    p = plan(repo, change(repo, {"packages/a/tests/test_a.py": "x = 2\n"}), base)
    assert p["legs"] == ["a"] and shipped(p) == []


def test_deletion(mono):
    repo, base = mono
    p = plan(repo, change(repo, delete=("packages/b/b.py",)), base)
    assert p["legs"] == ["b"] and shipped(p) == ["b"]


def test_rename_across_members(mono):
    repo, base = mono
    run(repo, "git", "mv", "packages/a/a.py", "packages/b/moved.py")
    assert plan(repo, commit(repo), base)["legs"] == ["a", "b"]


def test_merge_commit_plans_against_first_parent(mono):
    repo, base = mono
    run(repo, "git", "checkout", "-q", "-b", "side")
    change(repo, {"packages/b/b.py": "x = 2\n"})
    run(repo, "git", "checkout", "-q", "main")
    first_parent = change(repo, {"packages/a/a.py": "x = 2\n"})
    run(repo, "git", "merge", "-q", "--no-ff", "-m", "merge", "side")
    assert plan(repo, run(repo, "git", "rev-parse", "HEAD"), first_parent)["legs"] == ["b"]


def test_third_party_lock_bump_marks_only_its_member(mono, tmp_path):
    repo, base = mono
    head = bump(repo, tmp_path / "dist", "dep")
    assert planner.diff(str(repo), base, head) == ("uv.lock",)
    p = plan(repo, head, base)
    assert p["legs"] == ["a"] and shipped(p) == ["a"]
    assert p["reasons"]["a"] == ["lock: runtime set moved"] and not p["repo_suites"]


def test_a_libraries_pin_bump_marks_the_library_not_its_users(mono, tmp_path):
    # mcp-servers 9a7e10bbc: redactyl-core, declared by mcp-common, retested all 69 servers.
    repo, base = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "ldep")
    write(repo, {"packages/lib/pyproject.toml": project("lib", "ldep")})
    lock(repo, dist)
    base = commit(repo)
    p = plan(repo, bump(repo, dist, "ldep"), base)
    assert p["legs"] == ["lib"] and p["reasons"]["lib"] == ["lock: runtime set moved"]
    assert member(p, "lib")["dependents"] == ["a", "b"]
    # Its users ship on the moved pin without a test leg.
    assert p["reasons"]["a"] == p["reasons"]["b"] == ["lock: carried pin moved, ship only"]
    assert not member(p, "a")["test"] and not member(p, "b")["test"]


def test_a_member_declaring_the_pin_itself_is_tested_beside_the_library(mono, tmp_path):
    # mail-mcp declares redactyl, which pulls redactyl-core that mcp-common also carries.
    repo, _ = mono
    dist = tmp_path / "dist"
    for n in ("ldep", "via"):
        wheel(dist, "1.0", n)
    write(
        repo,
        {
            "packages/lib/pyproject.toml": project("lib", "ldep"),
            "packages/b/pyproject.toml": project("b", "lib", "ldep", extra=B_EXTRA),
        },
    )
    lock(repo, dist)
    base = commit(repo)
    p = plan(repo, bump(repo, dist, "ldep"), base)
    assert p["legs"] == ["b", "lib"]
    assert p["reasons"]["a"] == ["lock: carried pin moved, ship only"]


def test_a_pin_nobody_declares_tests_the_members_that_carry_it(mono, tmp_path):
    # Two hops below every requirement: no member's declared set moves, so none may ship untested.
    repo, _ = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "deep")
    wheel(dist, "1.0", "mid", "Requires-Dist: deep\n")
    wheel(dist, "1.0", "top", "Requires-Dist: mid\n")
    write(repo, {"packages/lib/pyproject.toml": project("lib", "top")})
    lock(repo, dist)
    base = commit(repo)
    p = plan(repo, bump(repo, dist, "deep"), base)
    assert set(p["legs"]) == {"lib", "a", "b"}
    assert p["reasons"]["lib"] == ["lock: runtime set moved"]


def shared_base(repo: Path, dist: Path, top_reaches_base: bool = True, below: str = "") -> str:
    """Servers a and b require clients that share `base`; lib requires `top` directly."""
    wheel(dist, "1.0", "base", below)
    wheel(dist, "1.0", "ca", "Requires-Dist: base\n")
    wheel(dist, "1.0", "cb", "Requires-Dist: base\n")
    wheel(dist, "1.0", "top", "Requires-Dist: base\n" * top_reaches_base)
    write(
        repo,
        {
            "packages/lib/pyproject.toml": project("lib", "top"),
            "packages/a/pyproject.toml": project("a", "lib", "ca"),
            "packages/b/pyproject.toml": project("b", "lib", "cb"),
        },
    )
    lock(repo, dist)
    return commit(repo)


def test_a_shared_base_moving_beside_a_requirement_tests_only_the_requirers(mono, tmp_path):
    # mcp-servers 02feb27b0: api-common moved in every client, commbank and nab with it, and
    # all 69 servers tested; only the one requiring the moved clients had cause.
    repo, _ = mono
    dist = tmp_path / "dist"
    base = shared_base(repo, dist)
    wheel(dist, "2.0", "base")
    wheel(dist, "2.0", "top", "Requires-Dist: base\n")
    lock(repo, dist, "--upgrade-package", "base", "--upgrade-package", "top")
    p = plan(repo, commit(repo), base)
    assert p["legs"] == ["lib"]
    assert p["reasons"]["a"] == p["reasons"]["b"] == ["lock: carried pin moved, ship only"]


def test_a_shared_base_no_moved_requirement_reaches_is_tested_by_its_users(mono, tmp_path):
    repo, _ = mono
    dist = tmp_path / "dist"
    base = shared_base(repo, dist, top_reaches_base=False)
    wheel(dist, "2.0", "base")
    wheel(dist, "2.0", "top")
    lock(repo, dist, "--upgrade-package", "base", "--upgrade-package", "top")
    assert plan(repo, commit(repo), base)["legs"] == ["a", "b", "lib"]


def test_a_pin_two_hops_below_no_moved_leg_is_tested_by_its_users(mono, tmp_path):
    repo, _ = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "leaf")
    base = shared_base(repo, dist, False, below="Requires-Dist: leaf\n")
    wheel(dist, "2.0", "leaf")
    wheel(dist, "2.0", "top")
    lock(repo, dist, "--upgrade-package", "leaf", "--upgrade-package", "top")
    assert plan(repo, commit(repo), base)["legs"] == ["a", "b", "lib"]


def test_a_shared_base_covered_by_a_sibling_leg_it_does_not_wait_on_is_tested(mono, tmp_path):
    # No library: a deploy waits on no sibling leg, so c's red test must not excuse a and b.
    repo, _ = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "base")
    for n in "abc":
        wheel(dist, "1.0", f"c{n}", "Requires-Dist: base\n")
    write(
        repo,
        {
            "packages/lib/pyproject.toml": project("lib"),
            "packages/a/pyproject.toml": project("a", "ca"),
            "packages/b/pyproject.toml": project("b", "cb"),
            "packages/c/pyproject.toml": project("c", "cc"),
        },
    )
    lock(repo, dist)
    base = commit(repo)
    wheel(dist, "2.0", "base")
    wheel(dist, "2.0", "cc", "Requires-Dist: base\n")
    lock(repo, dist, "--upgrade-package", "base", "--upgrade-package", "cc")
    assert plan(repo, commit(repo), base)["legs"] == ["a", "b", "c"]


def test_a_line_a_library_dropped_does_not_cover_a_member_that_gained_it(mono, tmp_path):
    # lib's all-extras set loses xx at head; a gains xx through core[http], a path no library leg covers.
    repo, _ = mono
    dist = tmp_path / "dist"
    for n in ("xx", "top"):
        wheel(dist, "1.0", n)
    wheel(dist, "1.0", "core", "Provides-Extra: http\n")
    wheel(dist, "1.0", "ca", "Requires-Dist: core[http]\n")
    extra = '[project.optional-dependencies]\nhttp = ["xx"]\n'
    write(
        repo,
        {
            "packages/lib/pyproject.toml": project("lib", "top", "core", extra=extra),
            "packages/a/pyproject.toml": project("a", "lib", "ca"),
            "packages/b/pyproject.toml": project("b", "lib"),
        },
    )
    lock(repo, dist)
    base = commit(repo)
    wheel(dist, "2.0", "top")
    wheel(
        dist,
        "2.0",
        "core",
        "Provides-Extra: http\nRequires-Dist: xx; extra == 'http'\n",
    )
    write(repo, {"packages/lib/pyproject.toml": project("lib", "top", "core")})
    lock(repo, dist, "--upgrade-package", "top", "--upgrade-package", "core")
    p = plan(repo, commit(repo), base)
    assert p["legs"] == ["a", "lib"]
    assert p["reasons"]["b"] == ["lock: carried pin moved, ship only"]


def test_a_shared_base_moving_alone_tests_every_member_reaching_it(mono, tmp_path):
    repo, _ = mono
    dist = tmp_path / "dist"
    base = shared_base(repo, dist)
    p = plan(repo, bump(repo, dist, "base"), base)
    assert p["legs"] == ["a", "b", "lib"]


def test_an_extra_bump_marks_its_member(mono, tmp_path):
    repo, base = mono
    p = plan(repo, bump(repo, tmp_path / "dist", "xdep"), base)
    assert p["legs"] == ["b"] and shipped(p) == ["b"]


def test_an_excluded_members_group_bump_marks_it(mono, tmp_path):
    # mcp-servers b0d1f6216: supacrawl's image installs the root `embedded` group.
    repo, base = mono
    p = plan(repo, bump(repo, tmp_path / "dist", "edep"), base)
    assert p["legs"] == ["emb"] and shipped(p) == ["emb"]
    assert p["reasons"]["emb"] == ["lock: group embedded moved"]


def test_dev_group_bump_tests_every_member_and_deploys_none(mono, tmp_path):
    repo, base = mono
    p = plan(repo, bump(repo, tmp_path / "dist", "tool"), base)
    assert p["legs"] == ["a", "b", "lib"] and shipped(p) == [] and p["libraries"] == []


def test_root_group_gaining_a_sibling_marks_nothing(mono, tmp_path):
    # mcp-servers 46188d49e: a new api-client in the root `clients` group.
    repo, base = mono
    write(repo, {"pyproject.toml": ROOT.replace("CLIENTS", '"ext"')})
    lock(repo, tmp_path / "dist")
    p = plan(repo, commit(repo), base)
    assert p["legs"] == [] and not p["repo_suites"]


def test_a_members_own_lock_goes_through_the_export(app, tmp_path):
    repo, base = app
    mid = bump(repo / "backend", tmp_path / "dist", "dep")
    p = plan(repo, mid, base)
    assert p["reasons"]["sample-app"] == ["lock: runtime set moved"] and p["artefacts"][0]["build"]
    p = plan(repo, bump(repo / "backend", tmp_path / "dist", "tool"), mid)
    assert p["legs"] == ["sample-app"] and shipped(p) == [] and not p["artefacts"][0]["build"]


def test_python_version_marks_every_uv_member(mono):
    repo, base = mono
    p = plan(repo, change(repo, {".python-version": "3.13\n"}), base)
    assert p["legs"] == ["a", "b", "emb", "lib"] and not p["repo_suites"]


def test_image_smoke_builds_image_and_tests_nothing(app):
    repo, base = app
    p = plan(repo, change(repo, {".github/image-smoke.sh": "false\n"}), base)
    assert p["legs"] == [] and p["artefacts"][0]["build"]


def test_app_member_and_repo_paths_build_the_image(app):
    repo, base = app
    mid = change(repo, {"frontend/src/x.ts": "2\n"})
    p = plan(repo, mid, base)
    assert p["legs"] == ["frontend"] and p["artefacts"][0]["build"]
    p = plan(repo, change(repo, {"config/x.yaml": "a: 2\n"}), mid)
    assert p["legs"] == [] and p["repo_suites"] and p["artefacts"][0]["build"]


def test_a_frontend_dependency_change_builds_the_image(app):
    """The lock and package.json alone, with no source touched (app-factory#174)."""
    repo, base = app
    pkg = '{"name": "frontend", "packageManager": "pnpm@10.0.0", "dependencies": {"x": "2"}}\n'
    p = plan(
        repo,
        change(
            repo,
            {"frontend/package.json": pkg, "frontend/pnpm-lock.yaml": "lockfileVersion: '9.0'\nx: 2\n"},
        ),
        base,
    )
    assert p["legs"] == ["frontend"] and p["artefacts"][0]["build"]
    assert p["reasons"]["image:sample-app"] == ["frontend"]


def test_a_go_member_stays_out_of_an_image_that_does_not_copy_it(app):
    repo, base = app
    mid = change(repo, {"cli/main.go": "package main // 2\n"})
    p = plan(repo, mid, base)
    assert p["legs"] == ["cli"] and not p["artefacts"][0]["build"]
    assert (member(p, "cli")["toolchain"], member(p, "cli")["deploy"]) == ("go", "none")
    assert p["artefacts"][0]["members"] == ["sample-app", "frontend"]
    p = plan(repo, change(repo, {"backend/app.py": "x = 2\n"}), mid)
    assert p["legs"] == ["sample-app"] and p["artefacts"][0]["build"]


def test_a_doc_the_image_copies_builds_it_and_one_it_does_not_does_not(app):
    # eight copies docs/development/road.json into its image and serves it live.
    repo, _ = app
    dockerfile = (repo / "Dockerfile").read_text()
    base = change(
        repo,
        {
            "Dockerfile": dockerfile + "COPY docs/development/road.json /app/docs/\n",
            "docs/development/road.json": "{}\n",
            "docs/development/notes.md": "n\n",
        },
    )
    mid = change(repo, {"docs/development/road.json": '{"a": 1}\n'})
    p = plan(repo, mid, base)
    assert p["artefacts"][0]["build"] and p["legs"] == []
    assert p["reasons"]["image:sample-app"] == ["docs/development/road.json"]
    p = plan(repo, change(repo, {"docs/development/notes.md": "m\n"}), mid)
    assert not p["artefacts"][0]["build"]


def test_a_doc_an_image_copies_by_glob_builds_it(app):
    # eight copies docs/development/council-round-*.md and serves each round's report.
    repo, _ = app
    dockerfile = (repo / "Dockerfile").read_text()
    base = change(
        repo,
        {
            "Dockerfile": dockerfile + "COPY docs/development/round-*.md /app/docs/\n",
            "docs/development/round-9.md": "a\n",
            "docs/development/notes.md": "n\n",
        },
    )
    mid = change(repo, {"docs/development/round-9.md": "b\n"})
    p = plan(repo, mid, base)
    assert p["reasons"]["image:sample-app"] == ["docs/development/round-9.md"]
    p = plan(repo, change(repo, {"docs/development/notes.md": "m\n"}), mid)
    assert not p["artefacts"][0]["build"]


@pytest.fixture
def served(app) -> tuple[Path, str]:
    """The app with its factory apt list, its live image built at the returned commit."""
    repo, _ = app
    dockerfile = (repo / "Dockerfile").read_text()
    return repo, change(
        repo,
        {
            "Dockerfile": dockerfile + "COPY backend/system-packages.txt /s\n",
            "backend/system-packages.txt": "poppler-utils\n",
        },
    )


def source_plan(repo: Path, head: str, base: str, live: str, roll: str = "") -> dict:
    return plan(repo, head, base, f"sample-app={live}", roll=roll, source=("sample-app",))


def test_a_source_run_image_builds_for_no_code_and_waits_on_no_test(served):
    repo, live = served
    head = change(
        repo,
        {
            "backend/app.py": "x = 2\n",
            "frontend/src/x.ts": "2\n",
            "config/x.yaml": "a: 2\n",
        },
    )
    p = source_plan(repo, head, live, live)
    assert p["legs"] == ["sample-app", "frontend"] and p["repo_suites"]
    assert p["artefacts"][0] | {"members": None} == {
        "image": "sample-app",
        "members": None,
        "build": False,
        "source": True,
        "build_on": ["self-hosted", "household", "light", "release"],
        "deploy_on": ["self-hosted", "household", "light", "release"],
    }
    assert p["reasons"]["image:sample-app"] == ["runs from source; no image input moved"]
    # The same push, its image not source-run, builds.
    assert plan(repo, head, live, f"sample-app={live}")["artefacts"][0]["build"]


@pytest.mark.parametrize(
    "path",
    [
        "Dockerfile",
        ".dockerignore",
        ".github/image-smoke.sh",
        "backend/system-packages.txt",
        "tools/system-packages.txt",
    ],
)
def test_a_source_run_image_builds_when_its_environment_moved(served, path):
    repo, live = served
    p = source_plan(repo, change(repo, {path: "# moved\n"}), live, live)
    assert p["artefacts"][0]["build"] and p["reasons"]["image:sample-app"] == [path]


def test_a_source_run_image_builds_for_its_runtime_set_alone(served, tmp_path):
    repo, live = served
    mid = bump(repo / "backend", tmp_path / "dist", "dep")
    p = source_plan(repo, mid, live, live)
    assert p["reasons"]["image:sample-app"] == ["sample-app lock: runtime set moved"]
    assert p["artefacts"][0]["build"]
    p = source_plan(repo, bump(repo / "backend", tmp_path / "dist", "tool"), mid, mid)
    assert p["legs"] == ["sample-app"] and not p["artefacts"][0]["build"]


def test_a_source_run_image_diffs_from_its_live_revision_and_its_members_do_not(
    served,
):
    # The live image predates a Dockerfile edit that later runs already tested: it
    # still builds. Its member, named like it, tests only what this push changed.
    repo, live = served
    mid = change(repo, {"Dockerfile": "FROM scratch\nCOPY backend/ /b\n"})
    head = change(repo, {"frontend/src/x.ts": "2\n"})
    p = source_plan(repo, head, mid, live)
    assert p["legs"] == ["frontend"] and member(p, "sample-app")["base"] == mid
    assert p["reasons"]["image:sample-app"] == ["Dockerfile"]
    assert not source_plan(repo, head, mid, mid)["artefacts"][0]["build"]


def test_a_source_run_image_running_an_unknown_revision_builds(served):
    repo, live = served
    head = change(repo, {"backend/app.py": "x = 2\n"})
    p = plan(repo, head, live, source=("sample-app",))
    assert p["artefacts"][0]["build"]
    assert p["reasons"]["image:sample-app"] == ["no live revision"]
    assert member(p, "sample-app")["base"] == live


def test_a_source_run_image_rebuilds_on_a_roll_of_everything_alone(served):
    repo, live = served
    head = change(repo, {"backend/app.py": "x = 2\n"})
    assert not source_plan(repo, head, live, live, roll="sample-app")["artefacts"][0]["build"]
    assert source_plan(repo, head, live, live, roll="all")["artefacts"][0]["build"]


def test_a_source_naming_no_root_image_is_fatal(mono):
    repo, head = mono
    with pytest.raises(SystemExit, match="--source names no root image"):
        plan(repo, head, head, source=("emb",))


# A backend shaped like godswood's: slices under src/<package>/api/, their own tests under
# tests/api/<slice>/, and the factory's modules that compose the app from them.
SLICED = {
    "backend/src/sample_app/__init__.py": "",
    "backend/src/sample_app/main.py": "from sample_app.api.main import routers\n",
    "backend/src/sample_app/core.py": "y = 1\n",
    "backend/src/sample_app/api/__init__.py": "",
    "backend/src/sample_app/api/main.py": (
        "from sample_app.api.gym import router as gym\nfrom sample_app.api import bank, tax\n"
    ),
    "backend/src/sample_app/api/gym/__init__.py": "",
    "backend/src/sample_app/api/gym/router.py": "from .service import x\n",
    "backend/src/sample_app/api/gym/service.py": "x = 1\n",
    "backend/src/sample_app/api/gym/prompt.md": "p\n",
    "backend/src/sample_app/api/bank/__init__.py": "from . import service\n",
    "backend/src/sample_app/api/bank/service.py": (
        "def f():\n    from sample_app.api.gym.service import x\n    from ...core import y\n"
    ),
    "backend/src/sample_app/api/tax/__init__.py": "z = 1\n",
    "backend/tests/__init__.py": "",
    "backend/tests/conftest.py": "from sample_app.main import routers\n",
    "backend/tests/test_walk.py": "from sample_app.main import routers\n",
    "backend/tests/test_core.py": "from sample_app import core\n",
    "backend/tests/test_lends.py": "from tests.api.bank.test_bank import helper\n",
    "backend/tests/api/gym/test_gym.py": "def test_gym():\n    pass\n",
    "backend/tests/api/bank/test_bank.py": "def helper():\n    pass\n",
    "backend/tests/api/bank/test_app.py": "from sample_app.main import routers\n",
    "backend/tests/api/tax/conftest.py": "",
    "backend/tests/api/tax/test_tax.py": "def test_tax():\n    pass\n",
    "backend/tests/fixtures/golden.json": "{}\n",
    "backend/alembic/versions/a.py": "x = 1\n",
}


@pytest.fixture
def sliced(app) -> tuple[Path, str]:
    repo, _ = app
    return repo, change(repo, SLICED)


GYM, BANK, TAX = (f"tests/api/{s}/test_{s}.py" for s in ("gym", "bank", "tax"))
APP = "tests/api/bank/test_app.py"  # a slice's test that builds the app runs with its slice


@pytest.mark.parametrize(
    "paths, reached",
    [
        # Its slice's tests, a slice importing it (in a function), and a test that loads the
        # composed app; never a slice it does not reach, nor a test lending helpers to one.
        (["src/sample_app/api/gym/service.py"], [APP, BANK, GYM, "tests/test_walk.py"]),
        (["src/sample_app/api/gym/prompt.md"], [APP, BANK, GYM, "tests/test_walk.py"]),
        # A relative import out of the slice reaches it.
        (["src/sample_app/core.py"], [APP, BANK, "tests/test_core.py", "tests/test_walk.py"]),
        # A package __init__ runs with every import below it.
        (["src/sample_app/api/tax/__init__.py"], [TAX, "tests/test_walk.py"]),
        # A changed test, and the tests it lends helpers to.
        ([BANK], [BANK, "tests/test_lends.py"]),
        (["tests/api/tax/conftest.py"], [TAX]),
        (["tests/api/tax/golden/year.json"], [TAX]),
        # Shared test data, a migration, the composing modules and the root conftest reach all.
        (["tests/fixtures/golden.json"], None),
        (["alembic/versions/a.py"], None),
        (["src/sample_app/main.py"], None),
        (["src/sample_app/api/main.py"], None),
        (["tests/conftest.py"], None),
    ],
)
def test_a_change_reaches_the_tests_its_imports_and_slices_lead_to(sliced, paths, reached):
    repo, head = sliced
    assert planner.reaches(str(repo), head, "backend", paths) == reached


# A flat layout: the package at the member's root, no src/.
FLAT = {
    "backend/flat_app/__init__.py": "",
    "backend/flat_app/core.py": "y = 1\n",
    "backend/flat_app/util.py": "from flat_app import core\n",
    "backend/flat_app/data/rows.json": "{}\n",
    "backend/flat_app/data/__init__.py": "",
    "backend/flat_app/lone.py": "z = 1\n",
    "backend/tests/__init__.py": "",
    "backend/tests/test_core.py": "from flat_app.core import y\n",
    "backend/tests/test_util.py": "from flat_app import util\n",
    "backend/tests/test_other.py": "def test_other():\n    pass\n",
}


@pytest.mark.parametrize(
    "paths, reached",
    [
        (["flat_app/core.py"], ["tests/test_core.py", "tests/test_util.py"]),
        (["flat_app/util.py"], ["tests/test_util.py"]),
        (["flat_app/data/rows.json"], None),
        (["flat_app/lone.py"], None),
        (["pyproject.toml"], None),
    ],
)
def test_a_change_in_a_flat_layout_reaches_the_tests_importing_it(app, paths, reached):
    repo, _ = app
    head = change(repo, FLAT)
    assert planner.reaches(str(repo), head, "backend", paths) == reached


def test_a_branch_run_tests_whole_what_its_change_reaches_no_test_of(app):
    repo, _ = app
    flat = change(repo, FLAT)
    head = change(repo, {"backend/flat_app/core.py": "y = 2\n"})
    m = member(plan(repo, head, flat, fast=True), "sample-app")
    assert (m["fast"], m["select"]) == (True, "tests/test_core.py tests/test_util.py")
    lone = change(repo, {"backend/flat_app/lone.py": "z = 2\n"})
    m = member(plan(repo, lone, head, fast=True), "sample-app")
    assert (m["test"], m["fast"], m["select"]) == (True, False, "")


def test_a_deleted_module_reaches_the_modules_still_importing_it(sliced):
    repo, _ = sliced
    head = change(repo, delete=("backend/src/sample_app/api/gym/service.py",))
    reached = planner.reaches(str(repo), head, "backend", ["src/sample_app/api/gym/service.py"])
    assert reached == [APP, BANK, GYM, "tests/test_walk.py"]


def test_a_run_that_ships_nothing_tests_what_a_change_reaches_and_main_tests_it_whole(sliced):
    repo, base = sliced
    head = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 2\n"})
    p = plan(repo, head, base, fast=True)
    assert (member(p, "sample-app")["fast"], member(p, "sample-app")["select"]) == (True, f"{TAX} tests/test_walk.py")
    assert p["reasons"]["sample-app"][-1] == "scoped: 2 test files reach it"
    # main's run, a roll, and a root image live at landing with no put-back test it whole.
    for whole in (plan(repo, head, base), plan(repo, head, base, roll="sample-app", fast=True),
                  plan(repo, head, base, fast=True, whole=("sample-app",))):
        assert (member(whole, "sample-app")["fast"], member(whole, "sample-app")["select"]) == (False, "")
    # Moved by its lock, no test file names it: a branch's run is what gates its landing, so
    # it tests whole.
    write(repo, {"backend/pyproject.toml": project("sample-app", extra='[dependency-groups]\ndev = ["tool"]\n')})
    lock(repo / "backend", repo.parent / "dist")
    moved = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 3\n"})
    m = member(plan(repo, moved, base, fast=True), "sample-app")
    assert (m["test"], m["fast"], m["select"]) == (True, False, "")


def test_a_run_that_ships_nothing_checks_every_toolchain_but_a_uv_one_it_cannot_scope_and_leaves_gradle_and_repo_suites_to_main(app, droid):
    repo, base = app
    head = change(repo, {"backend/app.py": "x = 2\n", "frontend/src/x.ts": "2\n", "cli/main.go": "package main\n\n", "tests/test_r.py": "x = 1\n"})
    p = plan(repo, head, base, fast=True)
    assert {m["name"]: m["fast"] for m in p["members"] if m["test"]} == {"sample-app": False, "frontend": True, "cli": True}
    assert not p["repo_suites"] and p["reasons"]["repo_suites"][-1] == "main's run runs them"
    assert plan(repo, head, base)["repo_suites"]
    repo, base = droid
    head = change(repo, {"core/data/src/x.kt": "1\n"})
    p = plan(repo, head, base, fast=True)
    assert p["legs"] == [] and p["reasons"]["core-data"][-1] == "gradle: main's run tests it"
    assert "core-data" in plan(repo, head, base)["legs"]


def test_a_whole_naming_no_root_image_is_fatal(mono):
    repo, head = mono
    with pytest.raises(SystemExit, match="--whole names no root image"):
        plan(repo, head, head, whole=("emb",))


# docker as image.sh calls it: a registry whose :latest is $STUB/latest, and this host's
# containers of it in $STUB/boxes (id, revision, run-from-source label, compose one-off label,
# `adhoc` for a bare `docker run`).
STUB = r"""#!/usr/bin/env bash
s=$STUB last=${*: -1}
echo "${0##*/} $*" >>"$s/calls"
case "${0##*/} $1 $2 $3" in
  "docker inspect -f {{.HostConfig.CgroupParent}}"*) cat "$s/builder" 2>/dev/null ;;
  "docker run -d"*)
    while [ $# -gt 0 ]; do
      case $1 in --cgroup-parent) parent=$2 ;; --label) label=${2#*=} ;; esac
      shift
    done
    echo "$parent $label" >"$s/builder" ;;
  "docker ps"*) cut -f1 "$s/boxes" ;;
  "docker inspect"*)
    awk -F'\t' -v i="$STUB_REF:latest" 'BEGIN {OFS = FS} {print i, $2, "healthy", $1, 0, "img-" $2, $3, "/box-" $1, $4, $5 == "adhoc" ? "" : "app"}' "$s/boxes" ;;
  "docker image inspect"*) case $4 in *REVISION*) echo "${last##*:}" ;; *) echo "img-${last##*:}" ;; esac ;;
  "docker login"*) cat >/dev/null ;;
  "docker buildx build"*)
    cat >"$s/dockerfile"
    [ -z "${CHANGE_SECRET_npmrc:-}" ] || printf %s "$CHANGE_SECRET_npmrc" >"$s/npmrc" ;;
  "docker buildx imagetools inspect")
    echo 'WARNING: the registry is slow' >&2
    case $last in
      *:latest) d=$(cat "$s/latest") ;;
      *) d=d-${last##*:} ;;
    esac
    echo "{\"digest\": \"$d\"}" ;;
  "docker buildx imagetools create") case $last in *@*) echo "${last##*@}" ;; *) echo "d-${last##*:}" ;; esac >"$s/latest" ;;
esac
"""
# The host's stack-up: each container named, box-<id>, recreated on what :latest is now.
STACK_UP = r"""#!/usr/bin/env bash
echo "stack-up $*" >>"$STUB/calls"
[ ! -e "$STUB/up-fails" ] || exit 1
for c; do
  awk -F'\t' -v c="${c#box-}" -v r="$(sed 's/^d-//' "$STUB/latest")" 'BEGIN {OFS = FS} $1 == c {$2 = r} 1' \
    "$STUB/boxes" >"$STUB/b"
  mv "$STUB/b" "$STUB/boxes"
done
"""
REF = "reg.test/radar-hooves/app"
LABELS = pytest.mark.parametrize("labels", [["true"], [""], ["true", ""]], ids=["source-run", "image-run", "both"])


@pytest.fixture
def host(tmp_path: Path):
    """An image member at two commits, and image.sh run against the stub on this host."""
    repo, bin_, s, cred = (tmp_path / n for n in ("app", "bin", "stub", "cred"))
    init(repo, {"Dockerfile": "FROM scratch\n", "image-smoke.sh": "true\n"})
    old, new = commit(repo), commit(repo)
    bin_.mkdir()
    s.mkdir()
    cred.write_text("u:p\n")
    for tool, script in (("docker", STUB), ("stack-up", STACK_UP), ("sleep", "#!/bin/sh\n")):
        (bin_ / tool).write_text(script)
        (bin_ / tool).chmod(0o755)
    env = {
        **ENV,
        "PATH": f"{bin_}{os.pathsep}{ENV['PATH']}",
        "STUB": str(s),
        "STUB_REF": REF,
        "CHANGE_REGISTRY": "reg.test",
        "GITHUB_REPOSITORY_OWNER": "radar-hooves",
        "CHANGE_REGISTRY_CREDENTIAL_FILE": str(cred),
        "NETRC": str(cred),
        "CHANGE_STACK_UP": str(bin_ / "stack-up"),
        "RUNNER_TEMP": str(tmp_path),
        "CHANGE_LOCKS": str(tmp_path / "no-locks"),
    }

    def image(boxes: list[tuple[str, ...]], latest: str, *args: str):
        """Its run, then :latest, each box's (revision, label[, one-off label]) and every call made."""
        rows = (f"c{i}\t" + "\t".join(box) + "\n" for i, box in enumerate(boxes))
        (s / "boxes").write_text("".join(rows))
        (s / "latest").write_text(f"d-{latest}\n")
        (s / "calls").write_text("")
        cmd = ["bash", str(HERE / "image.sh"), str(repo), "app", *args]
        r = subprocess.run(cmd, env=env, capture_output=True, text=True)
        after = [tuple(b.split("\t")[1:]) for b in (s / "boxes").read_text().splitlines()]
        calls = (s / "calls").read_text().splitlines()
        return r, (s / "latest").read_text().strip(), after, calls

    image.env = env
    return old, new, image


def asked(calls: list[str]) -> list[str]:
    return [c for c in calls if c.startswith("stack-up")]


@LABELS
def test_image_publishes_and_leaves_a_source_run_container_to_its_host(host, labels):
    old, new, image = host
    r, latest, after, calls = image([(old, lab) for lab in labels], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert (
        any(c.startswith("docker buildx build") and "--push" in c and f"{REF}:{new}" in c for c in calls)
        and latest == f"d-{new}"
    )
    # stack-up is asked, and watched, only for what the pipeline moves.
    assert bool(asked(calls)) == ("" in labels)
    assert after == [(old if lab else new, lab) for lab in labels]
    assert ("for this host to adopt in its 1" in r.stdout) == ("true" in labels)
    assert ("healthy on this host" in r.stdout) == ("" in labels)


def build_of(calls: list[str]) -> str:
    return next(c for c in calls if c.startswith("docker buildx build"))


FIXED_TIMES = ("--build-arg SOURCE_DATE_EPOCH=1767225600", "--output type=image,rewrite-timestamp=true")


def test_image_builds_at_a_fixed_time_and_declares_it_in_every_stage(host, tmp_path):
    old, new, image = host
    runs = [
        "python3 - <<'PY'\nfrom os import sep\nPY\n",
        "--mount=type=secret,id=netrc,required=false true\n",
        "--mount=type=cache,target=/root/.cache \\\n    echo a \\\n    && echo RUN b\n",
    ]
    stage = "".join(f"RUN {run}" for run in runs)
    (tmp_path / "app" / "Dockerfile").write_text(f"# syntax=docker/dockerfile:1\nFROM a AS b\n{stage}FROM b\n")
    r, _, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert all(flag in build_of(calls) for flag in FIXED_TIMES)
    args = "ARG SOURCE_DATE_EPOCH\nARG UV_COMPILE_BYTECODE=1\n"
    tmpfs = "--mount=type=tmpfs,target=/var/log --mount=type=tmpfs,target=/var/cache/ldconfig"
    stage = "".join(f"RUN {tmpfs} {run}" for run in runs)
    assert (tmp_path / "stub" / "dockerfile").read_text() == (
        f"# syntax=docker/dockerfile:1\nFROM a AS b\n{args}{stage}FROM b\n{args}"
    )
    pulled = calls.index(f"docker pull -q {REF}:{new}")
    assert calls[pulled + 1] == f"docker tag {REF}:{new} {REF}:{new}"


MOUNTS = "from fastapi.staticfiles import StaticFiles\n"


@pytest.mark.parametrize(
    "files,fixed",
    [
        ({"src/main.py": MOUNTS}, False),
        ({"src/main.py": "from starlette import staticfiles\n"}, False),
        ({"src/main.py": MOUNTS + "content_etag\n"}, True),
        ({"src/main.py": MOUNTS + "content_etag\n", "src/other.py": MOUNTS}, False),
        ({"src/hooks.py": "# StaticFiles answers 404 first\n"}, True),
        ({"tests/test_main.py": MOUNTS}, True),
    ],
    ids=["mtime-etag", "module-import", "content-etag", "one-of-two", "prose-only", "tests-only"],
)
def test_image_keeps_real_times_while_static_files_answer_from_them(host, tmp_path, files, fixed):
    old, new, image = host
    write(tmp_path / "app", files)
    subprocess.run(["git", "-C", str(tmp_path / "app"), "add", "-A"], check=True, env=ENV)
    r, _, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert [flag in build_of(calls) for flag in FIXED_TIMES] == [fixed, fixed]
    assert ("built with real file times" in r.stdout) != fixed
    if not fixed:
        assert (tmp_path / "stub" / "dockerfile").read_text() == "FROM scratch\n"


def test_image_replaces_the_builder_when_its_config_moves_and_never_under_a_build(host, tmp_path):
    old, new, image = host
    bx, locks = tmp_path / "buildx", tmp_path / "locks"
    bx.mkdir()
    locks.mkdir()
    image.env.update(CONTAINER_CGROUP_PARENT="ci.slice", BUILDX_CONFIG=str(bx), CHANGE_LOCKS=str(locks))
    toml, builder = bx / "buildkitd.default.toml", tmp_path / "stub" / "builder"

    def runs() -> list[str]:
        r, _, _, calls = image([(old, "")], old, new, "build")
        assert r.returncode == 0, r.stdout + r.stderr
        assert any(c.startswith("docker buildx build") for c in calls)
        assert not any(c.startswith("docker volume") for c in calls)
        return [c for c in calls if c.startswith("docker run")]

    builder.write_text("ci.slice \n")  # started before the label, on a host with no file
    assert runs() == []
    toml.write_text("a\n")
    (run,) = runs()
    assert "-v buildx_buildkit_household0_state:/var/lib/buildkit" in run
    assert f"-v {toml}:/etc/buildkit/buildkitd.toml:ro" in run
    assert runs() == []
    toml.write_text("b\n")
    with open(locks / "builder-household.lock", "w") as held:
        fcntl.flock(held, fcntl.LOCK_SH)  # a running build
        assert runs() == []
    assert len(runs()) == 1
    toml.unlink()
    (run,) = runs()
    assert "buildkitd.toml" not in run


def test_image_build_takes_the_netrc_from_the_keyring_not_a_file(host, tmp_path):
    old, new, image = host
    kr = tmp_path / "bin" / "keyring"
    kr.write_text('#!/usr/bin/env bash\n[ "$1 $3" = "get artefact-read" ] && echo s3cret\n')
    kr.chmod(0o755)
    del image.env["NETRC"]
    image.env["UV_INDEX_GODSWOOD_USERNAME"] = "artefact-read"
    image.env["UV_INDEX_GODSWOOD_URL"] = "https://idx.test/prod/+simple/"
    r, _, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    build = next(c for c in calls if c.startswith("docker buildx build"))
    assert "id=netrc,env=CHANGE_NETRC_SECRET" in build and "s3cret" not in build + r.stdout + r.stderr
    kr.write_text("#!/usr/bin/env bash\nexit 1\n")
    r, *_ = image([(old, "")], old, new)
    assert r.returncode != 0 and "keyring has no login" in r.stderr


def test_image_build_mounts_a_secret_declared_as_a_value_from_its_variable(host, tmp_path):
    old, new, image = host
    (tmp_path / "app" / "pyproject.toml").write_text('[tool.change]\nsecrets = { github_token = "env:GH_TOKEN" }\n')
    image.env["GH_TOKEN"] = "t0ken"
    r, _, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    build = next(c for c in calls if c.startswith("docker buildx build"))
    assert "id=github_token,env=GH_TOKEN" in build and "id=netrc,src=" in build and "t0ken" not in build
    del image.env["GH_TOKEN"]
    r, *_ = image([(old, "")], old, new)
    assert r.returncode != 0 and "GH_TOKEN is unset" in r.stderr


def test_image_with_no_credential_file_never_logs_in(host):
    old, new, image = host
    del image.env["CHANGE_REGISTRY_CREDENTIAL_FILE"]
    r, latest, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert latest == f"d-{new}" and any(c.startswith("docker buildx build") for c in calls)
    assert not any(c.startswith("docker login") for c in calls)


def test_image_mounts_the_token_a_npmrc_helper_prints_not_the_helper(host, tmp_path):
    old, new, image = host
    helper = tmp_path / "helper"
    helper.write_text("#!/usr/bin/env bash\necho 'Bearer t0ken'\n")
    helper.chmod(0o755)
    rc = tmp_path / "npmrc"
    rc.write_text(f"@revolist:registry=https://npm.test/\n//npm.test/:tokenHelper={helper}\n")
    (tmp_path / "app" / "pyproject.toml").write_text(
        '[tool.change]\nsecrets = { npmrc = "NPM_CONFIG_USERCONFIG" }\n'
    )
    image.env["NPM_CONFIG_USERCONFIG"] = str(rc)
    r, _, _, calls = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    build = next(c for c in calls if c.startswith("docker buildx build"))
    assert "id=npmrc,env=CHANGE_SECRET_npmrc" in build and "t0ken" not in build + r.stdout + r.stderr
    assert (tmp_path / "stub" / "npmrc").read_text() == "@revolist:registry=https://npm.test/\n//npm.test/:_authToken=t0ken\n"
    helper.write_text("#!/usr/bin/env bash\n")
    r, *_ = image([(old, "")], old, new)
    assert r.returncode != 0 and "gave no token" in r.stderr


def test_the_index_password_comes_from_the_keyring_when_no_file_is_set(tmp_path):
    kr = tmp_path / "keyring"
    kr.write_text('#!/usr/bin/env bash\n[ "$1 $2 $3" = "get https://idx.test/ pub" ] && echo s3cret\n')
    kr.chmod(0o755)
    (tmp_path / "sleep").write_text("#!/bin/sh\n")
    (tmp_path / "sleep").chmod(0o755)
    env = {**ENV, "PATH": f"{tmp_path}{os.pathsep}{ENV['PATH']}", "CHANGE_INDEX_URL": "https://idx.test/", "CHANGE_INDEX_USER": "pub"}
    script = f'. {HERE}/lib.sh; index_password; printf %s "$TWINE_PASSWORD"'
    r = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True)
    assert r.stdout == "s3cret", r.stderr
    r = subprocess.run(["bash", "-c", script], env={**env, "CHANGE_INDEX_USER": "other"}, capture_output=True, text=True)
    assert r.returncode != 0 and "keyring has no login" in r.stderr


def test_with_github_actions_the_secret_is_captured_alone_and_the_mask_reaches_the_runner(host, tmp_path):
    kr = tmp_path / "keyring"
    kr.write_text('#!/usr/bin/env bash\necho s3cret\n')
    kr.chmod(0o755)
    env = {**ENV, "PATH": f"{tmp_path}{os.pathsep}{ENV['PATH']}", "GITHUB_ACTIONS": "true", "CHANGE_INDEX_URL": "u", "CHANGE_INDEX_USER": "p"}
    script = f'. {HERE}/lib.sh; index_password; printf "[%s]" "$TWINE_PASSWORD"'
    r = subprocess.run(["bash", "-c", script], env=env, capture_output=True, text=True)
    assert r.stdout == "::add-mask::s3cret\n[s3cret]", r.stdout + r.stderr
    old, new, image = host
    helper = tmp_path / "helper"
    helper.write_text("#!/usr/bin/env bash\necho 'Bearer t0ken'\n")
    helper.chmod(0o755)
    rc = tmp_path / "npmrc"
    rc.write_text(f"//npm.test/:tokenHelper={helper}\n")
    (tmp_path / "app" / "pyproject.toml").write_text('[tool.change]\nsecrets = { npmrc = "NPM_CONFIG_USERCONFIG" }\n')
    image.env.update({"NPM_CONFIG_USERCONFIG": str(rc), "GITHUB_ACTIONS": "true"})
    r, *_ = image([(old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert (tmp_path / "stub" / "npmrc").read_text() == "//npm.test/:_authToken=t0ken\n"
    assert "::add-mask::t0ken" in r.stdout


def test_stack_up_recreates_every_container_of_the_image_in_one_call_after_latest_moved(
    host,
):
    old, new, image = host
    r, _, after, calls = image([(old, ""), (old, ""), (old, "true")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    # Every container the pipeline moves, once, by name; the source-run one is left out.
    assert asked(calls) == ["stack-up box-c0 box-c1"]
    assert calls.index("stack-up box-c0 box-c1") > next(
        i for i, c in enumerate(calls) if c.startswith("docker buildx imagetools create")
    )
    assert after == [(new, ""), (new, ""), (old, "true")]


def test_a_failed_stack_up_rolls_the_release_back(host, tmp_path):
    old, new, image = host
    (tmp_path / "stub").mkdir(exist_ok=True)
    (tmp_path / "stub" / "up-fails").write_text("")
    r, latest, _, _ = image([(old, "")], old, new)
    assert r.returncode != 0 and "stack-up did not recreate" in r.stderr
    assert latest == f"d-{old}"


def test_a_source_run_host_applies_no_compose_config(host):
    old, new, image = host
    _, _, _, calls = image([(old, "true")], old, new)
    assert not any(c.startswith("stack-up") for c in calls)


@LABELS
def test_a_rollback_leaves_a_source_run_container_to_its_host(host, labels, tmp_path):
    old, new, image = host
    took, state = labels.count(""), tmp_path / "change-image-app.rollback"
    was = f"old={old} oldimg=img-{old}" if took else "old= oldimg="
    names = [f"box-c{i}" for i, lab in enumerate(labels) if not lab]
    state.write_text(
        f"ref={REF} name=app sha={new} img=img-{new} prev=d-{old} pid=0 "
        f"before={took} held={len(labels) - took} {was}\nnames=({' '.join(names)})\n"
    )
    # :latest moved and stack-up took what the pipeline moves; the host adopted nothing yet.
    boxes = [(old if lab else new, lab) for lab in labels]
    r, latest, after, calls = image(boxes, new, "--rollback")
    assert r.returncode == 0, r.stdout + r.stderr
    assert latest == f"d-{old}" and not state.exists()
    assert asked(calls) == ([f"stack-up {' '.join(names)}"] if took else [])
    assert after == [(old, lab) for lab in labels]


def test_the_build_pushes_a_single_manifest_with_no_attestations(host):
    old, new, image = host
    _, _, _, calls = image([(old, "")], old, new)
    (build,) = [c for c in calls if c.startswith("docker buildx build")]
    assert {"--push", "--provenance=false", "--sbom=false"} <= set(build.split())


def test_an_older_run_skips_when_the_host_runs_a_newer_commit(host):
    old, new, image = host
    r, latest, _, calls = image([(new, "true")], new, old)
    assert r.returncode == 0 and "or newer; skipping" in r.stdout
    assert latest == f"d-{new}" and not any(c.startswith("docker buildx") for c in calls)


def test_a_run_of_the_commit_the_host_runs_skips_without_a_restart(host):
    old, new, image = host
    r, _, _, calls = image([(new, "")], new, new)
    assert r.returncode == 0 and "or newer; skipping" in r.stdout
    assert not asked(calls) and not any(c.startswith("stack-up") for c in calls)


def test_a_second_run_waits_for_the_image_lock_then_skips(host, tmp_path):
    old, new, image = host
    locks = tmp_path / "locks"
    locks.mkdir()
    image.env["CHANGE_LOCKS"] = str(locks)
    held = subprocess.Popen(["flock", str(locks / "image-app.lock"), "sleep", "2"])
    time.sleep(0.5)
    start = time.monotonic()
    r, _, _, _ = image([(new, "")], new, old)
    held.wait()
    assert time.monotonic() - start > 1 and "skipping" in r.stdout


@pytest.mark.parametrize("service", ["", "False"], ids=["unlabelled", "compose-service"])
def test_a_one_off_run_container_of_the_image_is_not_the_stacks_to_watch(host, service):
    old, new, image = host
    # `docker compose run` (com.docker.compose.oneoff=True) keeps the old image while its job runs.
    r, latest, after, calls = image([(old, "", service), (old, "", "True")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert latest == f"d-{new}"
    assert after == [(new, "", service), (old, "", "True")]
    assert "healthy on this host" in r.stdout


def test_a_bare_docker_run_of_the_image_is_not_the_stacks_to_apply_or_watch(host):
    old, new, image = host
    # A session's `docker run` of :latest has no stack.
    r, latest, _, calls = image([(old, "", "", "adhoc"), (old, "")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert latest == f"d-{new}" and "healthy on this host" in r.stdout
    assert asked(calls) == ["stack-up box-c1"]


def test_a_host_running_only_a_one_off_container_of_the_image_has_nothing_to_watch(
    host,
):
    old, new, image = host
    r, latest, _, calls = image([(old, "", "True")], old, new)
    assert r.returncode == 0, r.stdout + r.stderr
    assert latest == f"d-{new}" and "nothing runs" in r.stdout


def test_copied_reads_the_context_paths_a_dockerfile_takes():
    text = b"FROM x\nCOPY . .\nADD https://e/x /x\nCOPY --from=a /a /a\nCOPY ./src/*.py \\\n  pyproject.toml /app/\n"
    assert planner.copied(text) == [".", "src/*.py", "pyproject.toml"]
    assert [planner.stem(s) for s in ("src/*.py", "a/b-*.md", "*.toml", "x")] == [
        "src",
        "a",
        ".",
        "x",
    ]
    assert planner.takes("a/b-9.md", "a/b-*.md") and planner.takes("src/x/y.py", "src/*")
    assert not planner.takes("a/c.md", "a/b-*.md") and not planner.takes("a/b-9/x", "a/b")


def test_go_version_and_workspace_mark_every_go_member(app):
    repo, prev = app
    for pin in (".go-version", "go.work"):
        head = change(repo, {pin: "1\n"})
        p = plan(repo, head, prev)
        assert p["legs"] == ["cli"] and not p["repo_suites"], pin
        prev = head


def crate(name: str) -> str:
    return f'[package]\nname = "{name}"\nversion = "0.1.0"\n'


@pytest.fixture
def rust(tmp_path: Path) -> tuple[Path, str]:
    """A Cargo workspace, a standalone crate, and a Tauri app whose crate shares its name."""
    repo = tmp_path / "rust"
    init(
        repo,
        {
            "engine/Cargo.toml": '[workspace]\nmembers = ["crates/*"]\n',
            "engine/Cargo.lock": "",
            "engine/crates/core/Cargo.toml": crate("core"),
            "engine/crates/core/src/lib.rs": "",
            "cli/Cargo.toml": crate("cli"),
            "cli/Cargo.lock": "",
            "desk/package.json": '{"name": "desk"}',
            "desk/pnpm-lock.yaml": "",
            "desk/src-tauri/Cargo.toml": crate("desk"),
        },
    )
    return repo, commit(repo)


def test_cargo_members_are_workspaces_and_standalone_crates(rust):
    repo, base = rust
    p = plan(repo, base, base)
    assert [(m["name"], m["path"], m["toolchain"]) for m in p["members"]] == [
        ("cli", "cli", "cargo"),
        ("desk", "desk", "pnpm"),
        ("src-tauri", "desk/src-tauri", "cargo"),
        ("engine", "engine", "cargo"),
    ]
    assert {m["deploy"] for m in p["members"]} == {"none"}
    p = plan(repo, change(repo, {"engine/crates/core/src/lib.rs": "//\n"}), base)
    assert p["legs"] == ["engine"]


def test_a_cargo_lock_or_toolchain_marks_the_crates_under_it(rust):
    repo, base = rust
    mid = change(repo, {"cli/Cargo.lock": "#\n"})
    p = plan(repo, mid, base)
    assert p["legs"] == ["cli"] and p["reasons"]["cli"] == ["cli/Cargo.lock"]
    p = plan(repo, change(repo, {"rust-toolchain.toml": "[toolchain]\n"}), mid)
    assert p["legs"] == ["cli", "src-tauri", "engine"] and not p["repo_suites"]
    assert p["reasons"]["engine"] == ["pin rust-toolchain.toml"]


SETTINGS = """rootProject.name = "droid"
includeBuild("build-logic")
includeBuild("tooling")
include(":core:design-system", ":core:data")
include(":apps:notes", ":apps:clock")
// include(":apps:old")
println(rootProject.projectDir)
"""
CONVENTION = "build-logic/convention/src/main/kotlin"
MODULES = ["apps-clock", "apps-notes", "core-data", "core-design-system"]
DROID = [
    "apps-clock",
    "apps-notes",
    "build-logic",
    "core-data",
    "core-design-system",
    "tooling",
]


@pytest.fixture
def droid(tmp_path: Path) -> tuple[Path, str]:
    """A Gradle build shaped like rootstock: two apps over two core modules, build-logic's
    convention plugins (one reading a root input, one adding a dependency), a root input."""
    repo = tmp_path / "droid"
    init(
        repo,
        {
            "settings.gradle.kts": SETTINGS,
            "gradle/libs.versions.toml": "",
            "build-logic/settings.gradle.kts": 'rootProject.name = "logic"\ninclude(":convention")\n',
            "build-logic/convention/build.gradle.kts": "",
            "build-logic/src/x.kt": "",
            f"{CONVENTION}/base.gradle.kts": 'package droid\nval t = rootProject.file("design/tokens.json")\n',
            f"{CONVENTION}/droid.app.gradle.kts": 'plugins { id("droid.base") }\ndependencies { add("implementation", project(":core:data")) }\n',
            "tooling/settings.gradle": "include ':gen'\n",
            "tooling/gen/G.kt": "",
            "design/tokens.json": "{}\n",
            "schema/notes.json": "{}\n",
            "native/CMakeLists.txt": "add_subdirectory(src)\n",
            "native/src/a.cpp": "",
            "core/data/build.gradle.kts": 'android { externalNativeBuild { cmake { path = file("../../native/CMakeLists.txt") } } }\n',
            "core/data/src/D.kt": "",
            "core/design-system/build.gradle.kts": 'dependencies { api(project(":core:data")) }\n',
            "apps/notes/build.gradle.kts": 'val n = "it\'s ${uri("https://x.invalid")}"; val s = file("../../schema") // "design/tokens.json"\ndependencies { implementation(projects.core.designSystem) }\n',
            "apps/notes/src/N.kt": "",
            "apps/clock/build.gradle.kts": 'plugins { id("droid.app") }\n',
        },
    )
    return repo, commit(repo)


def test_gradle_includes_are_members(droid):
    repo, base = droid
    p = plan(repo, base, base)
    assert [(m["name"], m["path"], m["deploy"]) for m in p["members"]] == [
        ("apps-clock", "apps/clock", "none"),
        ("apps-notes", "apps/notes", "none"),
        ("build-logic", "build-logic", "none"),
        ("core-data", "core/data", "none"),
        ("core-design-system", "core/design-system", "none"),
        ("tooling", "tooling", "none"),
    ]
    assert member(p, "core-data")["dependents"] == ["apps-clock", "core-design-system"]
    assert member(p, "core-design-system")["dependents"] == ["apps-notes"]


def test_a_gradle_build_file_tests_every_member_and_no_repo_suite(droid):
    repo, prev = droid
    for path in ("gradle/libs.versions.toml", "build-logic/src/x.kt", "gradlew"):
        head = change(repo, {path: "2\n"})
        p = plan(repo, head, prev)
        assert p["legs"] == DROID, path
        assert p["reasons"]["core-data"] == [f"build {path}"] and not p["repo_suites"]
        prev = head


LIBS = """[versions]
jsoup = "1.0"
[libraries]
tb-jsoup = { module = "org.jsoup:jsoup", version.ref = "jsoup" }
junit = "junit:junit:4.0"
gradle-plugin = "com.android.tools.build:gradle:8.0"
[plugins]
kotlin-android = { id = "org.jetbrains.kotlin.android", version = "2.0" }
"""


def catalogued(repo: Path, extra: dict[str, str] | None = None) -> str:
    """droid with a catalog that notes, clock's convention plugin, design-system's plugin
    block, the root (apply false) and build-logic's own dependencies name."""
    text = (repo / "apps/notes/build.gradle.kts").read_text()
    base = (repo / CONVENTION / "base.gradle.kts").read_text()
    ds = (repo / "core/design-system/build.gradle.kts").read_text()
    files = {
        "gradle/libs.versions.toml": LIBS,
        "build.gradle.kts": "plugins { alias(libs.plugins.kotlin.android) apply false }\n",
        "apps/notes/build.gradle.kts": text + "dependencies { implementation(libs.tb.jsoup) }\n",
        f"{CONVENTION}/base.gradle.kts": base
        + 'dependencies { add("testImplementation", libs.findLibrary("junit").get()) }\n',
        "core/design-system/build.gradle.kts": 'plugins { kotlin("android") }\n' + ds,
        "build-logic/convention/build.gradle.kts": "dependencies { implementation(libs.gradle.plugin) }\n",
    }
    return change(repo, files | (extra or {}))


def recatalog(repo: Path, old: str, new: str) -> str:
    text = (repo / "gradle/libs.versions.toml").read_text()
    assert old in text
    return change(repo, {"gradle/libs.versions.toml": text.replace(old, new)})


@pytest.mark.parametrize(
    ("old", "new", "reasons"),
    [
        ('jsoup = "1.0"', 'jsoup = "1.1"', {"apps-notes": ["catalog libs.tb.jsoup"]}),
        ("junit:4.0", "junit:4.1", {"apps-clock": ["catalog libs.junit"]}),
        (
            'version = "2.0" }',
            'version = "2.1" }',
            {
                "apps-notes": ["uses core-design-system"],
                "core-design-system": ["catalog plugin org.jetbrains.kotlin.android"],
            },
        ),
    ],
    ids=["version-ref", "convention-lookup", "plugin-id"],
)
def test_a_catalog_entry_tests_the_members_naming_it_and_their_users(droid, old, new, reasons):
    repo, _ = droid
    prev = catalogued(repo)
    p = plan(repo, recatalog(repo, old, new), prev)
    assert {k: v for k, v in p["reasons"].items() if v} == reasons
    assert p["legs"] == sorted(reasons) and not p["repo_suites"]


@pytest.mark.parametrize(
    ("extra", "old", "new"),
    [
        # build-logic's own dependency is on every member's build classpath.
        ({}, "gradle:8.0", "gradle:8.1"),
        ({}, "[versions]", '[metadata]\nformat.version = "1.1"\n[versions]'),
        (
            {"apps/clock/build.gradle.kts": 'val n = "junit"\nval j = libs.findLibrary(n)\n'},
            "junit:4.0",
            "junit:4.1",
        ),
        (
            {"build-logic/src/x.kt": 'val j = libs.findLibrary("tb-jsoup")\n'},
            'jsoup = "1.0"',
            'jsoup = "1.1"',
        ),
    ],
    ids=["build-logic", "metadata", "computed-lookup", "binary-plugin"],
)
def test_a_catalog_move_the_plan_cannot_attribute_tests_every_member(droid, extra, old, new):
    repo, _ = droid
    prev = catalogued(repo, extra)
    p = plan(repo, recatalog(repo, old, new), prev)
    assert p["legs"] == DROID
    assert p["reasons"]["core-data"] == ["build gradle/libs.versions.toml"]


def test_a_gradle_file_is_never_an_enclosing_root_projects(droid):
    repo, _ = droid
    prev = change(repo, {"pyproject.toml": '[project]\nname = "droid-py"\n'})
    p = plan(repo, change(repo, {"gradle.properties": "x=1\n"}), prev)
    assert p["legs"] == DROID and "droid-py" not in p["reasons"]


def test_a_gradle_module_change_tests_its_users_transitively(droid):
    repo, base = droid
    mid = change(repo, {"core/data/src/D.kt": "//\n"})
    p = plan(repo, mid, base)
    assert p["legs"] == MODULES
    # Clock's use of it is its convention plugin's.
    assert p["reasons"]["apps-notes"] == p["reasons"]["apps-clock"] == ["uses core-data"]
    p = plan(repo, change(repo, {"apps/notes/src/N.kt": "//\n"}), mid)
    assert p["legs"] == ["apps-notes"]


@pytest.mark.parametrize(
    ("path", "leg"),
    [
        ("core/data/src/test/golden.png", "core-data"),
        ("core/data/src/androidTest/golden.png", "core-data"),
        ("build-logic/convention/src/test/T.kt", "build-logic"),
    ],
)
def test_a_gradle_members_own_tests_test_only_it(droid, path, leg):
    repo, base = droid
    assert plan(repo, change(repo, {path: "2\n"}), base)["legs"] == [leg]


@pytest.mark.parametrize(
    ("path", "reader", "legs"),
    [
        ("schema/notes.json", "apps-notes", ["apps-notes"]),
        ("design/tokens.json", "apps-clock", ["apps-clock"]),
        # A CMakeLists.txt names its whole project, built into core-data for its users.
        ("native/src/a.cpp", "core-data", MODULES),
    ],
)
def test_a_root_input_a_module_or_its_plugin_names_tests_it(droid, path, reader, legs):
    repo, base = droid
    p = plan(repo, change(repo, {path: "{1}\n"}), base)
    assert p["legs"] == legs and p["reasons"][reader] == [f"reads {path}"]
    p = plan(repo, change(repo, delete=(path,)), base)
    assert p["legs"] == legs and p["reasons"][reader] == [f"reads {path}"]


# core-data's test task reads its users' sources by glob; the second glob is anchored nowhere.
WATCHING = """tasks.withType<Test>().configureEach {
    inputs.files(fileTree(rootDir) { include("apps/*/src/main/**/*.kt", "**/*.json", "META-INF/*") })
}
"""


def test_a_glob_a_script_names_tests_its_reader_and_none_of_the_readers_users(droid):
    repo, _ = droid
    script = (repo / "core/data/build.gradle.kts").read_text() + WATCHING
    base = change(repo, {"core/data/build.gradle.kts": script})
    head = change(repo, {"apps/notes/src/main/N.kt": "//\n"})
    p = plan(repo, head, base)
    assert p["legs"] == ["apps-notes", "core-data"]
    assert p["reasons"]["core-data"] == ["reads apps/notes/src/main/N.kt"]
    # Its users are not reached through it, so their passed suites still answer for them.
    assert member(p, "core-data")["dependents"] == []
    assert shipped(p) == []
    assert plan(repo, change(repo, {"apps/notes/src/other/x.json": "{}\n"}), head)["legs"] == ["apps-notes"]


def test_an_included_build_is_a_member_run_from_its_parent(droid):
    repo, base = droid
    p = plan(repo, change(repo, {"tooling/gen/G.kt": "//\n"}), base)
    assert p["legs"] == [*MODULES, "tooling"]
    assert p["reasons"]["core-data"] == ["reads tooling/gen/G.kt"]
    write(repo, {"gradlew": '#!/bin/sh\necho "$@"\n'})
    (repo / "gradlew").chmod(0o755)
    for d, task in (
        ("build-logic", "-p build-logic check"),
        ("core/data", ":core:data:check"),
    ):
        out = run(repo / d, "bash", str(HERE / "gradle.sh"), ".")
        assert out == f"--no-daemon --stacktrace {task}"


def gradle_group(tmp_path, script):
    """group.sh over members a, b, c of one build whose gradlew runs `script`; (exit code, stderr, calls)."""
    repo = tmp_path / "g"
    init(repo, {"settings.gradle": "include ':a', ':b', ':c'\n"})
    log = tmp_path / "calls"
    write(repo, {"gradlew": f'#!/bin/sh\necho "$@" >>{log}\n{script}\n'})
    (repo / "gradlew").chmod(0o755)
    for d in "abc":
        write(repo, {f"{d}/x": ""})
    commit(repo)
    members = [
        {"name": d, "path": d, "toolchain": "gradle", "test": True, "deploy": "none",
         "deploy_now": False, "workers": 2, "waits": []}
        for d in "abc"
    ]  # fmt: skip
    r = subprocess.run(
        ["bash", str(HERE / "group.sh")], cwd=repo,
        env={**ENV, "MEMBERS": json.dumps(members), "HEAD_SHA": "x"},
        capture_output=True, text=True,
    )  # fmt: skip
    return r.returncode, r.stderr, log.read_text().splitlines()


ONE_BUILD = "--no-daemon --stacktrace --console=plain --continue --max-workers=2 :a:check :b:check :c:check"


def test_a_group_runs_gradle_members_in_one_build_and_names_the_failed_one(tmp_path):
    # b's test fails; c's check is skipped for it (no line printed), so c failed too.
    script = (
        "echo '> Task :a:test'; echo '> Task :a:check'; echo '> Task :b:test FAILED';"
        " echo '> Task :c:test UP-TO-DATE'; exit 1"
    )
    code, err, calls = gradle_group(tmp_path, script)
    assert code == 1 and "2 failed: b c" in err and calls == [ONE_BUILD]


def test_a_green_batch_passes_every_member_and_a_red_one_naming_nobody_fails_them_all(
    tmp_path,
):
    code, err, _ = gradle_group(tmp_path, "exit 0")
    assert code == 0, err
    (tmp_path / "x").mkdir()
    code, err, _ = gradle_group(tmp_path / "x", "echo boom; exit 1")
    assert code == 1 and "3 failed: a b c" in err


def test_included_builds_are_named_by_path_and_one_from_outside_is_skipped(tmp_path, capsys):
    repo = tmp_path / "g"
    init(repo, {"a/settings.gradle": "", "a/build-logic/settings.gradle": ""})
    write(repo, {"b/settings.gradle": 'includeBuild("../shared")\n'})
    write(repo, {"b/build-logic/settings.gradle": "", "shared/settings.gradle": ""})
    head = commit(repo)
    names = [m["name"] for m in plan(repo, head, head)["members"]]
    assert names == ["a-build-logic", "b-build-logic"]
    assert "skipping shared" in capsys.readouterr().err


def test_the_root_flake_tests_every_cargo_and_gradle_member(rust, droid):
    cargo = ["cli", "src-tauri", "engine"]
    for (repo, base), legs in ((rust, cargo), (droid, DROID)):
        p = plan(repo, change(repo, {"flake.lock": "{}\n"}), base)
        assert p["legs"] == legs and p["reasons"][legs[0]] == ["flake flake.lock"]


@pytest.mark.parametrize(
    ("path", "text", "error"),
    [
        ("settings.gradle", "include ':a-b', ':a:b'\n", "share a name"),
        (
            "settings.gradle",
            'include(":a")\nproject(":a").projectDir = file("x")\n',
            "projectDir",
        ),
        ("x/Cargo.toml", "name = {{ name }}\n", "x/Cargo.toml is a member"),
    ],
)
def test_a_name_clash_a_moved_project_or_a_broken_crate_is_fatal(tmp_path, path, text, error):
    repo = tmp_path / "g"
    init(repo, {path: text})
    head = commit(repo)
    with pytest.raises(SystemExit, match=error):
        plan(repo, head, head)


def test_declared_reads_test_the_reader_and_never_ship_it(mono):
    repo, base = mono
    p = plan(repo, change(repo, {"packages/a/server_config.json": "{1}\n"}), base)
    assert p["legs"] == ["a", "b"] and shipped(p) == ["a"]
    assert p["reasons"]["b"] == ["reads packages/a/server_config.json"]


def test_a_pnpm_member_declares_reads_in_package_json(app):
    repo, _ = app
    pkg = '{"name": "frontend", "packageManager": "pnpm@10.0.0", "change": {"reads": ["docs/road.json"]}}\n'
    base = change(repo, {"frontend/package.json": pkg, "docs/road.json": "[]\n"})
    p = plan(repo, change(repo, {"docs/road.json": "[1]\n"}), base)
    assert p["legs"] == ["frontend"] and shipped(p) == []
    assert p["reasons"]["frontend"] == ["reads docs/road.json"]


def test_claude_only_commit_selects_nothing_but_hooks_run_repo_suites(mono):
    repo, base = mono
    mid = change(repo, {".claude/settings.json": "{}\n", "docs/x.txt": "d\n", "README.md": "s\n"})
    p = plan(repo, mid, base)
    assert p["legs"] == [] and not p["repo_suites"] and p["reasons"] == {}
    p = plan(repo, change(repo, {".claude/hooks/guard.py": "x = 1\n"}), mid)
    assert p["legs"] == [] and p["reasons"]["repo_suites"] == [".claude/hooks/guard.py"]


def test_library_change_leaves_consumers_alone(mono):
    repo, base = mono
    p = plan(repo, change(repo, {"packages/lib/lib.py": "x = 2\n"}), base)
    assert p["legs"] == ["lib"] and p["libraries"] == ["lib"]
    assert member(p, "lib")["dependents"] == ["a", "b"]
    assert member(p, "a")["dependents"] == []


def test_a_dev_group_edge_is_no_ship_edge(mono, tmp_path):
    """mcp-common's dev group mounts servers that use it: as ship edges, each waited on the other."""
    repo, _ = mono
    write(
        repo,
        {
            "packages/lib/pyproject.toml": project(
                "lib",
                extra='[tool.uv.sources]\na = { workspace = true }\n[dependency-groups]\ndev = ["a"]\n',
            )
        },
    )
    lock(repo, tmp_path / "dist")
    base = commit(repo)
    p = plan(repo, change(repo, {"packages/a/a.py": "x = 2\n"}), base)
    assert p["libraries"] == ["a"] and member(p, "a")["dependents"] == ["lib"]
    assert member(p, "a")["carried_by"] == []
    assert member(p, "lib")["carried_by"] == ["a", "b"]


def test_repo_level_path(mono):
    repo, base = mono
    p = plan(repo, change(repo, {"tools/x.py": "x = 2\n"}), base)
    assert p["legs"] == [] and p["repo_suites"]


def test_unparseable_pyproject_is_skipped_with_a_warning(mono, capsys):
    repo, base = mono
    p = plan(repo, change(repo, {"templates/x/pyproject.toml": "name = {{ name }}\n"}), base)
    assert p["legs"] == [] and p["repo_suites"]
    assert "skipping unparseable templates/x/pyproject.toml" in capsys.readouterr().err


@pytest.mark.parametrize(
    "path",
    ["pyproject.toml", "packages/a/pyproject.toml", "packages/emb/pyproject.toml"],
)
def test_an_unparseable_member_or_workspace_root_is_fatal(mono, path):
    repo, base = mono
    with pytest.raises(SystemExit, match=f"^plan: {path} is a member"):
        plan(repo, change(repo, {path: "name = {{ name }}\n"}), base)


def test_a_workspace_roots_settings_test_every_member_and_ship_none(mono, tmp_path):
    repo, base = mono
    root = ROOT.replace("CLIENTS", "") + "[tool.pytest.ini_options]\nx = 1\n"
    mid = change(repo, {"pyproject.toml": root})
    p = plan(repo, mid, base)
    assert p["legs"] == ["a", "b", "emb", "lib"] and shipped(p) == []
    assert p["reasons"]["a"] == ["pyproject.toml settings moved"]
    assert not p["repo_suites"]
    # The lock does not record default-groups, though every leg's sync installs them.
    root = root.replace(', "clients"', "")
    groups = change(repo, {"pyproject.toml": root})
    p = plan(repo, groups, mid)
    assert p["legs"] == ["a", "b", "emb", "lib"] and shipped(p) == []
    # The rest of tool.uv the lock records, so the export judges it.
    constraint = '[tool.uv]\nconstraint-dependencies = ["dep>=1"]\n'
    write(repo, {"pyproject.toml": root.replace("[tool.uv]\n", constraint)})
    lock(repo, tmp_path / "dist")
    head = commit(repo)
    assert planner.diff(str(repo), groups, head) == ("pyproject.toml", "uv.lock")
    assert plan(repo, head, groups)["legs"] == []


def test_a_root_members_version_bump_tests_only_it(tmp_path):
    """redactyl 5a9747b: the root member's [project] is its own leg's, not its workspace's."""
    repo, dist = tmp_path / "top", tmp_path / "dist"
    wheel(dist, "1.0")
    ws = '[tool.uv.workspace]\nmembers = ["packages/*"]\n'
    init(
        repo,
        {
            "pyproject.toml": project("top", extra=ws),
            "packages/core/pyproject.toml": project("core", "dep"),
        },
    )
    lock(repo, dist)
    base = commit(repo)
    write(repo, {"pyproject.toml": project("top", extra=ws).replace("0.1.0", "0.2.0")})
    lock(repo, dist)
    p = plan(repo, commit(repo), base)
    assert p["legs"] == ["top"] and shipped(p) == []


@pytest.fixture
def rooted(tmp_path: Path) -> Path:
    """Shaped like caspo: the repo root is a uv member beside two others."""
    repo, ok = tmp_path / "caspo", "def test_ok():\n    pass\n"
    init(
        repo,
        {
            "pyproject.toml": project("scripts"),
            "uv.lock": "",
            "tests/test_r.py": ok,
            "scripts/x/tests/test_x.py": ok,
            "backend/pyproject.toml": project("app"),
            "backend/uv.lock": "",
            "backend/tests/test_b.py": ok,
            "frontend/package.json": '{"name": "web"}',
            "frontend/pnpm-lock.yaml": "",
            "frontend/tests/a.ts": "",
            "tools/gen/copier.yaml": "",
            "tools/gen/tests/test_t.py": ok,
            "docs/tests/test_d.py": ok,
        },
    )
    commit(repo)
    return repo


def test_a_root_members_leg_runs_every_tests_dir_no_other_member_or_project_holds(
    rooted,
):
    """caspo: scripts/*/tests sat outside every other member, so no leg ran them."""
    head = run(rooted, "git", "rev-parse", "HEAD")
    paths = [m["path"] for m in plan(rooted, head, head)["members"]]
    assert paths == ["", "backend", "frontend"]
    script = f'. "{HERE}/lib.sh"; repo_tests "$@"; printf "found %s\\n" "${{found[@]}}"'
    out = run(rooted, "bash", "-c", script, "-", str(rooted), *paths).splitlines()
    assert [o[6:] for o in out if o.startswith("found ")] == [
        "scripts/x/tests",
        "tests",
    ]
    assert "tools/gen/tests is inside tools/gen" in out[0]
    # The repo leg leaves them to that member's.
    out = run(rooted, "bash", str(HERE / "repo.sh"), str(rooted), "suites")
    assert "the repo root is the uv member scripts" in out


def test_a_root_members_suite_runs_the_nested_tests_and_fails_with_them(rooted, tmp_path):
    # uv run is this interpreter, which has pytest: what is tested is the suite's choice. The
    # xdist probe fails whatever the interpreter holds: workers print no per-file lines to read.
    shim = tmp_path / "bin" / "uv"
    shim.parent.mkdir()
    shim.write_text(
        '#!/bin/sh\nwhile [ "$1" != python ]; do shift; done\nshift\n'
        '[ "$2" = "import xdist" ] && exit 1\n'
        f'exec "{sys.executable}" "$@"\n'
    )
    shim.chmod(0o755)
    summary = shim.parent / "summary.md"
    env = {**ENV, "PATH": f"{shim.parent}{os.pathsep}{ENV['PATH']}", "GITHUB_STEP_SUMMARY": str(summary)}
    top = os.path.realpath(rooted)

    def suite() -> subprocess.CompletedProcess[str]:
        script = f'. "{HERE}/lib.sh"; suite "$1" "$1" scripts'
        cmd = ["bash", "-c", script, "-", top]
        return subprocess.run(cmd, cwd=top, env=env, capture_output=True, text=True)

    r = suite()
    assert r.returncode == 0, r.stdout + r.stderr
    assert "scripts/x/tests/test_x.py ." in r.stdout and "tests/test_r.py ." in r.stdout
    assert "test_b.py" not in r.stdout and "test_t.py" not in r.stdout
    # The run's summary page carries each pytest run's wall time and its slowest tests.
    page = summary.read_text()
    assert "- pytest scripts/x/tests: " in page and "- pytest tests: " in page
    assert "slowest 30 durations" in page and "test_x" in page and " passed" not in page
    write(rooted, {"scripts/x/tests/test_x.py": "def test_x():\n    assert False\n"})
    r = suite()
    assert r.returncode != 0 and "scripts/x/tests/test_x.py F" in r.stdout


def test_a_scoped_leg_runs_only_its_test_files_in_one_run_and_misses_a_break_elsewhere(rooted, tmp_path):
    """The break the scoped leg cannot reach is main's run's to find: the whole suite reds."""
    shim = tmp_path / "bin" / "uv"
    shim.parent.mkdir()
    shim.write_text(
        '#!/bin/sh\nwhile [ "$1" != python ]; do shift; done\nshift\n'
        '[ "$2" = "import xdist" ] && exit 1\n'
        f'exec "{sys.executable}" "$@"\n'
    )
    shim.chmod(0o755)
    summary = shim.parent / "summary.md"
    write(
        rooted,
        {
            "backend/tests/api/gym/test_gym.py": "def test_gym():\n    pass\n",
            "backend/tests/api/bank/test_bank.py": "def test_bank():\n    assert False\n",
        },
    )
    top = os.path.realpath(rooted)

    def leg(select: str, fast: str = "") -> subprocess.CompletedProcess[str]:
        env = {**ENV, "PATH": f"{shim.parent}{os.pathsep}{ENV['PATH']}", "GITHUB_STEP_SUMMARY": str(summary)}
        script = f'. "{HERE}/lib.sh"; suite "$1" "$1/backend" app'
        return subprocess.run(
            ["bash", "-c", script, "-", top],
            cwd=top,
            env={**env, "CHANGE_TESTS": select, "CHANGE_FAST": fast},
            capture_output=True,
            text=True,
        )

    r = leg("tests/test_b.py tests/api/gym/test_gym.py")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "test_b.py ." in r.stdout and "test_gym.py ." in r.stdout and "test_bank" not in r.stdout
    assert r.stdout.count("passed") == 1  # one pytest run
    assert "- pytest 2 test files: " in summary.read_text()
    r = leg("")
    assert r.returncode != 0 and "test_bank.py F" in r.stdout
    # A check leg no test file names short of the whole suite runs none.
    r = leg("", "true")
    assert r.returncode == 0 and "main's run tests it" in r.stdout and "passed" not in r.stdout


def test_a_pnpm_root_members_repo_leg_runs_no_pytest_without_a_uv_workspace(tmp_path):
    """thoth: tests/e2e is its root pnpm member's, and no root uv workspace exists."""
    repo = tmp_path / "thoth"
    init(
        repo,
        {
            "package.json": '{"name": "thoth"}',
            "pnpm-lock.yaml": "",
            "tests/e2e/smoke.spec.ts": "",
        },
    )
    commit(repo)
    out = run(repo, "bash", str(HERE / "repo.sh"), str(repo), "suites")
    assert "tests lie in the pnpm member thoth" in out


@pytest.mark.parametrize("bases", [(), ("0" * 40,)])
def test_no_base_tests_everything_and_deploys_nothing(mono, bases):
    repo, head = mono
    p = plan(repo, head, *bases)
    assert p["legs"] == ["a", "b", "emb", "lib"] and p["repo_suites"]
    assert shipped(p) == [] and p["libraries"] == [] and p["artefacts"] == []


def test_roll_without_a_base_selects_only_the_roll(mono):
    repo, head = mono
    p = plan(repo, head, roll="a")
    assert p["legs"] == ["a"] and shipped(p) == ["a"] and not p["repo_suites"]


def two_dirs(repo: Path) -> str:
    """Members named apart from their directories, two of which are called `maps`."""
    dirs = {"servers/mail": "mail-mcp", "servers/maps": "maps-mcp", "tools/maps": "maps-cli"}
    write(repo, {f"{d}/pyproject.toml": project(n) for d, n in dirs.items()})
    write(repo, {"pyproject.toml": '[tool.uv.workspace]\nmembers = ["servers/*", "tools/*"]\n'})
    return commit(repo)


@pytest.mark.parametrize(
    "roll, legs",
    [
        ("mail", ["mail-mcp"]),
        ("mail-mcp", ["mail-mcp"]),
        ("maps-cli, mail", ["mail-mcp", "maps-cli"]),
        ("all", ["mail-mcp", "maps-mcp", "maps-cli"]),
    ],
)
def test_a_roll_takes_a_members_name_or_its_directorys(tmp_path, roll, legs):
    init(repo := tmp_path / "repo", {})
    assert plan(repo, two_dirs(repo), roll=roll)["legs"] == legs


@pytest.mark.parametrize(
    "roll, why",
    [("maps", r"'maps' is ambiguous: \['maps-cli', 'maps-mcp'\]"), ("mail,nope", "'nope' names no member")],
)
def test_a_roll_that_names_no_one_member_is_refused(tmp_path, roll, why):
    init(repo := tmp_path / "repo", {})
    with pytest.raises(SystemExit, match=why):
        plan(repo, two_dirs(repo), roll=roll)


@pytest.mark.parametrize("bad", ["deadbeef", "a=deadbeef"])
def test_a_base_that_names_nothing_is_fatal(mono, bad):
    repo, head = mono
    with pytest.raises(SystemExit, match="deadbeef"):
        plan(repo, head, head, bad)


def test_a_base_newer_than_head_never_ships(mono):
    repo, base = mono
    live = change(repo, {"packages/a/a.py": "x = 2\n"})
    p = plan(repo, base, live, roll="b")
    assert p["legs"] == ["a", "b"] and shipped(p) == []


def test_per_member_base_and_roll(mono):
    repo, base = mono
    mid = change(repo, {"packages/a/a.py": "x = 2\n"})
    head = change(repo, {"packages/b/b.py": "x = 2\n"})
    assert plan(repo, head, mid, f"a={base}")["legs"] == ["a", "b"]
    assert plan(repo, head, f"a={head}", f"b={head}")["legs"] == ["emb", "lib"]
    assert plan(repo, head, head, roll="lib")["legs"] == ["lib"]


def no_rollback(repo: Path, live: str, sha: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [
            "bash",
            "-c",
            '. "$1/live.sh"; no_rollback "$2" app "$3" "$4"',
            "x",
            str(HERE),
            str(repo),
            live,
            sha,
        ],
        env=ENV,
        capture_output=True,
        text=True,
    )


def test_no_rollback_guard(tmp_path):
    repo = tmp_path / "r"
    init(repo, {"f": "1\n"})
    old = commit(repo)
    new = commit(repo)
    assert no_rollback(repo, old, new).returncode == 0  # forward deploy
    refused = no_rollback(repo, new, old)  # live is newer: a roll-back
    assert refused.returncode == 1 and "roll it back" in refused.stderr
    gone = "a" * 40  # a scrubbed commit the checkout never held
    rebased = no_rollback(repo, gone, new)
    assert rebased.returncode == 0 and "re-baselining" in rebased.stdout
    shallow = tmp_path / "s"
    run(tmp_path, "git", "clone", "-q", "--depth=1", f"file://{repo}", str(shallow))
    assert no_rollback(shallow, gone, new).returncode == 1  # shallow cannot tell


def run_plan_sh(
    repo: Path, head: str, runs: list[tuple[str, str]], tmp: Path, docker: str = "", gh: str = "", **extra: str
) -> dict:
    """plan.sh on a push to main, its history `runs` (newest first: sha, conclusion) served by a
    stub gh (or the script `gh`), and docker by the script `docker`."""
    bin = tmp / "bin"
    bin.mkdir()
    listing = "".join(f"{i} {sha} push {end}\\n" for i, (sha, end) in enumerate(runs, 100))
    (bin / "gh").write_text(
        f"#!/bin/sh\n{gh}\n"
        if gh
        else f"#!/bin/sh\ncase \"$*\" in *branch=main*) printf '{listing}';; */jobs*) printf 'success\\tplan\\n';; esac\n"
    )
    (bin / "docker").write_text(f"#!/bin/sh\n{docker}\n")
    (bin / "sleep").write_text("#!/bin/sh\n")  # a retried read's pauses
    for f in bin.iterdir():
        f.chmod(0o755)
    out = tmp / "out"
    env = {
        **ENV,
        "PATH": f"{bin}:{os.environ['PATH']}",
        "GITHUB_EVENT_NAME": "push",
        "GITHUB_REF": "refs/heads/main",
        "GITHUB_REPOSITORY": "o/sample-app",
        "GITHUB_OUTPUT": str(out),
        "GITHUB_STEP_SUMMARY": str(tmp / "sum"),
        "CHANGE_REGISTRY": "r",
        **extra,
    }
    subprocess.run(
        [str(HERE / "plan.sh"), str(repo), head],
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    return dict(l.split("=", 1) for l in out.read_text().splitlines() if "=" in l)


def test_a_read_github_did_not_answer_is_asked_again(app, tmp_path):
    repo, base = app
    head = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 2\n"})
    asked = tmp_path / "asked"
    gh = f"""case "$*" in
  *branch=main*) echo >>{asked}
    [ "$(wc -l <{asked})" -gt 1 ] || {{ echo 'Get "https://api.github.com": net/http: TLS handshake timeout' >&2; exit 1; }}
    echo '100 {base} push success';;
esac"""
    assert run_plan_sh(repo, head, [], tmp_path, gh=gh)["base"] == base
    assert len(asked.read_text().splitlines()) == 2


@pytest.mark.parametrize(
    "answer, asks, said",
    [
        ("gh: Resource not accessible by integration (HTTP 403)", 1, "the caller must grant actions: read"),
        ("gh: Server Error (HTTP 502)", 3, "change.yaml runs: gh: Server Error (HTTP 502)"),
    ],
)
def test_a_run_list_github_will_not_give_fails_the_plan(app, tmp_path, answer, asks, said):
    repo, head = app
    asked = tmp_path / "asked"
    gh = f"echo >>{asked}; echo '{answer}' >&2; exit 1"
    with pytest.raises(subprocess.CalledProcessError) as failed:
        run_plan_sh(repo, head, [], tmp_path, gh=gh)
    assert said in failed.value.stderr
    assert len(asked.read_text().splitlines()) == asks


def test_code_from_a_red_run_ships_with_the_next_green_one_though_it_touched_only_tests(app, tmp_path):
    repo, shipped_sha = app
    code = change(repo, {"backend/app.py": "x = 2\n"})  # its run went red, shipped nothing
    tests = change(repo, {"backend/tests/test_x.py": "x = 1\n"})  # green, tests only
    # Whichever leg failed (a repo suite, a build), the red run is no base.
    out = run_plan_sh(repo, tests, [(code, "failure"), (shipped_sha, "success")], tmp_path)
    assert [m["name"] for m in __import__("json").loads(out["deploys"])] == ["sample-app"]
    # Control: had the code run been green, the tests-only push ships nothing.
    (tmp_path / "green").mkdir()
    out = run_plan_sh(repo, tests, [(code, "success")], tmp_path / "green")
    assert out["deploys"] == "[]"


def test_a_server_that_is_also_an_image_ships_both(mono, tmp_path):
    repo, base = mono
    base = change(repo, {"packages/a/Dockerfile": "FROM scratch\n"})
    head = change(repo, {"packages/a/a.py": "x = 2\n"})
    assert member(plan(repo, head, base), "a")["mcp"] is True
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path)
    assert [(d["kind"], d["name"]) for d in json.loads(out["deploys"])] == [("image", "a")]
    assert [(d["kind"], d["name"]) for d in json.loads(out["ships"])] == [("mcp", "a")]


def test_an_excluded_image_with_a_server_config_ships_the_image_and_no_wheel(mono, tmp_path):
    # mcp-servers run 47505317640: redactyl is no uv workspace member, so mcp.sh cannot build it.
    repo, base = mono
    head = change(repo, {"packages/emb/server_config.json": "{}\n", "packages/emb/e.py": "x = 1\n"})
    assert member(plan(repo, head, base), "emb")["mcp"] is False
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path)
    assert [(d["kind"], d["name"]) for d in json.loads(out["deploys"])] == [("image", "emb")]
    assert json.loads(out["ships"]) == []


def live_container(source: str, back: str) -> str:
    """docker for live.sh: one running container of sample-app:latest with these labels."""
    row = "\t".join(
        ["r/radar-hooves/sample-app:latest", "", "running", "c1", "0", "sha256:1", source, "/sample-app", "", "sample-app", back]
    )
    return f'case "$1" in ps) echo c1;; inspect) printf \'%s\\n\' \'{row}\';; esac'


@pytest.mark.parametrize(
    "event, source, back, scoped",
    [
        ("pull_request", "true", "true", True),
        # Production runs an image, whose deploy waits on main's run.
        ("pull_request", "", "", True),
        # Live at landing, and its host would not put a red main back.
        ("pull_request", "true", "", False),
        # main's own run ships, so it tests whole.
        ("push", "true", "true", False),
    ],
)
def test_a_pull_request_tests_whole_only_a_source_run_image_whose_host_keeps_a_red_main(
    sliced, tmp_path, event, source, back, scoped
):
    repo, base = sliced
    head = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 2\n"})
    payload = tmp_path / "event.json"
    payload.write_text(
        json.dumps({"pull_request": {"head": {"sha": head, "repo": {"full_name": "o/sample-app"}}, "base": {"sha": base}}})
    )
    pr = {"GITHUB_EVENT_PATH": str(payload), "GITHUB_REF": "refs/pull/1/merge"} if event == "pull_request" else {}
    out = run_plan_sh(
        repo, head, [(base, "success")], tmp_path, docker=live_container(source, back), GITHUB_EVENT_NAME=event, **pr
    )
    legs = {m["name"]: (m["fast"], m["select"]) for m in json.loads(out["members"])}
    assert legs["sample-app"] == ((True, f"{TAX} tests/test_walk.py") if scoped else (False, ""))
    assert out["base"] == base


def test_a_pull_request_on_a_runner_naming_no_registry_reads_no_live_image(sliced, tmp_path):
    repo, base = sliced
    head = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 2\n"})
    payload = tmp_path / "event.json"
    payload.write_text(
        json.dumps({"pull_request": {"head": {"sha": head, "repo": {"full_name": "o/sample-app"}}, "base": {"sha": base}}})
    )
    out = run_plan_sh(
        repo,
        head,
        [],
        tmp_path,
        docker=live_container("true", "true"),
        GITHUB_EVENT_NAME="pull_request",
        GITHUB_EVENT_PATH=str(payload),
        GITHUB_REF="refs/pull/1/merge",
        CHANGE_REGISTRY="",
    )
    # A runner that serves no image reads no live container, so the source-run label is unseen.
    assert {m["name"]: m["select"] for m in json.loads(out["members"])}["sample-app"] == f"{TAX} tests/test_walk.py"


@pytest.mark.parametrize(
    "job, event, whole",
    [
        ("check sample-app", "workflow_dispatch", True),
        ("test sample-app", "workflow_dispatch", False),
        # A pull request's legs test its merge ref, not the head the API reports: no evidence.
        ("test sample-app", "pull_request", True),
    ],
)
def test_main_tests_a_member_whole_when_its_branch_leg_only_checked(sliced, tmp_path, job, event, whole):
    repo, base = sliced
    head = change(repo, {"backend/src/sample_app/api/tax/__init__.py": "z = 2\n"})
    repo_json = {"full_name": "o/sample-app"}
    runs = json.dumps({"workflow_runs": [{"id": 200, "head_sha": head, "event": event, "head_repository": repo_json, "repository": repo_json}]})
    gh = f"""case "$*" in
  *branch=main*) echo '100 {base} push success';;
  *status=completed*) while [ "$1" != --jq ]; do shift; done; echo '{runs}' | jq -r "$2";;
  *runs/200/jobs*) echo '{job}';;
esac"""
    out = run_plan_sh(repo, head, [], tmp_path, gh=gh)
    assert ("sample-app" in [m["name"] for m in json.loads(out["members"])]) == whole
    # Skipped or not, the image still deploys; it waits on the member's marker only when main tests it.
    assert [(d["name"], d["markers"] == ["passed-sample-app"]) for d in json.loads(out["deploys"])] == [("sample-app", whole)]


@pytest.mark.parametrize(
    "event, ref, whole",
    [("workflow_dispatch", "refs/heads/x", True), ("push", "refs/heads/x", False), ("push", "refs/heads/main", True)],
)
def test_the_landing_gate_tests_whole_and_runs_the_repo_suites_but_ships_nothing(app, tmp_path, event, ref, whole):
    repo, base = app
    head = change(repo, {"frontend/src/x.ts": "2\n", "scripts/x.sh": "true\n"})
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, GITHUB_EVENT_NAME=event, GITHUB_REF=ref)
    members = {m["name"]: m for m in json.loads(out["members"])}
    assert members["frontend"]["test"] and members["frontend"]["fast"] is not whole
    assert out["repo"] == ('["suites"]' if whole else "")
    if ref != "refs/heads/main":
        assert out["ship"] == "false" and json.loads(out["ships"]) == []


def legs_main_tests(repo: Path, base: str, branch: str, head: str, tmp: Path) -> set[str]:
    """The test legs main's run at head plans when main's last green run is at base and a lane's
    branch run at branch went green, `test a` and `test b` among its legs."""
    gh = f"""case "$*" in
  *branch=main*) echo '100 {base} push success';;
  *status=completed*) echo '200 {branch}';;
  *runs/200/jobs*) printf 'test a\\ntest b\\n';;
esac"""
    out = run_plan_sh(repo, head, [], tmp, gh=gh)
    return {m["name"] for k in ("members", "carriers") for m in json.loads(out[k]) if m["test"]}


def test_main_tests_only_what_the_rebase_brought_in_since_the_branch_went_green(mono, tmp_path):
    repo, base = mono
    branch = change(repo, {"packages/a/a.py": "x = 2\n"})  # the lane's branch: green
    run(repo, "git", "reset", "-q", "--hard", base)
    change(repo, {"packages/b/b.py": "x = 2\n"})  # landed on main meanwhile, its run displaced
    head = change(repo, {"packages/a/a.py": "x = 2\n"})  # the branch, rebased and landed
    assert legs_main_tests(repo, base, branch, head, tmp_path) == {"b"}


def test_main_retests_a_branch_green_member_against_a_library_main_moved_under_it(mono, tmp_path):
    repo, base = mono
    branch = change(repo, {"packages/a/a.py": "x = 2\n"})  # green against the old lib
    run(repo, "git", "reset", "-q", "--hard", base)
    lib = change(repo, {"packages/lib/lib.py": "x = 2\n"})  # landed, its run green
    head = change(repo, {"packages/a/a.py": "x = 2\n"})
    assert "a" in legs_main_tests(repo, lib, branch, head, tmp_path)


def test_main_retests_a_branch_green_member_whose_inputs_moved_under_it(mono, tmp_path):
    repo, base = mono
    branch = change(repo, {"packages/a/a.py": "x = 2\n"})
    run(repo, "git", "reset", "-q", "--hard", base)
    change(repo, {".python-version": "3.13\n"})  # every uv member's interpreter moved under the green branch
    head = change(repo, {"packages/a/a.py": "x = 2\n"})
    assert {"a", "b"} <= legs_main_tests(repo, base, branch, head, tmp_path)


def test_a_red_runs_code_is_carried_once_then_fixed_forward(app, tmp_path):
    repo, shipped_sha = app
    first = change(repo, {"backend/app.py": "x = 2\n"})  # red
    second = change(repo, {"backend/tests/test_x.py": "x = 1\n"})  # carried it, red again
    third = change(repo, {"backend/tests/test_x.py": "x = 2\n"})

    def deploys(runs, sub):
        (tmp_path / sub).mkdir()
        out = run_plan_sh(repo, third, runs, tmp_path / sub)
        return [m["name"] for m in json.loads(out["deploys"])]

    # One red run since the green one: the app change is carried and ships.
    assert deploys([(first, "failure"), (shipped_sha, "success")], "one") == ["sample-app"]
    # Two: the app change was carried once and went red again, so it is not carried again.
    assert deploys([(second, "failure"), (first, "failure"), (shipped_sha, "success")], "two") == []
    # A cancelled run tested nothing: it is neither carried nor counted.
    assert deploys(
        [(second, "cancelled"), (first, "failure"), (shipped_sha, "success")],
        "cancelled",
    ) == ["sample-app"]


def test_red_carry_counts_distinct_commits_and_runs_that_tested_something(app, tmp_path):
    repo, shipped_sha = app
    first = change(repo, {"backend/app.py": "x = 2\n"})
    second = change(repo, {"backend/tests/test_x.py": "x = 1\n"})

    def plan(head, runs, sub):
        (tmp_path / sub).mkdir()
        out = run_plan_sh(repo, head, runs, tmp_path / sub)
        return out, [m["name"] for m in json.loads(out["deploys"])]

    # A retry dispatch on the head's own commit is not a second red run: base stays green.
    _, d = plan(
        first,
        [(first, "failure"), (first, "failure"), (shipped_sha, "success")],
        "same",
    )
    assert d == ["sample-app"]
    # Nor is a retry of an earlier commit: still one distinct red commit, still carried.
    _, d = plan(
        second,
        [(first, "failure"), (first, "failure"), (shipped_sha, "success")],
        "retry",
    )
    assert d == ["sample-app"]
    # startup_failure and stale tested nothing: they drop no code.
    for end in ("startup_failure", "stale"):
        _, d = plan(
            second,
            [(second, end), (first, end), (shipped_sha, "success")],
            end,
        )
        assert d == ["sample-app"]
    # No green run in the window: no base, so every member tests and none ships.
    out, d = plan(second, [(second, "failure"), (first, "failure")], "nogreen")
    assert d == []
    assert any(m["test"] for m in json.loads(out["members"]))


def declared(tmp_path: Path, test: str = 'test = "just check"\n') -> tuple[Path, str]:
    repo = tmp_path / "tree"
    init(repo, {".github/change.toml": test, "flake.nix": "{}\n", "hosts/a/x.nix": "1\n"})
    return repo, commit(repo)


def test_a_repo_with_no_manifest_declares_its_test_command(tmp_path):
    repo, base = declared(tmp_path)
    p = plan(repo, base, base)
    assert [(m["name"], m["toolchain"], m["path"], m["deploy"]) for m in p["members"]] == [
        ("tree", "command", "", "none")
    ]
    assert p["libraries"] == [] and p["artefacts"] == [] and not p["repo_suites"]
    assert p["legs"] == []
    for path, text in (
        ("hosts/a/x.nix", "2\n"),
        ("flake.nix", "2\n"),
        (".github/change.toml", 'test = "just check"  # 2\n'),
    ):
        head = change(repo, {path: text})
        assert plan(repo, head, base)["legs"] == ["tree"], path
        base = head
    head = change(repo, {"docs/x.md": "d\n", "README.md": "r\n"})
    assert plan(repo, head, base)["legs"] == []
    assert [m for m in plan(repo, head)["members"] if m["deploy_now"]] == []


def test_a_repo_declaring_nothing_with_no_manifest_plans_no_members(tmp_path):
    repo = tmp_path / "bare"
    init(repo, {"hosts/a/x.nix": "1\n"})
    base = commit(repo)
    assert plan(repo, base, base)["members"] == []


def test_a_declaration_needs_a_test_command(tmp_path):
    repo, base = declared(tmp_path, 'other = "x"\n')
    with pytest.raises(SystemExit, match="needs `test"):
        plan(repo, base, base)


def test_a_declaration_beside_a_manifest_fails_the_plan(mono):
    repo, _ = mono
    head = change(repo, {".github/change.toml": 'test = "x"\n'})
    with pytest.raises(SystemExit, match="no manifest"):
        plan(repo, head, head)


def test_a_member_dir_in_an_unknown_toolchain_declares_its_own_test(mono):
    repo, base = mono
    plug = {
        "plugins/jellyfin/.github/change.toml": 'test = "dotnet test Earworm.Plugin.sln"\n',
        "plugins/jellyfin/Earworm.Plugin.sln": "s\n",
        "plugins/jellyfin/src/P.cs": "c\n",
    }
    base = change(repo, plug)
    row = member(plan(repo, base, base), "plugins-jellyfin")
    assert (row["toolchain"], row["path"], row["deploy"]) == ("command", "plugins/jellyfin", "none")
    head = change(repo, {"plugins/jellyfin/src/P.cs": "d\n"})
    legs = plan(repo, head, base)["legs"]
    assert legs == ["plugins-jellyfin"]
    head2 = change(repo, {"packages/lib/lib.py": "x = 2\n", "README.md": "q\n"})
    assert "plugins-jellyfin" not in plan(repo, head2, head)["legs"]
    head3 = change(repo, {"plugins/jellyfin/.github/change.toml": 'test = "dotnet test -c Release"\n'})
    assert plan(repo, head3, head2)["legs"] == ["plugins-jellyfin"]


def test_a_member_dir_declaration_beside_a_manifest_fails_the_plan(mono):
    repo, _ = mono
    head = change(repo, {"packages/lib/.github/change.toml": 'test = "x"\n'})
    with pytest.raises(SystemExit, match="beside a manifest member"):
        plan(repo, head, head)


def test_a_member_dir_declaration_needs_a_test_command(mono):
    repo, _ = mono
    head = change(repo, {"plugins/x/.github/change.toml": 'other = "x"\n'})
    with pytest.raises(SystemExit, match="needs `test"):
        plan(repo, head, head)


def test_a_declared_test_leg_runs_on_the_labels_it_names(tmp_path):
    repo, base = declared(
        tmp_path,
        'test = "just check"\ntest_on = ["self-hosted", "household", "host-a"]\n',
    )
    row = member(plan(repo, base, base), "tree")
    assert row["test_on"] == ["self-hosted", "household", "host-a"]


def test_a_declared_test_leg_names_no_runner_by_default(tmp_path):
    repo, base = declared(tmp_path)
    assert "test_on" not in member(plan(repo, base, base), "tree")


def test_a_python_member_runs_its_test_leg_on_the_labels_it_names(mono):
    repo, _ = mono
    labels = ["self-hosted", "household", "mimir-test"]
    head = change(
        repo,
        {
            "packages/a/pyproject.toml": project(
                "a", "lib", "dep", extra=f"[tool.change]\ntest_on = {labels!r}\n".replace("'", '"')
            )
        },
    )
    p = plan(repo, head, head)
    assert member(p, "a")["test_on"] == labels
    assert "test_on" not in member(p, "b")


def test_a_python_members_test_on_must_be_a_list_of_labels(mono):
    repo, _ = mono
    head = change(
        repo,
        {"packages/a/pyproject.toml": project("a", "lib", "dep", extra='[tool.change]\ntest_on = "x"\n')},
    )
    with pytest.raises(SystemExit, match="test_on must be a list"):
        plan(repo, head, head)


def test_test_on_must_be_a_list_of_labels(tmp_path):
    repo, base = declared(tmp_path, 'test = "x"\ntest_on = "host-a"\n')
    with pytest.raises(SystemExit, match="test_on must be a list"):
        plan(repo, base, base)


@pytest.fixture
def many(tmp_path: Path) -> tuple[Path, str]:
    """A workspace of nine wheel-publishing members, shaped like api-clients."""
    repo, dist = tmp_path / "many", tmp_path / "dist"
    files = {
        "pyproject.toml": '[tool.uv.workspace]\nmembers = ["m/*"]\n[tool.change]\npublish = "wheels"\n',
        ".python-version": "3.12\n",
    }
    files |= {f"m/m{i}/pyproject.toml": project(f"m{i}") for i in range(1, 10)}
    init(repo, files)
    dist.mkdir()
    lock(repo, dist)
    return repo, commit(repo)


def whole(group: dict) -> list[str]:
    """A group's members tested whole."""
    return [m["name"] for m in group["members"] if not m["fast"]]


def groups_of(out: dict) -> tuple[list[dict], list[dict]]:
    return json.loads(out["groups"]), json.loads(out["members"])


def test_members_past_six_share_six_legs_and_each_still_ships(many, tmp_path):
    repo, base = many
    head = commit(repo)
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, ROLL="all")
    groups, singles = groups_of(out)
    assert singles == [] and len(groups) == 6
    assert [g["name"] for g in groups] == [f"release-group-{i}" for i in range(1, 7)]
    assert all(g["release"] and g["deep"] and not g["gradle"] for g in groups)
    names = sorted(n for g in groups for n in whole(g))
    assert names == [f"m{i}" for i in range(1, 10)]


def test_a_run_that_ships_nothing_groups_on_any_runner(many, tmp_path):
    repo, base = many
    head = commit(repo)
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, ROLL="all", GITHUB_REF="refs/heads/x")
    groups, _ = groups_of(out)
    assert len(groups) == 6 and not any(g["release"] or g["deep"] for g in groups)


def test_a_branch_groups_check_legs_that_name_no_member_passed(many, tmp_path):
    """main's run never takes a check leg's pass for its own test."""
    repo, base = many
    tests = {f"m/m{i}/tests/test_{n}.py": f"from m{i}.core import x\n" if n == "core" else "" for i in range(1, 10) for n in ("core", "other")}
    pkgs = {f"m/m{i}/m{i}/{f}.py": "x = 0\n" if f == "core" else "" for i in range(1, 10) for f in ("__init__", "core")}
    base = change(repo, tests | pkgs)
    head = change(repo, {f"m/m{i}/m{i}/core.py": "x = 1\n" for i in range(1, 10)})
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, GITHUB_REF="refs/heads/x")
    groups, _ = groups_of(out)
    assert len(groups) == 6 and all(g["fast"] and whole(g) == [] for g in groups)
    (tmp_path / "main").mkdir()
    groups, _ = groups_of(run_plan_sh(repo, head, [(base, "success")], tmp_path / "main"))
    assert not any(g["fast"] for g in groups) and len([n for g in groups for n in whole(g)]) == 9


def test_six_members_or_fewer_keep_their_own_legs(many, tmp_path):
    repo, base = many
    head = commit(repo)
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, ROLL="m1,m2,m3", CHANGE_GROUPS="3")
    groups, singles = groups_of(out)
    assert groups == [] and [m["name"] for m in singles] == ["m1", "m2", "m3"]


def test_gradle_members_past_two_share_the_gradle_units(droid, tmp_path):
    repo, base = droid
    head = commit(repo)
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, ROLL="all")
    groups, singles = groups_of(out)
    assert singles == []
    assert [(g["name"], g["gradle"], g["release"]) for g in groups] == [
        ("gradle-group-1", True, False),
        ("gradle-group-2", True, False),
    ]
    assert sorted(n for g in groups for n in whole(g)) == DROID


def test_gradle_members_within_the_gradle_pool_keep_their_own_legs(droid, tmp_path):
    repo, base = droid
    head = commit(repo)
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, ROLL="all", CHANGE_GRADLE_GROUPS="6")
    groups, singles = groups_of(out)
    assert groups == [] and sorted(m["name"] for m in singles) == DROID


def test_a_member_shipping_with_a_library_of_its_run_is_a_carrier(mono, tmp_path):
    repo, base = mono
    both = change(repo, {"packages/lib/lib.py": "x = 2\n", "packages/a/a.py": "x = 2\n"})
    head = change(repo, {"packages/b/b.py": "x = 2\n"})

    def legs(sub, at=head, since=base, **extra):
        (tmp_path / sub).mkdir()
        out = run_plan_sh(repo, at, [(since, "success")], tmp_path / sub, **extra)
        return {k: json.loads(out[k]) for k in ("members", "groups", "carriers", "carrier_groups")}

    # Each waits on lib's marker, so its leg starts once the library legs end, never beside them.
    out = legs("ship")
    assert [(m["name"], m["waits"]) for m in out["carriers"]] == [
        ("a", ["passed-lib"]),
        ("b", ["passed-lib"]),
    ]
    assert out["members"] == out["groups"] == out["carrier_groups"] == []
    # Past the pool's size they share carrier groups, which ship.
    out = legs("grouped", CHANGE_GROUPS="1")
    assert [(g["name"], whole(g), g["release"]) for g in out["carrier_groups"]] == [
        ("carrier-group-1", ["a", "b"], True)
    ]
    assert out["carriers"] == out["groups"] == []
    # A run that ships nothing waits on nothing: both test at once.
    out = legs("unshipped", GITHUB_REF="refs/heads/x")
    assert sorted(m["name"] for m in out["members"]) == ["a", "b"]
    assert out["carriers"] == out["carrier_groups"] == []
    # With lib not in the run, b ships alone and starts at once.
    out = legs("alone", since=both)
    assert [m["name"] for m in out["members"]] == ["b"] and out["carriers"] == []


def test_a_library_keeps_its_own_leg(mono, tmp_path):
    repo, base = mono
    head = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    out = run_plan_sh(
        repo,
        head,
        [(base, "success")],
        tmp_path,
        CHANGE_GROUPS="1",
        GITHUB_REF="refs/heads/x",
    )
    groups, singles = groups_of(out)
    assert json.loads(out["libraries"])[0]["name"] == "lib"
    assert "lib" not in {n for g in groups for n in whole(g)} | {m["name"] for m in singles}


def test_a_shipping_leg_publishes_in_its_own_job_and_a_group_member_in_its_group(mono, tmp_path):
    repo, base = mono
    head = change(repo, {"packages/lib/lib.py": "x = 3\n", "packages/a/a.py": "x = 3\n", "packages/b/b.py": "x = 3\n"})
    (tmp_path / "own").mkdir()
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path / "own")
    ships = {s["name"]: s for s in json.loads(out["ships"])}
    assert (ships["a"]["kind"], ships["a"]["markers"]) == ("mcp", ["passed-a", "passed-lib"])
    assert json.loads(out["lib_ships"]) == []
    (tmp_path / "grouped").mkdir()
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path / "grouped", CHANGE_GROUPS="1")
    assert "a" not in {s["name"] for s in json.loads(out["ships"])}
    (tmp_path / "branch").mkdir()
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path / "branch", GITHUB_REF="refs/heads/x")
    assert json.loads(out["ships"]) == []


def test_a_dependant_publishes_only_after_its_library_is_published(mono, tmp_path):
    repo, _ = mono
    base = change(repo, {"pyproject.toml": ROOT.replace("CLIENTS", "") + '[tool.change]\npublish = "wheels"\n'})
    head = change(
        repo,
        {"packages/lib/lib.py": "x = 4\n", "packages/a/a.py": "x = 4\n", "packages/b/b.py": "x = 4\n"},
    )
    (tmp_path / "own").mkdir()
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path / "own")
    # The library publishes in its own job; the carriers' publish waits for it.
    assert [(s["kind"], s["name"], s["markers"]) for s in json.loads(out["lib_ships"])] == [
        ("wheel", "lib", ["passed-lib"])
    ]
    ships = {s["name"]: s["markers"] for s in json.loads(out["ships"])}
    assert ships == {
        "a": ["passed-a", "passed-lib", "published-lib"],
        "b": ["passed-b", "passed-lib", "published-lib"],
    }
    # A group's members publish in the group's leg, which waits for the same marker.
    (tmp_path / "grouped").mkdir()
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path / "grouped", CHANGE_GROUPS="1")
    members = [m for g in json.loads(out["carrier_groups"]) for m in g["members"]]
    assert sorted((m["name"], m["pwaits"]) for m in members) == [("a", ["published-lib"]), ("b", ["published-lib"])]
    assert json.loads(out["ships"]) == []


@pytest.mark.parametrize("pin, ok", [('["lib"]', True), ('["a"]', False), ('"lib"', False)])
def test_a_pin_names_wheel_members(mono, pin, ok):
    repo, _ = mono
    head = change(repo, {"pyproject.toml": ROOT.replace("CLIENTS", "") + f'[tool.change]\npublish = "wheels"\npin = {pin}\n'})
    if ok:
        assert plan(repo, head, head)
    else:
        with pytest.raises(SystemExit, match="pin must name wheel members"):
            plan(repo, head, head)


def test_a_pinned_member_ships_when_its_pin_inputs_move(mono, tmp_path):
    repo, _ = mono
    wheels = ROOT.replace("CLIENTS", "") + '[tool.change]\npublish = "wheels"\n'
    base = change(repo, {"pyproject.toml": wheels}, delete=("packages/b/server_config.json",))
    pinned = change(repo, {"pyproject.toml": wheels + 'pin = ["b"]\n'})
    sibling = change(repo, {"packages/lib/lib.py": "x = 5\n"})
    other = change(repo, {"packages/a/a.py": "x = 5\n"})
    for n, (b, h, shipped) in enumerate([(base, pinned, {"b"}), (pinned, sibling, {"b"}), (sibling, other, {"a"})]):
        (tmp_path / str(n)).mkdir()
        out = run_plan_sh(repo, h, [(b, "success")], tmp_path / str(n))
        names = {s["name"] for s in json.loads(out["ships"])} | {s["name"] for s in json.loads(out["lib_ships"])}
        assert names == shipped | ({"lib"} if h == sibling else set())


GH_STUB = """#!/bin/sh
# gh api --paginate <path> --jq <expr>: serves the jobs of the attempt asked for, `all` or `latest`.
case "$*" in *filter=latest*) f=latest;; *) f=all;; esac
while [ "$1" != --jq ]; do shift; done
jq -c "$2" "$JOBS/$f.json"
"""


def job(name, conclusion, passed=True, attempt=1):
    steps = [{"name": "passed", "conclusion": "success" if passed else None}]
    return {"name": f"change / {name}", "status": "completed", "conclusion": conclusion, "steps": steps}


def wait(tmp_path, jobs_all, jobs_latest, marker):
    (tmp_path / "bin").mkdir()
    (tmp_path / "bin" / "gh").write_text(GH_STUB)
    (tmp_path / "bin" / "gh").chmod(0o755)
    for name, jobs in (("all", jobs_all), ("latest", jobs_latest)):
        (tmp_path / f"{name}.json").write_text(json.dumps({"jobs": jobs}))
    return subprocess.run(
        [str(HERE / "wait.sh"), ".", marker],
        env={
            **ENV,
            "PATH": f"{tmp_path / 'bin'}:{os.environ['PATH']}",
            "JOBS": str(tmp_path),
            "GITHUB_REPOSITORY": "o/r",
            "GITHUB_RUN_ID": "1",
            "GH_TOKEN": "t",
        },
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_a_wait_reads_only_the_latest_execution_of_a_leg(tmp_path):
    first = job("test a", "success")
    rerun = job("test a", "failure", passed=False, attempt=2)
    r = wait(tmp_path, [first, rerun], [rerun], "passed-a")
    assert r.returncode != 0 and "finished its leg without passing" in r.stderr + r.stdout


def test_a_wait_passes_on_the_latest_pass_and_on_a_published_library(tmp_path):
    ok = job("test a", "success")
    assert wait(tmp_path / "t", [ok], [ok], "passed-a").returncode == 0 if (tmp_path / "t").mkdir() is None else False
    pub = job("publish lib", "success", passed=False)
    (tmp_path / "p").mkdir()
    assert wait(tmp_path / "p", [pub], [pub], "published-lib").returncode == 0
    bad = job("publish lib", "failure", passed=False)
    (tmp_path / "q").mkdir()
    assert wait(tmp_path / "q", [bad], [bad], "published-lib").returncode != 0


@pytest.fixture
def server(tmp_path: Path) -> tuple[Path, str]:
    """A root MCP server with a root Dockerfile, as browser-driver is."""
    repo, dist = tmp_path / "srv", tmp_path / "dist"
    wheel(dist, "1.0")
    init(
        repo,
        {
            "Dockerfile": "FROM scratch\nCOPY src /s\n",
            "server_config.json": "{}\n",
            "pyproject.toml": project("srv", "dep", extra='[tool.change]\nimage = "srv-mcp"\n'),
            "src/app.py": "x = 1\n",
        },
    )
    lock(repo, dist)
    return repo, commit(repo)


def test_a_root_mcp_server_ships_its_wheel_and_builds_its_root_image(server):
    repo, base = server
    p = plan(repo, change(repo, {"src/app.py": "x = 2\n"}), base)
    assert member(p, "srv")["deploy"] == "mcp" and shipped(p) == ["srv"]
    assert p["artefacts"][0]["image"] == "srv-mcp" and p["artefacts"][0]["build"]


def test_a_root_mcp_server_builds_its_image_on_a_first_run(server):
    repo, head = server
    assert plan(repo, head)["artefacts"][0]["build"]


def test_a_scoped_leg_never_applies_the_whole_suite_coverage_floor_the_full_run_does(rooted, tmp_path):
    """A floor in the repo's addopts judges the whole suite: main's run, not a leg that ran a few files."""
    shim = tmp_path / "bin" / "uv"
    shim.parent.mkdir()
    shim.write_text(
        '#!/bin/sh\nwhile [ "$1" != python ]; do shift; done\nshift\n'
        '[ "$2" = "import xdist" ] && exit 1\n[ "$2" = "import pytest_cov" ] && exit 0\n'
        f'exec "{sys.executable}" "$@"\n'
    )
    shim.chmod(0o755)
    top = os.path.realpath(rooted)
    write(
        rooted,
        {
            # Stands in for pytest-cov, whose floor fails any run that reaches under 100%.
            "backend/conftest.py": (
                "def pytest_addoption(parser):\n"
                "    parser.addoption('--cov-fail-under', type=float, default=0)\n\n\n"
                "def pytest_sessionfinish(session, exitstatus):\n"
                "    floor = session.config.getoption('--cov-fail-under')\n"
                "    if floor and exitstatus == 0:\n"
                "        print(f'Required test coverage of {floor:g}% not reached')\n"
                "        session.exitstatus = 1\n"
            ),
            "backend/tests/test_mod.py": "def test_mod():\n    pass\n",
        },
    )
    addopts = "-p no:cov --cov-fail-under=100"

    def leg(select: str) -> subprocess.CompletedProcess[str]:
        env = {**ENV, "PATH": f"{shim.parent}{os.pathsep}{ENV['PATH']}", "PYTEST_ADDOPTS": addopts}
        env["CHANGE_TESTS"] = select
        script = f'. "{HERE}/lib.sh"; suite "$1" "$1/backend" app'
        return subprocess.run(["bash", "-c", script, "-", top], cwd=top, env=env, capture_output=True, text=True)

    r = leg("tests/test_mod.py")
    assert r.returncode == 0 and "1 passed" in r.stdout, r.stdout + r.stderr
    r = leg("")
    assert r.returncode != 0 and "Required test coverage of 100% not reached" in r.stdout, r.stdout + r.stderr


CTX_DOCKERFILE = (
    "FROM scratch\n"
    "RUN --mount=type=bind,source=packages/lib,target=/lib true\n"
    "COPY .python-version pyproject.toml uv.lock /app/\n"
    "COPY scripts/shared.sh /app/\n"
)


@pytest.fixture
def ctx(tmp_path: Path) -> tuple[Path, Path, str]:
    """Image members whose Dockerfile builds a sibling library from source: srv with a
    repo-root context, plain with the same Dockerfile and no context."""
    repo, dist = tmp_path / "ctx", tmp_path / "dist"
    for name in ("dep", "dep2", "dep3"):
        wheel(dist, "1.0", name)
    init(
        repo,
        {
            "pyproject.toml": '[tool.uv.workspace]\nmembers = ["packages/*"]\n',
            ".python-version": "3.12\n",
            "scripts/shared.sh": "true\n",
            "packages/lib/pyproject.toml": project("lib", "dep3"),
            "packages/lib/lib/x.py": "x = 1\n",
            "packages/lib/tests/test_x.py": "x = 1\n",
            "packages/srv/pyproject.toml": project("srv", "dep", extra='[tool.change]\ncontext = "."\n'),
            "packages/srv/Dockerfile": CTX_DOCKERFILE,
            "packages/srv/srv.py": "x = 1\n",
            "packages/plain/pyproject.toml": project("plain", "dep"),
            "packages/plain/Dockerfile": CTX_DOCKERFILE,
            "packages/plain/plain.py": "x = 1\n",
            "packages/oth/pyproject.toml": project("oth", "dep2"),
            "packages/oth/oth.py": "x = 1\n",
        },
    )
    lock(repo, dist)
    return repo, dist, commit(repo)


def test_an_image_builds_the_library_its_context_mounts_and_waits_for_its_tests(ctx):
    repo, _, base = ctx
    p = plan(repo, change(repo, {"packages/lib/lib/x.py": "x = 2\n"}), base)
    assert shipped(p) == ["srv"]
    assert p["reasons"]["srv"] == ["image takes packages/lib/lib/x.py"]
    assert member(p, "lib")["carried_by"] == ["srv"]
    assert not member(p, "srv")["test"]


def test_a_tests_only_change_to_the_library_an_image_mounts_ships_nothing(ctx):
    repo, _, base = ctx
    p = plan(repo, change(repo, {"packages/lib/tests/test_x.py": "x = 2\n"}), base)
    assert shipped(p) == []


def test_a_lock_change_that_leaves_the_images_export_unmoved_does_not_ship_it(ctx):
    repo, dist, base = ctx
    head = bump(repo, dist, "dep2")
    p = plan(repo, head, base)
    assert member(p, "oth")["test"] and "srv" not in shipped(p)


def excluded_image(repo: Path, dist: Path, extra: str = "") -> str:
    """ctx plus img, a workspace-excluded image that syncs the repo's lock from a mount."""
    wheel(dist, "1.0", "gdep")
    write(
        repo,
        {
            "pyproject.toml": '[tool.uv.workspace]\nmembers = ["packages/*"]\nexclude = ["packages/img"]\n[dependency-groups]\nimg = ["gdep"]\n',
            "packages/img/pyproject.toml": project("img", extra='[tool.change]\ncontext = "."\n' + extra),
            "packages/img/Dockerfile": "FROM scratch\nRUN --mount=type=bind,source=.,target=/src uv sync --frozen\n",
        },
    )
    lock(repo, dist)
    return commit(repo)


def test_a_lock_change_ships_an_excluded_image_that_takes_the_lock_and_names_no_group(ctx):
    repo, dist, _ = ctx
    base = excluded_image(repo, dist)
    p = plan(repo, bump(repo, dist, "gdep"), base)
    assert p["reasons"]["img"] == ["image takes uv.lock; no [tool.change] group says what it installs"]
    assert "img" in shipped(p) and not member(p, "img")["test"]


def test_an_excluded_images_group_says_which_lock_changes_ship_it(ctx):
    repo, dist, _ = ctx
    base = excluded_image(repo, dist, 'group = "img"\n')
    moved = bump(repo, dist, "gdep")
    p = plan(repo, moved, base)
    assert "img" in shipped(p) and p["reasons"]["img"] == ["lock: group img moved"]
    assert "img" not in shipped(plan(repo, bump(repo, dist, "dep2"), moved))


def test_a_held_librarys_lock_move_does_not_ship_the_image_through_its_context(ctx):
    repo, dist, base = ctx
    p = plan(repo, bump(repo, dist, "dep3"), base)
    assert p["reasons"]["lib"] == ["lock: runtime set moved"] and member(p, "lib")["test"]
    assert "srv" not in shipped(p)


def test_a_root_pyproject_setting_does_not_ship_an_image_through_its_context(ctx):
    repo, _, base = ctx
    root = (repo / "pyproject.toml").read_text()
    p = plan(repo, change(repo, {"pyproject.toml": root + "[tool.pytest.ini_options]\naddopts = '-q'\n"}), base)
    assert shipped(p) == []


def test_an_image_with_no_context_is_not_shipped_by_a_sibling_change(ctx):
    repo, _, base = ctx
    p = plan(repo, change(repo, {"packages/lib/lib/x.py": "x = 2\n"}), base)
    assert "plain" not in shipped(p) and "plain" not in member(p, "lib")["carried_by"]


def test_an_unowned_path_an_images_dockerfile_copies_ships_it(ctx):
    repo, _, base = ctx
    p = plan(repo, change(repo, {"scripts/shared.sh": "false\n"}), base)
    assert shipped(p) == ["srv"] and "image takes scripts/shared.sh" in p["reasons"]["srv"]


def test_a_pnpm_members_own_test_on_reaches_its_row(app):
    repo, _ = app
    own = ["self-hosted", "household", "mine"]
    pkg = {"name": "frontend", "packageManager": "pnpm@10.0.0", "change": {"test_on": own}}
    base = change(repo, {"frontend/package.json": json.dumps(pkg)})
    head = change(repo, {"frontend/src/a.ts": "1\n"})
    assert member(plan(repo, head, base), "frontend")["test_on"] == own


@pytest.mark.parametrize(
    "path, frontend", [("frontend/src/a.ts", True), ("backend/app.py", False)]
)
def test_a_carried_layout_check_adds_no_leg_or_job(app, tmp_path, path, frontend):
    repo, _ = app
    base = change(repo, {"frontend/scripts/check-layout-gate.mjs": "1\n"})
    head = change(repo, {path: "x = 2\n"})
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path)
    assert ("frontend" in [m["name"] for m in json.loads(out["members"])]) is frontend
    assert "layouts" not in out


def precommit_reused(repo: Path, head: str, base: str, tmp: Path, sha: str, event: str = "workflow_dispatch", jobs: str = "precommit", **extra: str) -> str:
    """plan.sh's `precommit_reused` for a run at head when one run of the repo's own code, at
    sha, ran `event` and its jobs that passed were `jobs`."""
    repo_json = {"full_name": "o/sample-app"}
    runs = json.dumps({"workflow_runs": [{"id": 200, "head_sha": sha, "event": event, "head_repository": repo_json, "repository": repo_json}]})
    gh = f"""case "$*" in
  *branch=main*) echo '100 {base} push success';;
  *status=completed*) while [ "$1" != --jq ]; do shift; done; echo '{runs}' | jq -r "$2";;
  *runs/200/jobs*) printf '{jobs}\\n';;
esac"""
    return run_plan_sh(repo, head, [], tmp, gh=gh, **extra)["precommit_reused"]


def test_main_skips_its_precommit_job_a_green_run_passed_on_this_very_tree(app, tmp_path):
    repo, base = app
    head = change(repo, {"config/x.yaml": "a: 2\n"})
    assert precommit_reused(repo, head, base, tmp_path, head) == "true"
    # A rebased branch run holds the same tree under another commit.
    run(repo, "git", "commit", "-q", "--allow-empty", "-m", "rebased")
    rebased = run(repo, "git", "rev-parse", "HEAD").strip()
    (tmp_path / "rebased").mkdir()
    assert precommit_reused(repo, rebased, base, tmp_path / "rebased", head) == "true"


@pytest.mark.parametrize(
    "case, event, jobs, extra",
    [
        ("the tree moved", "workflow_dispatch", "precommit", {}),
        ("the earlier run's hooks were red or never ran", "workflow_dispatch", "test sample-app", {}),
        ("a pull request's run checked its merge ref", "pull_request", "precommit", {}),
        ("a dispatch on main checks every file, the earlier run only its range", "workflow_dispatch", "precommit", {"GITHUB_EVENT_NAME": "workflow_dispatch"}),
        ("a roll re-runs what it names", "workflow_dispatch", "precommit", {"ROLL": "all"}),
    ],
)
def test_main_runs_its_precommit_job_when_the_earlier_one_does_not_cover_this_tree(app, tmp_path, case, event, jobs, extra):
    repo, base = app
    earlier = change(repo, {"config/x.yaml": "a: 2\n"})
    head = earlier if case != "the tree moved" else change(repo, {"config/x.yaml": "a: 3\n"})
    assert precommit_reused(repo, head, base, tmp_path, earlier, event=event, jobs=jobs, **extra) == "false"


def test_a_branch_run_skips_its_precommit_job_on_a_tree_the_gate_passed(app, tmp_path):
    repo, base = app
    head = change(repo, {"config/x.yaml": "a: 2\n"})
    extra = {"GITHUB_REF": "refs/heads/x", "GITHUB_EVENT_NAME": "workflow_dispatch"}
    assert precommit_reused(repo, head, base, tmp_path, head, **extra) == "true"


def reuse(repo: Path, tmp: Path, sha: str, jobs: str, event: str = "workflow_dispatch", label: str = "Render it") -> str:
    """reuse.sh in repo at HEAD: `true` when the run at sha, of `event`, passed `jobs`."""
    bin = tmp / "bin"
    bin.mkdir(parents=True)
    repo_json = {"full_name": "o/sample-app"}
    runs = json.dumps({"workflow_runs": [{"id": 200, "head_sha": sha, "event": event, "head_repository": repo_json, "repository": repo_json}]})
    (bin / "gh").write_text(
        f"""#!/bin/sh
case "$*" in
  *workflows/factory-selftest.yaml/runs*status=completed*) while [ "$1" != --jq ]; do shift; done; echo '{runs}' | jq -r "$2";;
  *runs/200/jobs*) printf '{jobs}\\n';;
esac
"""
    )
    (bin / "gh").chmod(0o755)
    out = tmp / "out"
    subprocess.run(
        [str(HERE / "reuse.sh"), "factory-selftest.yaml", label],
        cwd=repo,
        env={**ENV, "PATH": f"{bin}:{os.environ['PATH']}", "GITHUB_REPOSITORY": "o/sample-app", "GITHUB_OUTPUT": str(out)},
        check=True,
        capture_output=True,
        text=True,
    )
    return dict(l.split("=", 1) for l in out.read_text().splitlines())["reused"]


def test_the_factory_self_test_is_not_run_again_on_a_tree_a_green_run_passed(app, tmp_path):
    repo, _ = app
    head = change(repo, {"config/x.yaml": "a: 2\n"})
    assert reuse(repo, tmp_path, head, "Render it") == "true"
    # Refused: red or absent job, a pull request's run, a tree that moved since.
    for i, (sha, jobs, event) in enumerate([(head, "other", "push"), (head, "Render it", "pull_request")]):
        assert reuse(repo, tmp_path / f"n{i}", sha, jobs, event) == "false"
    change(repo, {"config/x.yaml": "a: 3\n"})
    assert reuse(repo, tmp_path / "moved", head, "Render it") == "false"


def with_root_tests(repo: Path) -> str:
    return change(repo, {"tests/test_contract.py": "x = 1\n"})


@pytest.mark.parametrize(
    "event, ref, swept",
    [
        ("push", "refs/heads/main", True),
        ("workflow_dispatch", "refs/heads/x", False),
        ("pull_request", "refs/pull/1/merge", False),
    ],
)
def test_only_a_run_that_ships_sweeps(mono, tmp_path, event, ref, swept):
    repo, _ = mono
    base = with_root_tests(repo)
    head = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    body = tmp_path / "event.json"
    body.write_text(json.dumps({"pull_request": {"head": {"sha": head, "repo": {"full_name": "o/sample-app"}}, "base": {"sha": base}}}))
    out = run_plan_sh(
        repo, head, [(base, "success")], tmp_path, GITHUB_EVENT_NAME=event, GITHUB_REF=ref, GITHUB_EVENT_PATH=str(body)
    )
    assert [m["name"] for m in json.loads(out["libraries"])] == ["lib"]
    assert [m["name"] for m in json.loads(out["sweeps"])] == (["lib"] if swept else [])


@pytest.mark.parametrize(
    "moved, tests_dir, check",
    [
        ((), True, ["a", "b"]),
        (("packages/a/a.py",), True, ["b"]),  # a has its own leg
        (("tools/x.py", "packages/a/a.py", "packages/b/b.py"), True, None),
        (("mypy.ini",), True, None),  # repo typecheck does every member
        ((), False, ["a", "b"]),
    ],
)
def test_a_sweep_does_only_what_no_other_leg_does(mono, tmp_path, moved, tests_dir, check):
    repo, base = mono
    if tests_dir:
        base = with_root_tests(repo)
    head = change(repo, {p: "x = 2\n" for p in ("packages/lib/lib.py", *moved)})
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path)
    want = [] if check is None else [{"name": "lib", "path": "packages/lib", "check": check, "contract": ""}]
    assert json.loads(out["sweeps"]) == want


def pulled(tmp: Path, base: str, head: str) -> dict:
    """run_plan_sh's extras for a pull request of head onto base."""
    body = tmp / "event.json"
    body.write_text(json.dumps({"pull_request": {"head": {"sha": head, "repo": {"full_name": "o/sample-app"}}, "base": {"sha": base}}}))
    return {"GITHUB_EVENT_NAME": "pull_request", "GITHUB_REF": "refs/pull/1/merge", "GITHUB_EVENT_PATH": str(body)}


@pytest.mark.parametrize(
    "event, ref",
    [("push", "refs/heads/main"), ("workflow_dispatch", "refs/heads/x"), ("pull_request", "")],
    ids=["main", "landing", "pull-request"],
)
def test_a_changed_library_makes_the_repo_suites_due_over_its_dependents(mono, tmp_path, event, ref):
    repo, _ = mono
    base = with_root_tests(repo)
    head = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    extra = pulled(tmp_path, base, head) if event == "pull_request" else {"GITHUB_EVENT_NAME": event, "GITHUB_REF": ref}
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path, **extra)
    assert (out["repo"], out["changed"]) == ('["suites"]', "a,b,lib")


@pytest.mark.parametrize(
    "dep, pin, expected",
    [("ldep", True, ('["suites"]', "a,b,lib")), ("ldep", False, ('["suites"]', "a,b,lib")), ("dep", False, ("", "a"))],
    ids=["library-manifest-and-lock", "lock-reaches-library", "lock-reaches-only-member"],
)
def test_a_pull_request_lock_change_runs_repo_suites_only_when_it_reaches_a_library(mono, tmp_path, dep, pin, expected):
    repo, _ = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "ldep")
    write(repo, {"packages/lib/pyproject.toml": project("lib", "ldep>=1")})
    lock(repo, dist)
    base = with_root_tests(repo)
    if pin:
        write(repo, {"packages/lib/pyproject.toml": project("lib", "ldep>=2")})
    head = bump(repo, dist, dep)
    paths = ("packages/lib/pyproject.toml", "uv.lock") if pin else ("uv.lock",)
    assert planner.diff(str(repo), base, head) == paths
    out = run_plan_sh(repo, head, [], tmp_path, **pulled(tmp_path, base, head))
    assert (out["repo"], out["changed"]) == expected


def test_a_library_a_red_run_published_keeps_the_repo_suites_due(mono, tmp_path):
    repo, _ = mono
    write(repo, {"pyproject.toml": ROOT.replace("CLIENTS", "") + '[tool.change]\npublish = "wheels"\n'})
    base = with_root_tests(repo)
    code = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    jobs = [published("lib"), ("repo suites", "failure", [])]
    out = jobs_plan(repo, base, change(repo, {"docs/x.md": "x\n"}), tmp_path, (code, jobs), red=True)
    assert (out["repo"], out["changed"]) == ('["suites"]', "a,b,lib")


def test_a_root_uv_member_leaves_a_librarys_contract_to_its_sweep(mono, tmp_path):
    repo, _ = mono
    write(repo, {"pyproject.toml": project("root") + ROOT.replace("CLIENTS", "")})
    lock(repo, tmp_path / "dist")
    base = with_root_tests(repo)
    head = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    out = run_plan_sh(repo, head, [(base, "success")], tmp_path)
    assert (out["repo"], out["changed"]) == ("", "lib")
    assert [(m["check"], m["contract"]) for m in json.loads(out["sweeps"])] == [(["a", "b"], "lib,a,b")]


@pytest.mark.parametrize(
    "suites_end, typecheck_end, moved, legs",
    [
        ("success", "success", False, []),
        ("success", "failure", False, ["typecheck"]),
        ("failure", "success", False, ["suites"]),
        ("success", "success", True, ["suites", "typecheck"]),
    ],
)
def test_main_does_not_repeat_a_repo_leg_passed_on_this_very_tree(mono, tmp_path, suites_end, typecheck_end, moved, legs):
    repo, base = mono
    branch = head = change(repo, {"mypy.ini": "[mypy]\n", "tools/x.py": "x = 2\n"})
    if moved:
        head = change(repo, {"README.md": "moved\n"})
    jobs = [("repo suites", suites_end, []), ("repo typecheck", typecheck_end, [])]
    out = jobs_plan(repo, base, head, tmp_path, (branch, jobs))
    assert json.loads(out["repo"] or "[]") == legs
    reasons = json.loads(out["plan"])["reasons"]
    for leg, key in (("suites", "repo_suites"), ("typecheck", "typecheck_all")):
        assert ("passed run 200" in reasons[key][0]) is (leg not in legs)


@pytest.mark.parametrize(
    "red, check, contract",
    [("", ["a", "b"], "lib,a"), ("mypy", ["b"], ""), ("contract", [], "a"), ("", [], "")],
)
def test_a_sweep_type_checks_its_args_and_runs_the_contract_suite_for_those_named(mono, tmp_path, red, check, contract):
    repo, _ = mono
    write(repo, {"mypy.ini": "[mypy]\n"})
    with_root_tests(repo)
    top = os.path.realpath(repo)
    meta = {"workspace_root": top, "members": [{"name": n, "path": f"{top}/packages/{n}"} for n in ("lib", "a", "b")]}
    log = tmp_path / "log"
    shim = tmp_path / "bin" / "uv"
    shim.parent.mkdir()
    shim.write_text(f"""#!/bin/sh
case "$*" in
  "workspace metadata"*) echo '{json.dumps(meta)}';;
  sync*) mkdir -p .venv; echo sync >>"{log}";;
  *"import xdist"*) exit 1;;
  *"-m pytest"*) echo "pytest $CHANGED_MEMBERS" >>"{log}"; [ "$RED" != contract ];;
  *mypy*) for a; do :; done; echo "mypy $a" >>"{log}"; [ "$RED" != mypy ];;
esac
""")
    shim.chmod(0o755)
    env = {
        **ENV,
        "PATH": f"{shim.parent}{os.pathsep}{ENV['PATH']}",
        "HOME": str(tmp_path),
        "GITHUB_STEP_SUMMARY": str(tmp_path / "sum"),
        "RED": red,
        "CHANGE_CONTRACT": contract,
    }
    r = subprocess.run(
        [str(HERE / "library.sh"), "packages/lib", *check], cwd=repo, env=env, capture_output=True, text=True
    )
    assert (r.returncode != 0) == bool(red), r.stdout + r.stderr
    ran = sorted(log.read_text().splitlines())
    assert "sync" in ran
    assert [l for l in ran if l.startswith("mypy")] == [f"mypy packages/{n}" for n in check]
    assert [l for l in ran if l.startswith("pytest")] == ([f"pytest {contract}"] if contract else [])


@pytest.mark.parametrize("red", [True, False])
@pytest.mark.parametrize("toolchain", ["uv", "pnpm"])
def test_a_leg_runs_its_tests_only_once_the_type_check_passes(tmp_path, toolchain, red):
    repo = tmp_path / "r"
    init(repo, {
        "uv.lock": "", "mypy.ini": "[mypy]\n", "tests/test_x.py": "",
        "pnpm-lock.yaml": "", "package.json": '{"name": "m", "packageManager": "pnpm@1.0.0"}',
    })  # fmt: skip
    commit(repo)
    top = os.path.realpath(repo)
    meta = {"workspace_root": top, "members": [{"name": "m", "path": top}]}
    log = tmp_path / "log"
    error = "x.py:1: error: Incompatible types  [assignment]"
    check = f'echo check >>"{log}"; [ -z "$RED" ] || {{ echo "{error}"; exit 1; }}'
    stubs = {
        "uv": f"""case "$*" in
  "workspace metadata"*) echo '{json.dumps(meta)}';;
  sync*) mkdir -p .venv;;
  *"import xdist"*) exit 1;;
  *"-m pytest"*) echo test >>"{log}";;
  *mypy*) {check};;
esac""",
        "corepack": ":",
        "pnpm": f"""case "$*" in
  *" check") {check};;
  *" test") echo test >>"{log}";;
esac""",
    }
    for tool, body in stubs.items():
        write(tmp_path / "bin", {tool: f"#!/bin/sh\n{body}\n"})
        (tmp_path / "bin" / tool).chmod(0o755)
    env = {
        **ENV,
        "PATH": f"{tmp_path / 'bin'}{os.pathsep}{ENV['PATH']}",
        "HOME": str(tmp_path),
        "GITHUB_STEP_SUMMARY": str(tmp_path / "sum"),
        "RED": "1" if red else "",
    }
    r = subprocess.run([str(HERE / f"{toolchain}.sh"), "."], cwd=repo, env=env, capture_output=True, text=True)
    assert (r.returncode != 0) == red, r.stdout + r.stderr
    assert log.read_text().splitlines() == (["check"] if red else ["check", "test"])
    assert (error in (tmp_path / "sum").read_text()) == red


def jobs_plan(repo: Path, base: str, head: str, tmp: Path, *runs: tuple[str, list], red: bool = False, cancelled: str = "") -> dict:
    """plan.sh's outputs at head when the earlier runs (newest first: sha, jobs) are read through
    the real jq filters; a job is (name, conclusion, [(step name, step conclusion)]). `red`: they
    are also main's runs since its green one at base, each gone red but the one at `cancelled`."""
    repo_json = {"full_name": "o/sample-app"}
    rows = [
        {"id": 200 + i, "head_sha": sha, "event": "push", "head_repository": repo_json, "repository": repo_json}
        for i, (sha, _) in enumerate(runs)
    ]
    cases = "".join(
        f"""  *runs/{200 + i}/jobs*) while [ "$1" != --jq ]; do shift; done; echo '{json.dumps({"jobs": [
            {"name": f"change / {n}", "conclusion": c, "steps": [{"name": s, "conclusion": sc} for s, sc in steps]}
            for n, c, steps in jobs or []
        ]})}' | jq -r "$2";;\n"""
        for i, (_, jobs) in enumerate(runs)
        if jobs is not None
    )
    cases += "".join(f"  *runs/{200 + i}/jobs*) exit 1;;\n" for i, (_, jobs) in enumerate(runs) if jobs is None)
    ends = {cancelled: "cancelled"}
    main = "".join(f"{r['id']} {r['head_sha']} push {ends.get(r['head_sha'], 'failure')}\\n" for r in rows if red)
    gh = f"""case "$*" in
  *branch=main*) printf '{main}100 {base} push success\\n';;
  *status=completed*) while [ "$1" != --jq ]; do shift; done; echo '{json.dumps({"workflow_runs": rows})}' | jq -r "$2";;
{cases}esac"""
    tmp.mkdir(exist_ok=True)
    return run_plan_sh(repo, head, [], tmp, gh=gh)


def suites(out: dict) -> set[str]:
    """The members whose suite this run runs."""
    legs = [m for k in ("members", "carriers", "libraries") for m in json.loads(out[k])]
    legs += [m for k in ("groups", "carrier_groups") for g in json.loads(out[k]) for m in g["members"]]
    return {m["name"] for m in legs if m["test"]}


def suite(name: str, conclusion: str = "success", job: str = "test") -> tuple:
    return (f"{job} {name}", conclusion, [("suite", conclusion), ("passed", conclusion)])


@pytest.fixture
def two(mono) -> tuple[Path, str, str]:
    """A branch that changed members a and b, on its base."""
    repo, base = mono
    branch = change(repo, {"packages/a/a.py": "x = 2\n", "packages/b/b.py": "x = 2\n"})
    return repo, base, branch


def test_identical_inputs_skip_a_suite_though_the_run_around_it_went_red(two, tmp_path):
    repo, base, branch = two
    jobs = [suite("a"), suite("b", "failure"), ("repo suites", "failure", [])]
    out = jobs_plan(repo, base, branch, tmp_path, (branch, jobs))
    assert suites(out) == {"b"}
    assert "passed run 200" in json.loads(out["plan"])["reasons"]["a"][-1]


@pytest.mark.parametrize(
    "moved, again",
    [
        ({"packages/c/c.py": "x = 1\n"}, set()),  # a disjoint file elsewhere
        ({"docs/x.md": "x\n"}, set()),
        ({"packages/a/other.py": "x = 1\n"}, {"a"}),  # one file that reaches it
        ({"packages/a/tests/test_a.py": "x = 3\n"}, {"a"}),
        ({"packages/lib/lib.py": "x = 2\n"}, {"a", "b"}),  # a workspace dependency
        ({".python-version": "3.13\n"}, {"a", "b"}),  # a pin they read
    ],
)
def test_main_skips_a_suite_only_while_what_reaches_the_member_is_unchanged(two, tmp_path, moved, again):
    repo, base, branch = two
    # main moves under the branch, then takes it by a merge commit.
    run(repo, "git", "checkout", "-q", "-b", "other", base)
    main = change(repo, moved)
    run(repo, "git", "merge", "-q", "--no-ff", "-m", "merge", branch)
    head = run(repo, "git", "rev-parse", "HEAD").strip()
    out = jobs_plan(repo, main, head, tmp_path, (branch, [suite("a"), suite("b")]))
    assert suites(out) & {"a", "b"} == again


def test_a_lock_pin_a_library_carries_still_reruns_the_members_it_moved_under(mono, tmp_path):
    repo, _ = mono
    dist = tmp_path / "dist"
    wheel(dist, "1.0", "ldep")
    write(repo, {"packages/lib/pyproject.toml": project("lib", "ldep")})
    lock(repo, dist)
    base = commit(repo)
    branch = change(repo, {"packages/a/a.py": "x = 2\n", "packages/b/b.py": "x = 2\n"})
    head = bump(repo, dist, "ldep")  # a and b only carry it: a plan alone would not test them
    out = jobs_plan(repo, base, head, tmp_path / "p", (branch, [suite("a"), suite("b")]))
    assert suites(out) == {"a", "b", "lib"}


@pytest.mark.parametrize(
    "newer, older, again",
    [
        ("failure", "success", True),  # the newest verdict on these inputs is red
        ("success", "failure", False),
        ("cancelled", "success", False),  # no verdict
        ("skipped", "success", False),  # a ship-only leg ran no suite
    ],
)
def test_the_newest_run_that_ran_a_suite_on_these_inputs_decides(two, tmp_path, newer, older, again):
    repo, base, branch = two
    run(repo, "git", "commit", "-q", "--allow-empty", "-m", "again")
    head = run(repo, "git", "rev-parse", "HEAD").strip()
    job = lambda c: [("test a", "success" if c == "skipped" else c, [("suite", c), ("passed", "success")])]
    out = jobs_plan(repo, base, head, tmp_path, (head, job(newer)), (branch, job(older)))
    assert ("a" in suites(out)) is again


@pytest.mark.parametrize(
    "job",
    [
        ("test a", "success", [("passed", "success")]),  # green, and no suite step
        ("check a", "success", [("suite", "success")]),  # a check leg
    ],
)
def test_a_green_job_that_ran_no_whole_suite_is_no_evidence(two, tmp_path, job):
    repo, base, branch = two
    assert "a" in suites(jobs_plan(repo, base, branch, tmp_path, (branch, [job])))


def test_a_red_group_still_answers_for_the_members_it_names(two, tmp_path):
    repo, base, branch = two
    group = ("test group-1", "failure", [("suite passed: a", "success"), ("suite failed: b", "success")])
    assert suites(jobs_plan(repo, base, branch, tmp_path, (branch, [group]))) == {"b"}


def test_a_library_leg_skips_its_suite_and_keeps_its_job(mono, tmp_path):
    repo, base = mono
    branch = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    out = jobs_plan(repo, base, branch, tmp_path, (branch, [suite("lib", job="library")]))
    assert [(m["name"], m["test"]) for m in json.loads(out["libraries"])] == [("lib", False)]


def test_a_group_names_the_members_whose_suite_passed_and_failed(tmp_path):
    repo = tmp_path / "g"
    init(repo, {"a/.github/change.toml": 'test = "true"\n', "b/.github/change.toml": 'test = "false"\n', "c/.github/change.toml": 'test = "true"\n'})
    members = [
        {"name": d, "path": d, "toolchain": "command", "test": True, "fast": d == "c", "deploy": "none",
         "deploy_now": False, "workers": 2, "waits": [], "pwaits": []}
        for d in "abc"
    ]  # fmt: skip
    env = tmp_path / "env"
    r = subprocess.run(
        ["bash", str(HERE / "group.sh")], cwd=repo,
        env={**ENV, "MEMBERS": json.dumps(members), "HEAD_SHA": "x", "GITHUB_ENV": str(env)},
        capture_output=True, text=True,
    )  # fmt: skip
    assert r.returncode == 1, r.stderr
    # The last write stands; the check leg (c) is named by neither.
    assert env.read_text().splitlines()[-2:] == ["SUITE_PASSED=a", "SUITE_FAILED=b"]


def test_a_failed_suite_is_tested_again_whichever_label_the_run_holds(two, tmp_path):
    repo, base, branch = two
    run(repo, "git", "commit", "-q", "--allow-empty", "-m", "again")
    head = run(repo, "git", "rev-parse", "HEAD").strip()
    out = jobs_plan(repo, base, head, tmp_path, (head, [suite("b", "failure")]), (branch, [suite("a"), suite("b")]))
    assert suites(out) == {"b"}


def test_a_library_whose_suite_is_reused_is_still_swept(mono, tmp_path):
    repo, base = mono
    branch = change(repo, {"packages/lib/lib.py": "x = 2\n"})
    out = jobs_plan(repo, base, branch, tmp_path, (branch, [suite("lib", job="library")]))
    assert [m["name"] for m in json.loads(out["sweeps"])] == ["lib"]


def test_an_unreadable_newer_run_lets_no_older_pass_answer(two, tmp_path):
    repo, base, branch = two
    run(repo, "git", "commit", "-q", "--allow-empty", "-m", "again")
    head = run(repo, "git", "rev-parse", "HEAD").strip()
    out = jobs_plan(repo, base, head, tmp_path, (head, None), (branch, [suite("a"), suite("b")]))
    assert {"a", "b"} <= suites(out)


def deploying(out: dict) -> set[str]:
    return set(shipped(json.loads(out["plan"])))


def published(name: str, conclusion: str = "success") -> tuple:
    return (f"publish {name}", conclusion, [])


A_PUBLISHED = [published("a"), published("b", "failure")]


@pytest.mark.parametrize(
    "jobs, then, ships",
    [
        (A_PUBLISHED, {"docs/x.md": "x\n"}, {"b"}),
        (A_PUBLISHED, {"packages/a/a.py": "x = 3\n"}, {"a", "b"}),
        (A_PUBLISHED, None, {"b"}),  # the red run's own commit, dispatched again
        (None, {"docs/x.md": "x\n"}, {"a", "b"}),  # jobs that cannot be read
        ([published("a", "failure")], {"docs/x.md": "x\n"}, {"a", "b"}),
        ([("test group-1", "failure", [("shipped: a", "success")])], {"docs/x.md": "x\n"}, {"b"}),
    ],
    ids=["doc", "changed-again", "same-commit", "unreadable", "red-publish", "group"],
)
def test_what_a_red_run_published_is_not_published_again(mono, tmp_path, jobs, then, ships):
    repo, base = mono
    code = change(repo, {"packages/a/a.py": "x = 2\n", "packages/b/b.py": "x = 2\n"})
    head = change(repo, then) if then else code
    out = jobs_plan(repo, base, head, tmp_path, (code, jobs), red=True)
    assert deploying(out) == ships
    assert out["base"] == base


@pytest.mark.parametrize(
    "then, ships", [({"docs/x.md": "x\n"}, set()), ({"packages/lib/lib.py": "x = 2\n"}, {"b", "lib"})], ids=["doc", "library"]
)
def test_a_published_pinned_member_still_ships_when_its_library_moves(mono, tmp_path, then, ships):
    repo, _ = mono
    root = ROOT.replace("CLIENTS", "") + '[tool.change]\npublish = "wheels"\npin = ["b"]\n'
    base = change(repo, {"pyproject.toml": root}, delete=("packages/b/server_config.json",))
    code = change(repo, {"packages/b/b.py": "x = 2\n"})
    out = jobs_plan(repo, base, change(repo, then), tmp_path, (code, [published("b")]), red=True)
    assert deploying(out) == ships


def test_a_run_at_or_below_a_moved_base_answers_for_nothing(mono, tmp_path):
    repo, base = mono
    first = change(repo, {"packages/a/a.py": "x = 2\n"})  # red: published a
    second = change(repo, {"packages/a/a.py": "x = 3\n"})  # red: the base moves here
    third = change(repo, {"docs/x.md": "x\n"})  # red
    head = change(repo, {"docs/x.md": "y\n"})
    out = jobs_plan(repo, base, head, tmp_path, (third, []), (second, []), (first, [published("a")]), red=True)
    assert (out["base"], deploying(out)) == (second, set())


@pytest.mark.parametrize("newer", [[published("a")], None], ids=["read", "unreadable"])
def test_a_revert_of_what_a_cancelled_run_may_have_published_ships(mono, tmp_path, newer):
    repo, base = mono
    v1 = change(repo, {"packages/a/a.py": "x = 2\n"})
    v2 = change(repo, {"packages/a/a.py": "x = 3\n"})
    head = change(repo, {"packages/a/a.py": "x = 2\n"})
    runs = (v2, newer), (v1, [published("a")])
    out = jobs_plan(repo, base, head, tmp_path, *runs, red=True, cancelled=v2)
    assert deploying(out) == {"a"}


@pytest.mark.parametrize("tool, changed", [({"tools/x.py": "x = 2\n"}, "a,b"), ({}, "b")], ids=["suites", "none"])
def test_the_repo_suites_still_check_a_published_members_contract(mono, tmp_path, tool, changed):
    repo, base = mono
    code = change(repo, {"packages/a/a.py": "x = 2\n", "packages/b/b.py": "x = 2\n", **tool})
    jobs = [published("a"), ("repo suites", "failure", [])]
    out = jobs_plan(repo, base, change(repo, {"docs/x.md": "x\n"}), tmp_path, (code, jobs), red=True)
    assert out["changed"] == changed


def test_an_image_whose_wheel_alone_published_still_deploys(mono, tmp_path):
    repo, _ = mono
    base = change(repo, {"packages/a/Dockerfile": "FROM scratch\n"})
    code = change(repo, {"packages/a/a.py": "x = 2\n"})
    jobs = [published("a"), ("deploy a", "failure", [])]
    out = jobs_plan(repo, base, change(repo, {"docs/x.md": "x\n"}), tmp_path, (code, jobs), red=True)
    assert [(d["kind"], d["name"]) for d in json.loads(out["deploys"])] == [("image", "a")]


def test_a_wheel_sharing_the_root_images_name_leaves_the_image_to_build(server, tmp_path):
    repo, _ = server
    base = change(repo, {"pyproject.toml": project("srv", "dep", extra='[tool.change]\nimage = "srv"\n')})
    code = change(repo, {"src/app.py": "x = 2\n"})
    out = jobs_plan(repo, base, change(repo, {"docs/x.md": "x\n"}), tmp_path, (code, [published("srv")]), red=True)
    assert ("image", "srv") in [(d["kind"], d["name"]) for d in json.loads(out["deploys"])]


def test_a_group_names_as_shipped_only_the_members_whose_deploy_succeeded(tmp_path):
    action = tmp_path / "action"
    shutil.copytree(HERE, action, ignore=shutil.ignore_patterns("__pycache__"))
    (action / "wheel.sh").write_text('#!/bin/sh\n[ "$2" != b ]\n')
    repo = tmp_path / "g"
    init(repo, {f"{d}/x": "1\n" for d in "abc"})
    members = [
        {"name": d, "path": d, "toolchain": "command", "test": False, "fast": False, "deploy": "wheel",
         "deploy_now": True, "workers": 2, "waits": [], "pwaits": []}
        for d in "abc"
    ]  # fmt: skip
    env = tmp_path / "env"
    r = subprocess.run(
        ["bash", str(action / "group.sh")], cwd=repo,
        env={**ENV, "MEMBERS": json.dumps(members), "HEAD_SHA": "x", "SHIP": "true", "GITHUB_ENV": str(env)},
        capture_output=True, text=True,
    )  # fmt: skip
    assert r.returncode == 1, r.stderr
    assert env.read_text().splitlines()[-1] == "SHIPPED=a c"


def lib_sh(tmp: Path, script: str, stubs: dict[str, str]) -> subprocess.CompletedProcess:
    """script after sourcing lib.sh, its PATH led by these stubs and a `sleep` that only records."""
    for tool, body in {"sleep": 'echo "$1" >>"$T/pauses"', **stubs}.items():
        (tmp / tool).write_text(f"#!/bin/sh\n{body}\n")
        (tmp / tool).chmod(0o755)
    env = {**ENV, "PATH": f"{tmp}{os.pathsep}{ENV['PATH']}", "T": str(tmp), "CHANGE_INDEX_URL": "u", "CHANGE_INDEX_USER": "p"}
    return subprocess.run(["bash", "-c", f". {HERE}/lib.sh; {script}"], env=env, capture_output=True, text=True)


# Answers the n-th call with the n-th word of $T/answers: `ok`, an HTTP status, or a dropped connection.
ANSWERS = """echo >>"$T/calls"
a=$(cut -d' ' -f"$(wc -l <"$T/calls")" "$T/answers")
case $a in ok) echo s3cret ;; conn) echo ConnectionError; exit 1 ;; *) echo "HTTPError: $a x"; exit 1 ;; esac"""


@pytest.mark.parametrize(
    "answers, rc, calls",
    [
        ("500 ok", 0, 2),
        ("conn ok", 0, 2),
        ("409", 0, 1),
        ("500 409", 0, 2),
        ("403 ok", 1, 1),
        ("500 500 500 ok", 1, 3),
    ],
)
def test_an_upload_tries_again_unless_the_index_refuses_it(tmp_path, answers, rc, calls):
    (tmp_path / "answers").write_text(answers + "\n")
    r = lib_sh(tmp_path, "upload a.whl || exit 1", {"uvx": ANSWERS})
    assert r.returncode == rc, r.stdout + r.stderr
    assert len((tmp_path / "calls").read_text().splitlines()) == calls
    pauses = tmp_path / "pauses"
    assert (pauses.read_text().split() if pauses.exists() else []) == ["10", "30"][: calls - 1]


@pytest.mark.parametrize("answers, rc", [("conn ok", 0), ("conn conn conn ok", 1)])
def test_the_keyring_is_asked_three_times(tmp_path, answers, rc):
    (tmp_path / "answers").write_text(answers + "\n")
    r = lib_sh(tmp_path, 'keyring_password u p got; printf %s "$got"', {"keyring": ANSWERS})
    assert r.returncode == rc, r.stdout + r.stderr
    assert r.stdout == ("s3cret" if rc == 0 else "")
    assert rc == 0 or "keyring has no login" in r.stderr


@pytest.mark.parametrize("name", ["build", "deploy"])
def test_an_image_jobs_limit_holds_every_step_at_its_own(name):
    text = (HERE.parents[1] / "workflows" / "change.yaml").read_text()
    job = re.split(r"\n  (?=[\w-]+:\n)", text.split(f"\n  {name}:\n")[1])[0]
    (limit,) = map(int, re.findall(r"^    timeout-minutes: (\d+)", job, re.M))
    steps = map(int, re.findall(r"^      (?:- |  )timeout-minutes: (\d+)", job, re.M))
    assert limit >= sum(steps) + 25


# A group leg's releases run behind it: mcp.sh and wait.sh are stubs that log what they do.
MCP = """#!/bin/bash
name=$2 phase=$4
echo "$phase $name start" >>"$T/events"
case $phase in
  build) mkdir -p "$CHANGE_OUT"; [[ " $BUILD_RED " != *" $name "* ]] || exit 1 ;;
  release)
    echo "release $name line 1 password=${TWINE_PASSWORD:+set}"
    sleep 300 & echo $! >>"$T/children"
    until [ -e "$T/go-$name" ]; do sleep 0.02; done
    kill $!
    echo "release $name line 2"
    [[ " $RELEASE_RED " != *" $name "* ]] || { echo "$phase $name end" >>"$T/events"; exit 1; }
    . "$(dirname "$0")/lib.sh"
    shipped "$name" ;;
esac
echo "$phase $name end" >>"$T/events"
"""


def releasing_group(
    tmp: Path, names: str, env: dict[str, str] | None = None, waits: str = "", command: str = ""
) -> subprocess.Popen:
    action = tmp / "action"
    shutil.copytree(HERE, action, ignore=shutil.ignore_patterns("__pycache__"))
    (action / "mcp.sh").write_text(MCP)
    (action / "wait.sh").write_text('#!/bin/sh\necho "wait $1" >>"$T/events"\n[ "$1" != b ]\n')
    (action / "command.sh").write_text(command or '#!/bin/sh\necho "test $(basename "$1")" >>"$T/events"\n')
    for f in ("mcp.sh", "wait.sh", "command.sh"):
        (action / f).chmod(0o755)
    repo = tmp / "g"
    init(repo, {f"{d}/x": "1\n" for d in names})
    (tmp / "password").write_text("pw")
    members = [
        {"name": d, "path": d, "toolchain": "command", "test": True, "fast": False, "deploy": "mcp",
         "deploy_now": True, "workers": 2, "waits": ["passed-lib"] if d in waits else [], "pwaits": []}
        for d in names
    ]  # fmt: skip
    return subprocess.Popen(
        ["bash", str(action / "group.sh")], cwd=repo, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        env={**ENV, "T": str(tmp), "MEMBERS": json.dumps(members), "HEAD_SHA": "x", "SHIP": "true",
             "GITHUB_ENV": str(tmp / "env"), "CHANGE_INDEX_URL": "u", "CHANGE_INDEX_USER": "p",
             "CHANGE_INDEX_PASSWORD_FILE": str(tmp / "password"), "BUILD_RED": "", "RELEASE_RED": "",
             **(env or {})},
    )  # fmt: skip


def events(tmp: Path) -> list[str]:
    return (tmp / "events").read_text().splitlines() if (tmp / "events").exists() else []


def until(tmp: Path, event: str) -> None:
    deadline = time.monotonic() + 60
    while event not in events(tmp):
        assert time.monotonic() < deadline, events(tmp)
        time.sleep(0.02)


def test_a_group_releases_two_at_a_time_behind_its_members_and_keeps_their_order(tmp_path):
    p = releasing_group(tmp_path, "abcd")
    # a and b are releasing, c is tested and built and waits for a place; d has not started.
    for e in ("release a start", "release b start", "build c end"):
        until(tmp_path, e)
    time.sleep(0.3)
    assert "release c start" not in events(tmp_path) and "test d" not in events(tmp_path)
    (tmp_path / "go-b").touch()  # b ends first
    until(tmp_path, "release c start")
    for n in "dca":
        (tmp_path / f"go-{n}").touch()
    out = p.communicate(timeout=60)[0]
    assert p.returncode == 0, out
    assert (tmp_path / "env").read_text().splitlines()[-1] == "SHIPPED=a b c d"
    assert "SUITE_PASSED=a b c d" in (tmp_path / "env").read_text()
    for n in "abcd":
        block = f"::group::release {n}\nrelease {n} line 1 password=set\nrelease {n} line 2\n::endgroup::\n"
        assert block in out


def test_a_groups_releases_that_fail_are_each_named_and_stop_no_other(tmp_path):
    for n in "abcd":
        (tmp_path / f"go-{n}").touch()
    p = releasing_group(tmp_path, "abcd", {"RELEASE_RED": "a", "BUILD_RED": "c"}, waits="bd")
    out = p.communicate(timeout=60)[0]
    assert p.returncode == 1, out
    # a failed in its release, b in its wait, c in its build; d waited, then released.
    assert [l for l in out.splitlines() if l.startswith("::error title=")] == [
        f"::error title=test {n} failed::{n} failed in its group" for n in "abc"
    ]
    assert (tmp_path / "env").read_text().splitlines()[-1] == "SHIPPED=d"
    assert "SUITE_PASSED=a b c d" in (tmp_path / "env").read_text()
    seen = events(tmp_path)
    assert seen.index("wait d") < seen.index("build d start") and "build b start" not in seen
    assert "release c start" not in seen and "release a line 2" in out


def test_a_signalled_group_leaves_no_release_running_and_prints_what_each_said(tmp_path):
    p = releasing_group(tmp_path, "abcd")
    for e in ("release a start", "release b start", "build c end"):
        until(tmp_path, e)
    time.sleep(0.3)
    p.send_signal(signal.SIGTERM)  # to group.sh itself, which halts; a runner's cancel never does this
    out = p.communicate(timeout=60)[0]
    assert p.returncode != 0
    assert "release a line 1" in out and "release b line 1" in out and "::group::release a" in out
    assert "release c start" not in events(tmp_path)
    for pid in (tmp_path / "children").read_text().split():
        assert not Path(f"/proc/{pid}").exists() or Path(f"/proc/{pid}/stat").read_text().split()[2] == "Z"


def test_a_group_with_no_index_password_releases_nothing_and_tests_every_member(tmp_path):
    (tmp_path / "keyring").write_text("#!/bin/sh\nexit 1\n")
    (tmp_path / "sleep").write_text("#!/bin/sh\n")
    for f in ("keyring", "sleep"):
        (tmp_path / f).chmod(0o755)
    p = releasing_group(tmp_path, "ab", {"CHANGE_INDEX_PASSWORD_FILE": "", "PATH": f"{tmp_path}{os.pathsep}{ENV['PATH']}"})
    out = p.communicate(timeout=60)[0]
    assert p.returncode == 1 and "2 failed: a b" in out, out
    assert "test b" in events(tmp_path) and not [e for e in events(tmp_path) if e.startswith("release")]


def servers(tmp: Path, names: str) -> tuple[Path, str, dict[str, str]]:
    """A uv workspace of MCP servers mcp.sh releases for real, their host release and index upload
    stubbed: the repo, its head and the environment."""
    repo = tmp / "s"
    backend = '[build-system]\nrequires = ["uv_build>=0.9,<1"]\nbuild-backend = "uv_build"\n'
    wheel(tmp / "dist", "1.0")
    files = {"pyproject.toml": '[tool.uv.workspace]\nmembers = ["servers/*"]\n'}
    for n in names:
        files |= {
            f"servers/{n}/pyproject.toml": project(f"{n}-mcp", "dep", extra=backend),
            f"servers/{n}/src/{n}_mcp/__init__.py": "",
            f"servers/{n}/server_config.json": "{}\n",
        }
    init(repo, files)
    lock(repo, tmp / "dist")
    head = commit(repo)
    stubs = {
        "release": 'echo "$1 $(basename "$2")" >>"$T/released"',
        "uvx": 'echo "uploaded $(basename "${@: -1}" | cut -d_ -f1)" >>"$T/events"',
    }
    for name, body in stubs.items():
        (tmp / name).write_text(f"#!/bin/bash\n{body}\n")
        (tmp / name).chmod(0o755)
    (tmp / "password").write_text("pw")
    env = {**ENV, "T": str(tmp), "PATH": f"{tmp}{os.pathsep}{ENV['PATH']}", "CHANGE_MCP_RELEASE": str(tmp / "release"),
           "CHANGE_INDEX_URL": "u", "CHANGE_INDEX_USER": "p", "CHANGE_INDEX_PASSWORD_FILE": str(tmp / "password"),
           "CHANGE_LOCKS": str(tmp), "GITHUB_REPOSITORY": "o/r", "GITHUB_ENV": str(tmp / "env")}  # fmt: skip
    return repo, head, env


def descendants(pid: int) -> list[int]:
    parents = {}
    for stat in Path("/proc").glob("[0-9]*/stat"):
        try:
            parents[int(stat.parent.name)] = int(stat.read_text().rpartition(")")[2].split()[1])
        except OSError:
            pass
    found = [pid]
    for p in found:
        found += [c for c, parent in parents.items() if parent == p]
    return found[1:]


def test_a_server_that_is_out_is_in_shipped_when_the_runner_cancels_the_leg(tmp_path):
    repo, head, env = servers(tmp_path, "ab")
    action = tmp_path / "action"
    shutil.copytree(HERE, action, ignore=shutil.ignore_patterns("__pycache__"))
    (action / "command.sh").write_text(
        '#!/bin/sh\necho "test $(basename "$1")" >>"$T/events"\n[ "$(basename "$1")" = a ] || sleep 60\n'
    )
    members = [
        {"name": f"{n}-mcp", "path": f"servers/{n}", "toolchain": "command", "test": True, "fast": False,
         "deploy": "mcp", "deploy_now": True, "workers": 2, "waits": [], "pwaits": []}
        for n in "ab"
    ]  # fmt: skip
    # The step's shell, as a runner holds it: group.sh is its child, and only it is signalled.
    step = tmp_path / "step.sh"
    step.write_text(f'bash "{action}/group.sh" >"{tmp_path}/log" 2>&1\ntrue\n')
    p = subprocess.Popen(
        ["bash", "-e", str(step)], cwd=repo,
        env={**env, "MEMBERS": json.dumps(members), "HEAD_SHA": head, "SHIP": "true"},
    )  # fmt: skip
    tree = []
    try:
        until(tmp_path, "uploaded a")
        until(tmp_path, "test b")
        time.sleep(1)
        tree = descendants(p.pid)
        p.send_signal(signal.SIGINT)
        time.sleep(0.5)
        p.send_signal(signal.SIGTERM)
        p.wait(timeout=30)
        assert (tmp_path / "env").read_text().splitlines()[-1] == "SHIPPED=a-mcp"
    finally:
        for pid in tree:  # as the runner's cleanup does at job end
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        p.kill()


def test_members_shipping_at_once_each_write_a_line_that_holds_the_last_in_group_order(tmp_path):
    names = [f"m{i:02}" for i in range(40)]
    (tmp_path / ".order").write_text("".join(f"{n}\n" for n in names))
    script = f'. {HERE}/lib.sh; for n in {" ".join(reversed(names))}; do shipped "$n" & done; wait'
    subprocess.run(
        ["bash", "-c", script], check=True,
        env={**ENV, "CHANGE_SHIPPED": str(tmp_path), "GITHUB_ENV": str(tmp_path / "env")},
    )  # fmt: skip
    lines = [line.removeprefix("SHIPPED=").split() for line in (tmp_path / "env").read_text().splitlines()]
    assert len(lines) == 40 and lines[-1] == names
    for before, after in zip(lines, lines[1:]):
        assert set(before) < set(after) and after == sorted(after)


@pytest.mark.parametrize("releases", ["0", "-1", "two"])
def test_a_group_refuses_to_release_fewer_than_one_at_a_time(tmp_path, releases):
    p = releasing_group(tmp_path, "a", {"CHANGE_RELEASES": releases})
    out = p.communicate(timeout=60)[0]
    assert p.returncode == 1 and "CHANGE_RELEASES must be 1 or more" in out and not events(tmp_path)


def test_mcp_sh_in_two_halves_releases_what_it_releases_whole(tmp_path):
    repo, head, env = servers(tmp_path, "a")

    def mcp(*args: str, **more: str) -> subprocess.CompletedProcess:
        return subprocess.run(["bash", str(HERE / "mcp.sh"), "servers/a", "a-mcp", head, *args], cwd=repo,
                              env={**env, **more}, capture_output=True, text=True)  # fmt: skip

    (tmp_path / "keyring").write_text("#!/bin/sh\nexit 1\n")
    (tmp_path / "sleep").write_text("#!/bin/sh\n")
    for f in ("keyring", "sleep"):
        (tmp_path / f).chmod(0o755)
    r = mcp(CHANGE_INDEX_PASSWORD_FILE="")
    assert r.returncode != 0 and not (tmp_path / "released").exists(), r.stdout + r.stderr

    def ok(*args: str, **more: str) -> None:
        r = mcp(*args, **more)
        assert r.returncode == 0, r.stdout + r.stderr

    ok()
    ok("build", CHANGE_OUT=str(tmp_path / "out"))
    assert not run(repo, "git", "status", "--porcelain")
    assert len((tmp_path / "released").read_text().splitlines()) == 1
    (tmp_path / ".order").write_text("a-mcp\n")
    ok("release", CHANGE_OUT=str(tmp_path / "out"), CHANGE_SHIPPED=str(tmp_path))
    whole, halves = (tmp_path / "released").read_text().splitlines()
    assert whole == halves and whole.startswith("a a_mcp-")
    assert (tmp_path / "env").read_text() == "SHIPPED=a-mcp\n"


def test_idle_check_ends_its_detached_child(tmp_path):
    result = lib_sh(tmp_path, """CHANGE_IDLE_SECONDS=0.6 unstuck bash -c '
        setsid python3 -c "import time; time.sleep(30)" & echo $!
        wait
    ' private-argument""", {})
    assert result.returncode == 124
    assert "bash" in result.stderr and "private-argument" not in result.stderr
    assert "had no CPU or writes" in result.stderr
    with pytest.raises(ProcessLookupError):
        os.kill(int(result.stdout), 0)


@pytest.mark.parametrize("work", ["while ((SECONDS < 2)); do :; done", "for i in {1..10}; do echo tick; sleep 0.15; done"])
def test_a_busy_or_talking_child_keeps_its_check_alive(tmp_path, work):
    result = lib_sh(tmp_path, f"""CHANGE_IDLE_SECONDS=0.6 unstuck bash -c '
        SECONDS=0
        ( {work} ) &
        wait
        echo done >&2
        exit 42
    '""", {"sleep": f'exec {shutil.which("sleep")} "$@"'})
    assert result.returncode == 42
    assert result.stderr == "done\n"
    assert result.stdout == ("tick\n" * 10 if "echo" in work else "")


def test_cancel_reaches_the_check():
    script = f'. "{HERE}/lib.sh"; unstuck bash -c \'echo $$; exec sleep 30\''
    with subprocess.Popen(["bash", "-c", script], stdout=subprocess.PIPE, text=True) as leg:
        pid = int(leg.stdout.readline())
        leg.terminate()
        assert leg.wait(timeout=5) == 143
        with pytest.raises(ProcessLookupError):
            os.kill(pid, 0)


def test_a_killed_orphan_is_gone_at_once(tmp_path):
    result = lib_sh(tmp_path, """unstuck bash -c '
        pid=$(setsid sleep 30 >/dev/null 2>&1 & echo $!)
        kill "$pid"
        for i in {1..20}; do kill -0 "$pid" 2>/dev/null || exit 0; sleep 0.05; done
        exit 1
    '""", {"sleep": f'exec {shutil.which("sleep")} "$@"'})
    assert result.returncode == 0, result.stderr


def test_only_a_frozen_flake_entry_retries(tmp_path):
    repo = tmp_path / "repo"
    init(repo, {"flake.nix": "{}"})
    nix = """
    echo "$*" >>"$T/calls"
    while [ "$1" != --command ]; do
      if [ "$1" = --profile ]; then
        [ -e "$T/tried" ] || { touch "$T/tried"; exec sleep 30; }
        touch "$2"
      fi
      shift
    done
    shift
    exec "$@"
    """
    result = lib_sh(tmp_path, """
        export CHANGE_IDLE_SECONDS=0.6 CHANGE_FLAKE_ROOTS=$T
        in_flake "$T/repo" echo ready
        in_flake "$T/repo" sleep 30
    """, {"nix": nix, "sleep": f'exec {shutil.which("sleep")} "$@"'})
    assert result.returncode == 124
    assert result.stdout == "ready\n"
    calls = (tmp_path / "calls").read_text().splitlines()
    assert len(calls) == 4
    assert calls[0] == calls[1] and "-L" in calls[0] and "--profile" in calls[0]
    assert "--command echo ready" in calls[2] and "--command sleep" in calls[3]


def test_an_ordinary_124_is_not_a_freeze(tmp_path):
    result = lib_sh(tmp_path, 'unstuck --realise bash -c "cat; exit 124" <<<payload', {})
    assert result.returncode == 124
    assert result.stdout == "payload\n"
    assert result.stderr == ""

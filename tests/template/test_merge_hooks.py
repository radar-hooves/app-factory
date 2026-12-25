"""The frontend hooks run at a commit and a merge; only a clean merge passes them without the frontend installed."""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml
from render import render

TEMPLATE_HOOKS = {
    "prettier",
    "stylelint",
    "stylelint-svelte",
    "eslint",
    "design-arbitrary-values",
    "design-craft",
    "colour-surface",
    "design-drift",
}
DESKTOP_HOOKS = {"svelte-check", "stylelint", "check-ui-drift", "check-design-craft"}
NOTICE = "the frontend is not installed, so this check did not run on the merge"


def needs_install(app: Path, entry: str) -> bool:
    script = re.search(r"\bnode (\S+\.mjs)", entry)
    return bool(re.search(r"pnpm|node_modules", entry)) or bool(
        script and "node_modules" in (app / script[1]).read_text()
    )


@pytest.mark.parametrize(
    ("answers", "frontend", "expected"),
    [
        ({}, "frontend", TEMPLATE_HOOKS),
        (
            {
                "skeleton": "desktop",
                "project_name": "desk",
                "frontend_port": "1499",
                "bundle_identifier": "com.example.desk",
            },
            ".",
            DESKTOP_HOOKS,
        ),
    ],
    ids=["app", "desktop"],
)
def test_only_a_clean_merge_passes_without_the_frontend(
    tmp_path: Path, answers: dict[str, str], frontend: str, expected: set[str]
) -> None:
    app = render(**answers)
    config = yaml.safe_load((app / ".pre-commit-config.yaml").read_text())
    hooks = [h for r in config["repos"] for h in r["hooks"] if needs_install(app, h.get("entry", ""))]
    assert {h["id"] for h in hooks} == expected

    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "PRE_COMMIT")) and k != "SKIP"}
    env |= {
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
        "GIT_EDITOR": "true",
        # pnpm would otherwise install before running a script.
        "pnpm_config_verify_deps_before_run": "false",
        "npm_config_verify_deps_before_run": "false",
    }

    def run(*cmd: str, ok: bool = True) -> subprocess.CompletedProcess[str]:
        done = subprocess.run(cmd, cwd=tmp_path, env=env, capture_output=True, text=True)
        assert (done.returncode == 0) == ok, f"{cmd}\n{done.stdout}{done.stderr}"
        return done

    paths = [Path(frontend, "src/page.svelte"), Path(frontend, "src/app.css")]

    def edit(line: int, text: str) -> None:
        for path in paths:
            lines = (tmp_path / path).read_text().splitlines()
            lines[line] = f"/* {text} */"
            (tmp_path / path).write_text("\n".join(lines) + "\n")

    def commit_on(branch: str, line: int) -> None:
        run("git", "switch", "-qc", branch, "main")
        edit(line, branch)
        run("git", "commit", "-qam", branch)

    def refused(*cmd: str) -> None:
        head = run("git", "rev-parse", "HEAD").stdout
        done = run(*cmd, ok=False)
        # A verbose hook names its id when it passes too.
        failed = r"- hook id: (\S+)\n(?:- duration: .*\n)?- (?:exit code|files were modified)"
        assert set(re.findall(failed, done.stdout + done.stderr)) == expected
        assert run("git", "rev-parse", "HEAD").stdout == head

    run("git", "init", "-qb", "main")
    local = {
        "default_install_hook_types": config["default_install_hook_types"],
        "repos": [{"repo": "local", "hooks": hooks}],
    }
    (tmp_path / ".pre-commit-config.yaml").write_text(yaml.safe_dump(local))
    shutil.copytree(app / frontend / "scripts", tmp_path / frontend / "scripts")
    manifest = json.loads((app / frontend / "package.json").read_text())
    del manifest["packageManager"]  # or pnpm fetches that version of itself
    (tmp_path / frontend / "package.json").write_text(json.dumps(manifest))
    for path in paths:
        (tmp_path / path).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / path).write_text("\n" * 20)
    run("git", "add", "-A")
    run("git", "commit", "-qm", "base")
    commit_on("clean", 18)
    commit_on("clash", 1)
    run("git", "switch", "-q", "main")
    edit(1, "main")
    run("git", "commit", "-qam", "main")
    run("uvx", "pre-commit", "install")

    installed = tmp_path / frontend / "node_modules"
    installed.mkdir()
    refused("git", "merge", "--no-edit", "clean")
    run("git", "merge", "--abort")
    shutil.rmtree(installed)

    done = run("git", "merge", "--no-edit", "clean")
    assert (done.stdout + done.stderr).count(NOTICE) == len(expected)
    assert len(run("git", "rev-list", "--parents", "-1", "HEAD").stdout.split()) == 3

    run("git", "merge", "clash", ok=False)
    run("git", "rev-parse", "--verify", "MERGE_HEAD")
    for path in paths:
        text = (tmp_path / path).read_text()
        (tmp_path / path).write_text(re.sub(r"<<<<<<<.*?>>>>>>> clash\n", "/* both */\n", text, flags=re.S))
    run("git", "add", "-A")
    refused("git", "commit", "--no-edit")
    refused("git", "merge", "--continue")
    run("git", "merge", "--abort")

    edit(5, "ordinary")
    refused("git", "commit", "-am", "ordinary")

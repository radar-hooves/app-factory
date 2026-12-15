"""The stamped Python type check belongs to the change pipeline (fleet/ci.md)."""

import tomllib
from pathlib import Path

import yaml
from render import ROOT, render


def test_only_ci_runs_mypy(tmp_path: Path) -> None:
    app = render(tmp_path / "app")
    config = yaml.safe_load((app / ".pre-commit-config.yaml").read_text())
    hooks = [hook for repo in config["repos"] for hook in repo["hooks"]]
    assert not any("mypy" in hook.get("entry", hook["id"]) for hook in hooks)
    assert {"ruff", "ruff-format", "check-pii", "template-parity"} <= {hook["id"] for hook in hooks}
    assert "mypy" in tomllib.loads((app / "backend/pyproject.toml").read_text())["tool"]
    assert 'typecheck "$root" "$dir" "$name"' in (ROOT / ".github/actions/change/uv.sh").read_text()

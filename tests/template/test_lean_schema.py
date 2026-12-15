"""Exercise the lean stamp's own OpenAPI contract with only its declared dependencies."""

import subprocess
import tomllib
from pathlib import Path

from render import ROOT, render


def test_lean_schema_matches_the_served_api(tmp_path: Path) -> None:
    index = tomllib.loads((ROOT / "pyproject.toml").read_text())["tool"]["uv"]["index"][0]
    app = render(
        tmp_path / "app",
        omitted_slices="[agent, alerts, feedback, files]",
        private_index_name=index["name"],
        private_index_url=index["url"],
    )
    backend = app / "backend"
    project = (backend / "pyproject.toml").read_text()
    for kit in (ROOT / "kits/python").iterdir():
        if kit.is_dir() and f'"{kit.name}>=' in project:
            subprocess.run(["uv", "add", "--frozen", "--editable", str(kit)], cwd=backend, check=True)
    subprocess.run(
        ["uv", "run", "--no-default-groups", "--group", "dev", "pytest", "-q", "tests/test_schema_contract.py"],
        cwd=backend,
        check=True,
    )

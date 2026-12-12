"""The chores service type-checks against the SQLAlchemy floor the template declares, not only against the newest."""

import re
import subprocess
from pathlib import Path

from render import ROOT, render


def test_chores_type_check_on_the_declared_sqlalchemy_floor(tmp_path: Path) -> None:
    floor = re.search(
        r'"sqlalchemy\[asyncio\]>=([\d.]+)"', (ROOT / "template/backend/pyproject.toml.jinja").read_text()
    )
    assert floor
    src = render(tmp_path / "app") / "backend/src"
    package = "factory_selftest/api/chores"
    result = subprocess.run(
        [
            "uv", "run", "--no-project", f"--with=sqlalchemy=={floor.group(1)}", "--with=mypy", "--with=pydantic",
            "--with=pydantic-settings", "--with=greenlet",
            "mypy", "--ignore-missing-imports", "--follow-imports=silent", "--strict",
            f"{package}/service.py", f"{package}/runner.py", f"{package}/models.py",
        ],
        cwd=src, capture_output=True, text=True,
    )  # fmt: skip
    assert result.returncode == 0, result.stdout

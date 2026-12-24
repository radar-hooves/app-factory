"""Render a scratch app from the committed template, with fixed throwaway answers.

`python tests/template/render.py DEST [key=value ...]` renders one from the command line.
"""

import functools
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INDEX_URL = os.environ.get("UV_INDEX_GODSWOOD_URL") or "http://127.0.0.1:1/+simple/"

ANSWERS = {
    "factory_selftest": "true",
    "project_name": "factory-selftest",
    "description": "scratch",
    "backend_port": "8398",
    "frontend_port": "5198",
    "frontend_e2e_port": "5228",
    "postgres_host": "127.0.0.1",
    "postgres_port": "5432",
    "portcullis_url": "http://127.0.0.1:1",
    "private_index_name": os.environ.get("INDEX_NAME") or "scratch",
    "private_index_url": INDEX_URL,
    "registry_host": "registry.invalid",
    "registry_credential_file": "/dev/null",
}

_RENDERS = tempfile.TemporaryDirectory()


def copier(cwd: Path, *args: str, env: dict[str, str] | None = None, **answers: str) -> None:
    """Run copier with ANSWERS and `answers`; a failure names copier's own complaint, never the index."""
    uvx = shutil.which("uvx")
    assert uvx
    data = [f"--data={k}={v}" for k, v in {**ANSWERS, **answers}.items()]
    done = subprocess.run(
        [uvx, "copier", *args, "--defaults", "--trust", *data], cwd=cwd, env=env, capture_output=True, text=True
    )
    if done.returncode:
        raise RuntimeError(done.stderr.replace(INDEX_URL, "<index>")[-4000:])


def copy(dest: Path, ref: str = "HEAD", **answers: str) -> Path:
    """Render `ref`'s template into `dest` (a committed change only: copier reads git)."""
    copier(ROOT, "copy", f"--vcs-ref={ref}", str(ROOT), str(dest.resolve()), **answers)
    return dest


@functools.cache
def render(**answers: str) -> Path:
    """One render of HEAD per set of answers, shared by every test that asks: read it, never write into it."""
    return copy(Path(tempfile.mkdtemp(dir=_RENDERS.name)) / "app", **answers)


if __name__ == "__main__":
    copy(Path(sys.argv[1]), **dict(arg.split("=", 1) for arg in sys.argv[2:]))

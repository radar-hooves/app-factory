"""Prepare a rendered backend to install its household packages at their declared floors.

`uv sync --resolution lowest-direct` alone lowers every direct dependency, and a floor
written for the language's own ecosystem predates the interpreter (an old pydantic-core
has no wheel for it). Pinning everything but the household's own packages to the locked
version leaves `lowest-direct` to lower exactly those: the packages whose floor is a release
of our own code, where a floor below what the template calls is a fault no PyPI wheel hides.
SQLAlchemy is lowered with them: apps lock anywhere in its range (godswood caps it below
2.1), and code written against 2.1 (`distinct_on`) fails to import on 2.0.

A kit installs from this checkout, so its floor is put to the test here: each comes from the
tree of the oldest release the floor admits, and from the checkout only when no release does yet.

Usage: pin_to_floors.py <backend dir>, after `uv sync` has written the highest-resolution lock.
"""

import re
import subprocess
import sys
import tomllib
from pathlib import Path

root = Path(__file__).resolve().parents[2]
backend = Path(sys.argv[1]).resolve()
pyproject = backend / "pyproject.toml"
text = pyproject.read_text()
app = tomllib.loads(text)
sources = app["tool"]["uv"]["sources"]


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", root, *args], check=True, stdout=subprocess.PIPE).stdout


def calver(version: str) -> tuple[int, ...]:
    return tuple(map(int, version.split(".")))


# The tags publish-kit-python.yaml publishes.
releases = sorted(map(calver, re.findall(r"^v(\d{4}\.\d+\.\d+)$", git("tag").decode(), re.M)))
if not releases:
    sys.exit("no release tags here, so no kit floor can be checked: git fetch --tags")
for kit, source in sources.items():
    if "path" not in source:
        continue
    pattern = rf"{kit}(?:\[.*\])?>=([\d.]+)"
    floor = next(m[1] for d in app["project"]["dependencies"] if (m := re.fullmatch(pattern, d)))
    release = next((r for r in releases if r >= calver(floor)), None)
    if release is None:
        print(f"{kit}>={floor}: not released yet, so from this checkout")
        continue
    tag, tree = "v" + ".".join(map(str, release)), f"kits/python/{kit}"
    print(f"{kit}>={floor}: from {tag}", flush=True)
    subprocess.run(["tar", "x", "-C", backend.parent], input=git("archive", tag, tree), check=True)
    text = text.replace(source["path"], str(backend.parent / tree))
household = {name for name, source in sources.items() if "index" in source}
household.add("sqlalchemy")
locked = tomllib.loads((backend / "uv.lock").read_text())["package"]
pins = [f'"{p["name"]}=={p["version"]}"' for p in locked if "registry" in p["source"] and p["name"] not in household]
pyproject.write_text(text.replace("[tool.uv]\n", f"[tool.uv]\nconstraint-dependencies = [{', '.join(pins)}]\n", 1))
print(f"pinned {len(pins)} packages; lowering {sorted(household)}")

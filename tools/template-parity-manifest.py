#!/usr/bin/env python3
"""Write `.template-parity.json` for the app in the current directory.

Run by copier's `_tasks` from the factory clone copier itself made, with copier's own
Python:  <python> <factory>/tools/template-parity-manifest.py <ref> [answer=value ...]

The manifest is the factory's render FOR THIS APP, so it is rendered afresh from the
factory at <ref> with the app's answers, never read off the app's tree (after an update
that tree is the merge of the factory and the app's own edits). The check that reads
it ships in the app: `template/.github/template-parity.py`.

Does nothing unless the current directory is a git repository's top level: the task
also runs in copier's temporary copies and in scratch renders inside another checkout.
"""

from __future__ import annotations

import base64
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile

FACTORY = pathlib.Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("parity", FACTORY / "template" / ".github" / "template-parity.py")
parity = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(parity)

# Files whose whole purpose is to enumerate the app's own domain: measured on shape by
# the household's shape gate, never on bytes.
SHAPE_GATED = {
    "backend/src/{package}/config/__init__.py",
    "backend/src/{package}/db/registry.py",
    "backend/src/{package}/mcp/server.py",
    "backend/src/{package}/api/main.py",
    "backend/src/{package}/deps.py",
}


def git(*args: str) -> str:
    # Renovate runs this over a clone another uid owns, where git refuses ("dubious ownership").
    n = int(os.environ.get("GIT_CONFIG_COUNT", "0"))
    env = {
        **os.environ,
        "GIT_CONFIG_COUNT": str(n + 1),
        f"GIT_CONFIG_KEY_{n}": "safe.directory",
        f"GIT_CONFIG_VALUE_{n}": "*",
    }
    done = subprocess.run(
        ["git", *args],
        cwd=FACTORY if args != ("rev-parse", "--show-toplevel") else None,
        capture_output=True,
        text=True,
        env=env,
    )
    return done.stdout


def skip_if_exists(ref: str) -> list[str]:
    out, in_block = [], False
    for raw in git("show", f"{ref}:copier.yaml").splitlines():
        if not in_block:
            in_block = raw.strip().startswith("_skip_if_exists:")
            continue
        item = raw.strip()
        if item.startswith("#") or not item:
            continue
        if not raw.startswith((" ", "\t")) or not item.startswith("- "):
            break
        out.append(re.sub(r"\{\{\s*package_name\s*\}\}", "{package}", item[2:].strip().strip("\"'")))
    return out


def stamped_files(ref: str, tree: str) -> list[str]:
    out = set()
    for line in git("ls-tree", "-r", "--name-only", ref, f"{tree}/").splitlines():
        rel = line[len(tree) + 1 :]
        if not rel.strip() or "_copier_conf" in rel:
            continue
        rel = re.sub(r"\.jinja$", "", rel)
        rel = rel.replace("{{package_name}}", "{package}")
        out.add(rel)
    return sorted(out)


def render(ref: str, answers: dict[str, str], dest: pathlib.Path) -> None:
    # copier's own interpreter imports it (uvx, pipx); a Nix wrapper's does not, so its `copier`.
    runner = [sys.executable, "-m", "copier"] if importlib.util.find_spec("copier") else ["copier"]
    cmd = [*runner, "copy", "--defaults", "--trust", "--skip-tasks", f"--vcs-ref={ref}"]
    for key, value in answers.items():
        if not key.startswith("_"):
            cmd += ["--data", f"{key}={value}"]
    if "has_frontend" not in answers:
        cmd += ["--data", "has_frontend=true"]
    done = subprocess.run([*cmd, str(FACTORY), str(dest)], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(f"copier failed to render the factory for this app:\n{done.stderr}")


def named_block(text: str, header: re.Pattern[str], entry: re.Pattern[str]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    current = None
    for raw in text.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if m := header.match(raw):
            current = out.setdefault(m[1], [])
        elif current is not None and (m := entry.match(raw)):
            current.append(m[1])
    return out


def variants(project: str) -> dict[str, str]:
    out: dict[str, str] = {}
    app = None
    for raw in (FACTORY / "variants.yaml").read_text().splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if m := re.match(r"^([A-Za-z0-9._-]+):\s*$", raw):
            app = m[1]
        elif app == project and (m := re.match(r"^\s+(\S+):\s+(.+?)\s*$", raw)):
            out[m[1]] = m[2].strip("\"'")
    return out


def main(ref: str, extra: list[str]) -> int:
    root = pathlib.Path.cwd().resolve()
    top = git("rev-parse", "--show-toplevel").strip()
    if not top or pathlib.Path(top).resolve() != root:
        return 0
    # Answers copier never records (`when: false`), such as the self-test's `factory_selftest=true`.
    answers = parity.load_answers(root) | dict(e.split("=", 1) for e in extra)
    project = answers.get("project_name", "")
    skeleton = answers.get("skeleton", "web").strip("\"' ") or "web"
    tree = "template" if skeleton == "web" else f"skeletons/{skeleton}"
    package = answers.get("package_name", "")

    with tempfile.TemporaryDirectory() as tmp:
        rendered = pathlib.Path(tmp) / "app"
        render(ref, answers, rendered)
        digests = {
            p.relative_to(rendered).as_posix(): parity.digest(p.read_bytes())
            for p in rendered.rglob("*")
            if p.is_file()
        }
        deps = parity.declared_dependency_specs(rendered)

    every_owned = set(skip_if_exists(ref))
    stamped = stamped_files(ref, tree)
    app_owned = sorted(e for e in every_owned if any(parity.is_app_owned(f, {e}) for f in stamped))
    files = {}
    for logical in stamped:
        if parity.is_app_owned(logical, every_owned) or logical in SHAPE_GATED:
            continue
        got = digests.get(logical.replace("{package}", package))
        if got is None:
            print(f"::warning::the template does not render {logical} for this app")
        else:
            files[logical] = base64.urlsafe_b64encode(bytes.fromhex(got)).rstrip(b"=").decode()

    slices = named_block(
        (FACTORY / "slices.yaml").read_text(),
        re.compile(r"^(\S+):\s*$"),
        re.compile(r"^\s+-\s+(\S.*?)\s*$"),
    )
    omitted = {
        name: [p.replace("{package}", package) for p in slices[name]]
        for name in parity.flat_yaml_list(answers.get("omitted_slices", ""))
        if name in slices
    }
    manifest = {
        "template": {"commit": git("rev-parse", f"{ref}^{{commit}}").strip() or "unknown"},
        "deps": deps,
        "files": files,
        "app_owned": app_owned,
        "variants": variants(project),
        "omitted": omitted,
    }
    (root / parity.MANIFEST_NAME).write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    print(f"{parity.MANIFEST_NAME}: {len(files)} files and {len(deps)} dependency floors")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2:]))

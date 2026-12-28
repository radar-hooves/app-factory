#!/usr/bin/env python3
"""Map a diff to the members it reaches and print one JSON plan.

Reads git objects only, never the working tree, so any SHA pair plans without a checkout.
"""

from __future__ import annotations

import argparse
import functools
import io
import json
import os
import posixpath
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

# A member's own .md can be a runtime file (a prompt), so only these are ignored.
IGNORED = re.compile(
    r"(docs|\.github|\.vscode|changelog\.d)/.*|\.claude/(?!hooks/).*|[^/]*\.md|HANDOFF\.html"
    r"|(.*/)?docs/.*\.md"
    r"|(.*/)?(README\.md|CHANGELOG\.md|\.gitignore|\.gitattributes"
    r"|LICENSE.*|renovate\.json.*|\.pre-commit-config\.yaml|\.editorconfig|\.mcp\.json"
    r"|\.canonical-exceptions|\.template-parity\.json)"
)
SMOKE = ".github/image-smoke.sh"
# A repo with no recognised manifest declares its one test command here: `test = "..."`.
DECLARED = ".github/change.toml"
SYSTEM = "system-packages.txt"  # the factory image's apt list
PINS = {".python-version": "uv", ".node-version": "pnpm", ".nvmrc": "pnpm"}
PINS |= {"rust-toolchain": "cargo", "rust-toolchain.toml": "cargo"}
PINS |= {"Cargo.lock": "cargo", ".go-version": "go", "go.work": "go"}
TYPECHECK = {"mypy.ini", "pyrightconfig.json", "tsconfig.base.json"}
PROJECT = {"pyproject.toml", "uv.lock", "package.json", "pnpm-lock.yaml"}
READ = PROJECT - {"pnpm-lock.yaml"} | {".python-version", "pnpm-workspace.yaml"}
READ |= {"go.mod", "Dockerfile", "Cargo.toml", "libs.versions.toml"}
SCRIPT = (".gradle", ".gradle.kts")
# A Gradle build's own files, under its settings dir: every member builds against them.
GRADLE = ("settings.gradle*", "build.gradle*", "gradle.properties", "gradle/**")
GRADLE += ("gradlew*", "build-logic/**", "buildSrc/**")
# Its version catalog, whose moved entries test only the members whose scripts name them.
CATALOG = "gradle/libs.versions.toml"
# A glob a script names, and the literal directory before its first wildcard: without one
# (**/*.so, META-INF/** that is no directory here) it names no input.
WATCHED = re.compile(r"((?:[^/*?]+/)+)[^/]*[*?]")
SECTIONS = {"versions": "findVersion", "libraries": "find(?:Library|Dependency)"}
SECTIONS |= {"plugins": "findPlugin", "bundles": "findBundle"}
# A lookup the plan cannot follow: a computed alias, or a walk over the catalog.
OPAQUE = re.compile(
    r"\bfind(?:Library|Dependency|Plugin|Version|Bundle)\s*\(\s*(?![\"'])"
    r"|(?:[Ll]ibrary|[Pp]lugin|[Vv]ersion|[Bb]undle)Aliases\b"
)
UNAPPLIED = re.compile(r"\balias\s*\([^)]*\)\s*apply\s*\(?\s*false\b")
INCLUDE = re.compile(r"\binclude\s*\(?((?:\s*,?\s*[\"'][^\"'\n]*[\"'])+)")
# A string (its text in group 1 or 2, a ${...} template whole), else a comment: strings
# first, so a // or /* inside one is no comment.
CODE = re.compile(
    r"\"((?:[^\"\\\n$]|\\.|\$(?!\{)|\$\{[^}\n]*\})*)\"|'((?:[^'\\\n]|\\.)*)'"
    r"|//[^\n]*|/\*[\s\S]*?\*/"
)
TESTS = re.compile(r"(?:.*/)?src/(?:test|androidTest)/")
APPLY = re.compile(r"\b(?:id\s*\(?|plugin\s*[=:])\s*[\"']([^\"']+)")
# A precompiled script plugin's id is its file's name, under any package it declares.
PLUGIN = re.compile(
    r"(?:.*/)?src/main/(?:kotlin|groovy)/(?:.*/)?([^/]+)\.gradle(?:\.kts)?"
)
GLOB = {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}
TEST_FILE = re.compile(r"tests/(?:.*/)?(?:test_[^/\s]*|[^/\s]*_test)\.py")
# An import at any indent (a test's function-level ones too): its relative dots, the
# module, and what it takes from it.
IMPORT = re.compile(
    r"^[ \t]*(?:from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]*)"
    r"|import[ \t]+([^\n#;]+))",
    re.M,
)
# A slice's code, and its own tests, which call it through the app fixture.
SLICE_CODE = re.compile(r"src/[^/]+/api/([^/]+)/.*")
SLICE_TESTS = re.compile(r"tests/api/([^/]+)/.*")
# The factory's modules that compose the app from every slice.
COMPOSES = re.compile(
    r"src/[^/]+/(?:main|server|app_hooks|api/main|mcp/server|db/registry)\.py"
)
TMP = tempfile.TemporaryDirectory(prefix="plan-")
TIMES: list[float] = []


def name_of(p: str) -> str:
    return p.rpartition("/")[2]


def dir_of(p: str) -> str:
    return p.rpartition("/")[0]


def join(d: str, f: str) -> str:
    return f"{d}/{f}" if d else f


def within(p: str, d: str) -> bool:
    return not d or p == d or p.startswith(d + "/")


def rel(p: str, d: str) -> str:
    return p[len(d) + 1 :] if d else p


def dig(d: dict, *keys: str) -> dict:
    for k in keys:
        d = d.get(k, {})
    return d


def norm(req: str) -> str:
    m = re.match(r"\s*([A-Za-z0-9][A-Za-z0-9._-]*)", req)
    return re.sub(r"[-_.]+", "-", m.group(1)).lower() if m else ""


def cap(xs: list[str], n: int = 8) -> list[str]:
    return xs[:n] + [f"+{len(xs) - n} more"] * (len(xs) > n)


# A build or deploy job holds a slot, not memory (the image builds in Docker): the light pool,
# on the host that ships (`release`), since a summary or a branch's plan runs on any host's.
RUNNERS = ["self-hosted", "household", "light", "release"]


def runners(change: dict, key: str, table: str = "[tool.change]") -> list[str]:
    """The runner labels a `[tool.change]` table names for a job (`build_on`, `deploy_on`),
    else the household's."""
    labels = change.get(key, RUNNERS)
    if (
        not isinstance(labels, list)
        or not labels
        or not all(isinstance(x, str) and x for x in labels)
    ):
        raise SystemExit(f"plan: {table} {key} must be a list of runner labels")
    return labels


MAX_WORKERS = 8


def workers(change: dict) -> int:
    """The xdist workers a member's tests run on (`[tool.change] workers`), else two: each
    holds the app in memory, so a member raises it only for a measured footprint."""
    n = change.get("workers", 2)
    if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= MAX_WORKERS:
        raise SystemExit(
            f"plan: [tool.change] workers must be an integer 1-{MAX_WORKERS}"
        )
    return n


def repo_name(repo: str) -> str:
    return os.environ.get("GITHUB_REPOSITORY", "").rpartition("/")[2] or name_of(repo)


@functools.cache
def glob_re(pat: str) -> re.Pattern[str]:
    parts = re.split(r"(\*\*/|\*\*|\*|\?)", pat.strip("/").removeprefix("./"))
    return re.compile("".join(GLOB.get(s, re.escape(s)) for s in parts))


def copied(dockerfile: bytes) -> list[str]:
    """The build-context paths a Dockerfile's COPY, ADD and context bind mounts take, globs
    kept; a path it cannot resolve (a $variable) counts as the whole context."""
    out = []
    for line in re.sub(r"\\\n", " ", dockerfile.decode()).splitlines():
        words = line.split()
        if not words:
            continue
        if words[0].upper() == "RUN":
            for m in re.findall(r"--mount=(\S+)", line):
                opts = dict(o.partition("=")[::2] for o in m.split(","))
                if opts.get("type") == "bind" and "from" not in opts:
                    out.append(opts.get("source") or opts.get("src") or ".")
            continue
        if words[0].upper() not in ("COPY", "ADD"):
            continue
        if any(w.startswith("--from") for w in words):
            continue
        args = " ".join(w for w in words[1:] if not w.startswith("--"))
        srcs = json.loads(args)[:-1] if args.startswith("[") else args.split()[:-1]
        out += [s for s in srcs if "://" not in s]
    return ["." if "$" in s else posixpath.normpath(s.lstrip("/") or ".") for s in out]


def stem(s: str) -> str:
    """The directory a COPY source starts in, before any glob."""
    head = re.split(r"[*?[]", s)[0]
    return s if head == s else dir_of(head) or "."


def takes(p: str, s: str) -> bool:
    """COPY source s brings p into the image: p is s, under s, or under a path s's glob matches."""
    if (t := stem(s)) == s or "[" in s:
        return t == "." or within(p, t)
    parts = p.split("/")
    return any(
        glob_re(s).fullmatch("/".join(parts[:i])) for i in range(1, len(parts) + 1)
    )


def holds(s: str, path: str) -> bool:
    """COPY source s brings in some of the member directory at path."""
    return (t := stem(s)) == "." or within(t, path) or within(path, t)


def glob(p: str, pats) -> bool:
    return any(glob_re(g).fullmatch(p) for g in pats)


def pnpm_globs(text: str) -> list[str]:
    """The `packages:` globs of a pnpm-workspace.yaml, block or flow style."""
    m = re.search(
        r"^packages:[ \t]*(\[[^\]]*\])?[^\n]*\n?((?:[ \t]*(?:-.*|#.*)?\n?)*)",
        text,
        re.M,
    )
    if not m:
        return []
    if m.group(1):
        return re.findall(r"[^\s,'\"\[\]]+", m.group(1))
    return re.findall(r"^\s*-\s*['\"]?([^'\"\s#]+)", m.group(2), re.M)


def parse(raw: bytes) -> dict | str:
    """The TOML, or why it is not TOML."""
    try:
        return tomllib.loads(raw.decode())
    except (tomllib.TOMLDecodeError, UnicodeDecodeError) as e:
        return str(e)


def git(repo: str, *args: str) -> bytes:
    cmd = ["git", "-C", repo, "--literal-pathspecs", *args]
    return subprocess.run(cmd, capture_output=True, check=True).stdout


def resolve(repo: str, ref: str | None) -> str | None:
    """None for no base (absent or all zeros); a ref that names nothing is fatal."""
    if not ref or set(ref) == {"0"}:
        return None
    try:
        return git(repo, "rev-parse", "--verify", f"{ref}^{{commit}}").decode().strip()
    except subprocess.CalledProcessError:
        raise SystemExit(f"plan: {ref!r} is not a commit in {repo}") from None


@functools.cache
def tree(repo: str, sha: str) -> frozenset[str]:
    out = git(repo, "ls-tree", "-r", "-z", "--name-only", sha).decode()
    return frozenset(out.split("\0")) - {""}


@functools.cache
def diff(repo: str, base: str, head: str) -> tuple[str, ...]:
    out = git(repo, "diff", "--no-renames", "--name-only", "-z", base, head).decode()
    return tuple(p for p in out.split("\0") if p)


@functools.cache
def manifests(repo: str, sha: str) -> dict[str, bytes]:
    paths = sorted(
        p
        for p in tree(repo, sha)
        if name_of(p) in READ or p.endswith(SCRIPT) or p.endswith(DECLARED)
    )
    if not paths:
        return {}
    raw = git(repo, "archive", "--format=tar", sha, "--", *paths)
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        return {m.name: tar.extractfile(m).read() for m in tar if m.isfile()}


def reaches(repo: str, sha: str, d: str, changed: list[str]) -> list[str] | None:
    """The test files of the uv member at d that its changed paths can reach, relative to
    d, or None for its whole suite (also when they reach none, or every one). Its code is
    under src/, or in the packages at its root (a flat layout).

    A test is reached when its own imports, followed through the member's modules, reach a
    changed one; a slice's tests (tests/api/<slice>/) when a module of that slice is; any
    other test that loads the composed app when any change reaches the app; every test under a
    changed conftest.py or nearest changed test data. A change outside src/ and tests/ (a
    migration, the lock, a script), or to a module that composes the app, reaches it all.
    """
    pkgs = {
        rel(p, d).partition("/")[0]
        for p in tree(repo, sha)
        if within(p, d) and p.endswith("/__init__.py") and rel(p, d).count("/") == 1
    }
    roots = ("src", "tests", *pkgs)
    if any(f.partition("/")[0] not in roots or COMPOSES.fullmatch(f) for f in changed):
        return None
    py = sorted(
        rel(p, d)
        for p in tree(repo, sha)
        if p.endswith(".py") and within(p, d) and rel(p, d).partition("/")[0] in roots
    )
    tests = [f for f in py if TEST_FILE.fullmatch(f)]
    # A module the change deleted is still named by an import it left behind.
    mods = {
        f.removeprefix("src/")[:-3].replace("/", ".").removesuffix(".__init__"): f
        for f in {*py, *(f for f in changed if f.endswith(".py"))}
    }
    raw = git(repo, "archive", "--format=tar", sha, "--", *(join(d, f) for f in py))
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        text = {
            rel(t.name, d): tar.extractfile(t).read().decode(errors="replace")
            for t in tar
            if t.isfile()
        }
    users: dict[str, set[str]] = {}
    for f in py:
        # A conftest's fixtures hold the whole app: what a test takes of it is unknowable.
        if name_of(f) == "conftest.py":
            continue
        # A relative import starts from the module's package, or from the package itself.
        pkg = f.removeprefix("src/")[:-3].split("/")[:-1]
        for dots, frm, names, plain in IMPORT.findall(text.get(f, "")):
            if plain:
                targets = [t.split()[0] for t in plain.split(",") if t.strip()]
            else:
                up = len(dots) - 1
                if up > len(pkg):
                    continue
                parts = (pkg[: len(pkg) - up] if dots else []) + [
                    x for x in frm.split(".") if x
                ]
                taken = names.strip("()").replace("\n", " ").split(",")
                targets = [".".join(parts)] + [
                    ".".join([*parts, n.split()[0]]) for n in taken if n.strip()
                ]
            for t in targets:
                # Importing a module runs every package __init__ above it.
                parts = t.split(".")
                for i in range(1, len(parts) + 1):
                    if (m := mods.get(".".join(parts[:i]))) and m != f:
                        users.setdefault(m, set()).add(f)
    seen, whole = set(), set()
    for f in changed:
        if name_of(f) == "conftest.py":
            whole.add(dir_of(f))
        elif f.endswith(".py"):
            seen.add(f)
        elif not f.startswith("tests/"):
            # Data a package reads: the modules of its nearest package.
            p = dir_of(f)
            while p not in ("", "src") and join(p, "__init__.py") not in py:
                p = dir_of(p)
            if p in ("", "src"):
                return None
            seen.update(m for m in py if dir_of(m) == p)
        else:
            # Test data: the tests of the nearest directory holding some, short of tests/.
            p = dir_of(f)
            while p != "tests" and not any(dir_of(t) == p for t in tests):
                p = dir_of(p)
            if p == "tests":
                return None
            whole.add(p)

    def spread(todo: list[str]) -> None:
        while todo:
            f = todo.pop()
            # A test another imports lends it helpers: followed only when it changed itself.
            if COMPOSES.fullmatch(f) or (TEST_FILE.fullmatch(f) and f not in changed):
                continue
            for u in users.get(f, set()) - seen:
                seen.add(u)
                todo.append(u)

    spread(list(seen))
    if any(COMPOSES.fullmatch(f) for f in seen):
        # Every module that imports one that composes the app imports all of it: only the
        # tests outside a slice's own, and their helpers, which load the whole app, are
        # followed from them. A slice's tests call that slice, whatever app they build.
        loads = {
            u
            for c in py
            if COMPOSES.fullmatch(c)
            for u in users.get(c, ())
            if u.startswith("tests/") and not SLICE_TESTS.fullmatch(u)
        }
        spread(list(loads - seen))
        seen |= loads
    slices = {m[1] for f in seen if (m := SLICE_CODE.fullmatch(f))}
    out = [
        t
        for t in tests
        if t in seen
        or ((m := SLICE_TESTS.fullmatch(t)) and m[1] in slices)
        or any(within(t, w) for w in whole)
    ]
    return out if 0 < len(out) < len(tests) else None


def code(raw: bytes) -> str:
    """Gradle or JVM source with its comments gone, so a commented-out line names nothing."""
    text = raw.decode(errors="replace")
    return CODE.sub(lambda c: c[0] if c[0][0] in "\"'" else "", text)


@functools.cache
def scripts(repo: str, sha: str) -> dict[str, str]:
    return {p: code(v) for p, v in manifests(repo, sha).items() if p.endswith(SCRIPT)}


def entries(
    old: dict, new: dict, cats: set[str]
) -> list[tuple[str, re.Pattern]] | None:
    """For each version-catalog entry that resolves differently in new, what a script names
    it by; None when a part outside the four sections moved."""
    if any(
        old.get(k) != new.get(k) for k in (old.keys() | new.keys()) - SECTIONS.keys()
    ):
        return None
    o, n = ({s: t.get(s, {}) for s in SECTIONS} for t in (old, new))
    if not all(isinstance(v, dict) for t in (o, n) for v in t.values()):
        return None

    def ref(e) -> str | None:
        v = e.get("version") if isinstance(e, dict) else None
        return v.get("ref") if isinstance(v, dict) else None

    def segs(alias: str) -> list[str]:
        return re.split(r"[-_.]", alias)

    hit = {
        s: {a for a in o[s].keys() | n[s].keys() if o[s].get(a) != n[s].get(a)}
        for s in SECTIONS
    }
    for s in ("libraries", "plugins"):
        hit[s] |= {
            a for t in (o, n) for a, e in t[s].items() if ref(e) in hit["versions"]
        }
    libs = {tuple(segs(a)) for a in hit["libraries"]}
    hit["bundles"] |= {
        b
        for t in (o, n)
        for b, e in t["bundles"].items()
        if isinstance(e, list)
        and libs & {tuple(segs(x)) for x in e if isinstance(x, str)}
    }
    dot, cat = r"\s*\.\s*", "(?:" + "|".join(map(re.escape, sorted(cats))) + ")"
    out = []
    for s, aliases in hit.items():
        for a in sorted(aliases):
            via = "" if s == "libraries" else s + "."
            parts = [re.escape(x) for x in segs(a)]
            accessor = (
                r"\b" + cat + dot + via.replace(".", dot) + dot.join(parts) + r"(?!\w)"
            )
            lookup = (
                r"\b" + SECTIONS[s] + r"\s*\(\s*[\"']" + "[-_.]".join(parts) + "[\"']"
            )
            label = f"catalog libs.{via}{'.'.join(segs(a))}"
            out.append((label, re.compile(f"{accessor}|{lookup}")))
    # A plugin is applied by its id too, from a convention plugin or the kotlin() shorthand.
    ids = {
        e.get("id") if isinstance(e, dict) else str(e).partition(":")[0]
        for t in (o, n)
        for a, e in t["plugins"].items()
        if a in hit["plugins"]
    }
    for i in sorted(x for x in ids if isinstance(x, str) and x):
        short = i.removeprefix("org.jetbrains.kotlin.")
        pat = "[\"']" + re.escape(i) + "[\"']"
        if short != i:
            pat += r"|\bkotlin\s*\(\s*[\"']" + re.escape(short) + "[\"']"
        out.append((f"catalog plugin {i}", re.compile(pat)))
    return out


@functools.cache
def workdir(repo: str, sha: str) -> str:
    root = os.path.join(TMP.name, sha)
    for p, raw in manifests(repo, sha).items():
        if name_of(p) in ("pyproject.toml", "uv.lock", ".python-version"):
            os.makedirs(os.path.join(root, dir_of(p)), exist_ok=True)
            with open(os.path.join(root, p), "wb") as f:
                f.write(raw)
    return root


@functools.cache
def export(
    repo: str, sha: str, lock: str, name: str | None, group: str | None
) -> str | None:
    """uv's own answer to "which third-party set does this member resolve to".

    A package's runtime set with every extra (an image installs some); never the
    root's default groups, which ride along otherwise and moved every member when
    one gained a sibling. A group member compares its group; name=None is the
    lock root's dev group.
    """
    cwd = os.path.join(workdir(repo, sha), lock)
    if not os.path.exists(os.path.join(cwd, "uv.lock")):
        return None
    started = time.monotonic()
    pick = (
        ["--package", name, "--no-default-groups", "--all-extras"]
        if name
        else ["--only-dev"]
    )
    r = subprocess.run(
        ["uv", "export", "--frozen", "--no-hashes", "--no-header", "--no-annotate"]
        + ["--no-emit-workspace", *(["--only-group", group] if group else pick)],
        cwd=cwd,
        capture_output=True,
        text=True,
        env={**os.environ, "UV_OFFLINE": "1"},
    )
    TIMES.append(time.monotonic() - started)
    return r.stdout if r.returncode == 0 else None


@dataclass(eq=False)
class Member:
    name: str
    path: str
    toolchain: str
    lock: str | None  # the directory of the lockfile it resolves from
    reads: tuple[str, ...] = ()
    # Its dependency groups' too: a test harness is a library.
    deps: frozenset[str] = frozenset()
    runtime: frozenset[str] = frozenset()  # what it ships with
    group: str | None = None  # a lockless excluded member's root dependency group
    library: bool = False
    deploy: str = "none"
    mcp: bool = False  # it ships a wheel for the hosts that follow the index, whatever its deploy
    change: dict | None = None  # its [tool.change] table
    # A Gradle include's script with the convention plugins it applies, and their paths.
    script: str | None = None
    applies: tuple[str, ...] = ()
    # Globs its Gradle script names (a test task's inputs): a match tests it, never its users.
    watches: tuple[str, ...] = ()


def discover(
    repo: str, sha: str, bases: tuple[str, ...] = ()
) -> tuple[list[Member], dict]:
    files, paths = manifests(repo, sha), tree(repo, sha)
    parsed = {
        dir_of(p): parse(v) for p, v in files.items() if name_of(p) == "pyproject.toml"
    }
    tomls = {d: t for d, t in parsed.items() if isinstance(t, dict)}
    locks = {dir_of(p) for p in paths if name_of(p) == "uv.lock"}

    def taken(d: str) -> bool:
        """A workspace root, or a dir a workspace root's members take."""
        for r in locks | {""}:
            ws = dig(tomls.get(r, {}), "tool", "uv", "workspace")
            if d == r or (within(d, r) and glob(rel(d, r), ws.get("members", []))):
                return True
        return False

    # A template is skipped; a member or a workspace root fails the plan, which would
    # otherwise drop it, and with a root every member it names, in silence.
    for d, err in sorted((d, t) for d, t in parsed.items() if isinstance(t, str)):
        where = join(d, "pyproject.toml")
        if taken(d):
            raise SystemExit(
                f"plan: {where} is a member or a workspace root, and not TOML: {err}"
            )
        print(f"plan: skipping unparseable {where}: {err}", file=sys.stderr)
    found: dict[str, Member] = {}

    def uv(d: str, lock: str | None, excluded: bool = False) -> Member:
        proj, change = tomls[d].get("project", {}), dig(tomls[d], "tool", "change")
        reqs = [*proj.get("dependencies", [])]
        reqs += sum(proj.get("optional-dependencies", {}).values(), [])
        runtime = frozenset(map(norm, reqs))
        reqs += [
            r
            for g in tomls[d].get("dependency-groups", {}).values()
            for r in g
            if isinstance(r, str)
        ]
        reads = change.get("reads", [])
        reads = (reads,) if isinstance(reads, str) else tuple(reads)
        name = proj.get("name") or name_of(d) or repo_name(repo)
        group = change.get("group") if excluded else None
        lock = lock if group or not excluded else None
        return Member(
            name,
            d,
            "uv",
            lock,
            reads,
            frozenset(map(norm, reqs)),
            runtime,
            group,
            change=change,
        )

    # Deepest lock first, so a nested project with its own lock owns its directory.
    for root in sorted(locks | {""}, key=len, reverse=True):
        cfg, lock = tomls.get(root, {}), root if root in locks else None
        ws = dig(cfg, "tool", "uv", "workspace")
        for d in tomls:
            if (
                d != root
                and within(d, root)
                and glob(rel(d, root), ws.get("members", []))
            ):
                # An excluded dir (mcp-servers' embedded images) is still a member.
                found.setdefault(
                    d, uv(d, lock, glob(rel(d, root), ws.get("exclude", [])))
                )
        if "project" in cfg and (lock is not None or not root):
            found.setdefault(root, uv(root, lock))

    for root in sorted(dir_of(p) for p in paths if name_of(p) == "pnpm-lock.yaml"):
        if join(root, "package.json") not in files:
            continue
        dirs = [root]
        # A settings-only pnpm-workspace.yaml (no `packages:`) leaves the root the member.
        if pats := pnpm_globs(
            files.get(join(root, "pnpm-workspace.yaml"), b"").decode()
        ):
            keep = [g for g in pats if g[0] != "!"]
            drop = [g[1:] for g in pats if g[0] == "!"]
            pkgs = [dir_of(f) for f in files if name_of(f) == "package.json"]
            dirs = [d for d in pkgs if d != root and within(d, root)]
            dirs = [
                d
                for d in dirs
                if glob(rel(d, root), keep) and not glob(rel(d, root), drop)
            ]
        for d in dirs:
            pkg = json.loads(files[join(d, "package.json")])
            # package.json's "change" key is pyproject's [tool.change]: reads are repo paths its tests read.
            reads = (pkg.get("change") or {}).get("reads", [])
            reads = (reads,) if isinstance(reads, str) else tuple(reads)
            found.setdefault(
                d,
                Member(
                    pkg.get("name") or name_of(d) or repo_name(repo),
                    d,
                    "pnpm",
                    root,
                    reads,
                    change=pkg.get("change") or None,
                ),
            )

    for p in sorted(p for p in paths if name_of(p) == "go.mod"):
        d = dir_of(p)
        mod = re.search(r"^module\s+\"?([^\s\"]+)", files[p].decode(), re.M)
        last = name_of(re.sub(r"/v\d+$", "", mod.group(1))) if mod else ""
        found.setdefault(d, Member(last or name_of(d) or repo_name(repo), d, "go", d))

    # A Cargo workspace root, or a crate no workspace above it takes, owns all below it.
    crates = {
        dir_of(p): parse(v) for p, v in files.items() if name_of(p) == "Cargo.toml"
    }
    spaces = [d for d, t in crates.items() if isinstance(t, dict) and "workspace" in t]
    for d, t in sorted(crates.items()):
        top = not any(within(d, w) for w in spaces)
        if isinstance(t, str) and top:
            raise SystemExit(
                f"plan: {join(d, 'Cargo.toml')} is a member, and not TOML: {t}"
            )
        if isinstance(t, dict) and ("workspace" in t or ("package" in t and top)):
            # A Tauri crate shares its frontend's name, so a taken name falls to the dir's.
            name = dig(t, "package").get("name")
            if not name or name in {m.name for m in found.values()}:
                name = name_of(d) or repo_name(repo)
            found.setdefault(d, Member(name, d, "cargo", d))

    # A Gradle build's members are its includes, at the dirs Gradle gives them by default,
    # and its included builds, whose own includes are none.
    texts = scripts(repo, sha)
    settings = sorted(p for p in texts if name_of(p).startswith("settings.gradle"))
    builds = r"\bincludeBuild\(\s*[\"']([^\"']+)"
    nested = {
        posixpath.normpath(join(dir_of(p), b)): dir_of(p)
        for p in settings
        for b in ("build-logic", "buildSrc", *re.findall(builds, texts[p]))
    }
    plugins = {}
    for p, text in texts.items():
        top = max((n for n in nested if within(p, n)), key=len, default=None)
        if top and (m := PLUGIN.fullmatch(p)):
            pkg = re.search(r"(?m)^\s*package\s+([\w.]+)", text)
            plugins[f"{pkg[1]}.{m[1]}" if pkg else m[1]] = (text, top, p)

    def applied(text: str) -> dict[str, tuple[str, str, str]]:
        """The convention plugins a script applies, through the plugins they apply."""
        seen, todo = {}, [text]
        while todo:
            for i in APPLY.findall(todo.pop()):
                if i in plugins and i not in seen:
                    seen[i] = plugins[i]
                    todo.append(plugins[i][0])
        return seen

    # An input deleted or moved at head still exists at a base.
    known = paths.union(*(tree(repo, b) for b in bases if settings))
    dirs = (
        {p[:i] for p in known for i, c in enumerate(p) if c == "/"} if settings else ()
    )
    for p in settings:
        root, text = dir_of(p), texts[p]
        # Named by its path, since two builds may each include a build-logic; one included
        # from outside its parent's tree has a leg that cannot find the parent.
        parent = nested.get(root)
        if parent is not None and within(root, parent):
            found.setdefault(
                root, Member(root.replace("/", "-"), root, "gradle", parent)
            )
        elif parent is not None:
            print(f"plan: skipping {root}, included from outside it", file=sys.stderr)
        if any(within(root, n) for n in nested):
            continue
        if re.search(r"\bprojectDir\s*=(?!=)", text):
            raise SystemExit(
                f"plan: {p} moves a projectDir, which the plan does not follow"
            )
        incs = [
            g.lstrip(":")
            for a in INCLUDE.findall(text)
            for g in re.findall(r"[\"']([^\"']*)[\"']", a)
        ]
        # The typesafe accessor: projects.core.designSystem is :core:design-system.
        acc = {
            re.sub(r"[-_]+(\w)", lambda c: c[1].upper(), g.replace(":", ".")): g
            for g in incs
        }
        for g in incs:
            d = join(root, g.replace(":", "/"))
            f = join(d, "build.gradle")
            text = texts.get(f) or texts.get(f + ".kts", "")
            conv = applied(text).values()
            text = "\n".join([text, *(t for t, _, _ in conv)])
            # Its inputs: its build's included builds, and any path outside it that a literal
            # (no URL or coordinate) names from it, its build's root or a plugin's build.
            named = [
                (b, s)
                for c in CODE.finditer(text)
                if (s := c[1] or c[2]) and ":" not in s
                for b in {d, root, *(top for _, top, _ in conv)}
            ]
            near = {n for n, r in nested.items() if r == root}
            near |= {posixpath.normpath(join(b, s)) for b, s in named}
            # A CMakeLists.txt stands for its CMake project: the dir it builds.
            near = {dir_of(t) if name_of(t) == "CMakeLists.txt" else t for t in near}

            def built(t: str, d: str = d, root: str = root) -> bool:
                """t is the member's own, or its build's: other rules answer it."""
                return within(t, d) or (
                    within(t, root) and glob(rel(t, root) + "/" * (t in dirs), GRADLE)
                )

            reads = tuple(
                t + "/**" * (t in dirs)
                for t in sorted(near)
                if (t in known or t in dirs) and not (within(d, t) or built(t))
            )
            watches = tuple(
                sorted(
                    {
                        posixpath.normpath(join(b, s))
                        for b, s in named
                        if (w := WATCHED.match(s))
                        and (at := posixpath.normpath(join(b, w[1]))) in dirs
                        and not built(at)
                    }
                )
            )
            uses = re.findall(
                r"\bproject\(\s*(?:path\s*[=:]\s*)?[\"']:?([^\"']+)", text
            )
            uses += [
                i
                for a, i in acc.items()
                if re.search(rf"\bprojects\.{re.escape(a)}(?!\.?\w)", text)
            ]
            deps = frozenset(norm(u.replace(":", "-")) for u in uses)
            found.setdefault(
                d,
                Member(
                    g.replace(":", "-"),
                    d,
                    "gradle",
                    root,
                    reads,
                    deps,
                    script=text,
                    applies=tuple(p for _, _, p in conv),
                    watches=watches,
                ),
            )

    # A repo with no manifest declares its test command; its one member is the whole tree.
    if DECLARED in files:
        decl = parse(files[DECLARED])
        test = decl.get("test") if isinstance(decl, dict) else None
        if not isinstance(test, str) or not test.strip():
            raise SystemExit(f"plan: {DECLARED} needs `test = \"<command>\"`: {decl}")
        if found:
            raise SystemExit(
                f"plan: {DECLARED} is for a repo with no manifest, and this has "
                f"members: {sorted(m.name for m in found.values())}"
            )
        if "test_on" in decl:
            runners(decl, "test_on", DECLARED)
        found[""] = Member(repo_name(repo), "", "command", "", (DECLARED,), change=decl)

    # A member directory in a toolchain the plan does not know declares its own test beside
    # the recognised members, and is tested when a change reaches it.
    for p in sorted(files):
        d = dir_of(dir_of(p))
        if not p.endswith("/" + DECLARED) or not d:
            continue
        decl = parse(files[p])
        test = decl.get("test") if isinstance(decl, dict) else None
        if not isinstance(test, str) or not test.strip():
            raise SystemExit(f"plan: {p} needs `test = \"<command>\"`: {decl}")
        if d in found:
            raise SystemExit(f"plan: {p} is beside a manifest member, {found[d].name}")
        if "test_on" in decl:
            runners(decl, "test_on", p)
        found[d] = Member(d.replace("/", "-"), d, "command", "", (p,), change=decl)

    members = sorted(found.values(), key=lambda m: m.path)
    names = [m.name for m in members]
    twins = [f"{m.name} ({m.path or '.'})" for m in members if names.count(m.name) > 1]
    if twins:
        raise SystemExit(f"plan: members share a name, which keys a leg: {twins}")
    sources = [
        s for c in tomls.values() for s in dig(c, "tool", "uv", "sources").items()
    ]
    sourced = {
        norm(n) for n, s in sources if isinstance(s, dict) and s.get("workspace")
    }
    change = dig(tomls.get("", {}), "tool", "change")
    for m in members:
        key = norm(m.name)
        used = any(key in o.deps for o in members if o is not m)
        m.library = m.toolchain == "uv" and key in sourced and used
        # A group member resolves from the root lock and has no uv.lock for mcp.sh's wheel.
        m.mcp = join(m.path, "server_config.json") in paths and not m.group
        if m.path and join(m.path, "Dockerfile") in paths:
            m.deploy = "image"
        elif m.mcp:
            m.deploy = "mcp"
        elif m.toolchain == "uv" and change.get("publish") == "wheels":
            m.deploy = "wheel"
    pin = change.get("pin", [])
    if not isinstance(pin, list) or set(pin) - {m.name for m in members if m.deploy == "wheel"}:
        raise SystemExit(f'plan: [tool.change] pin must name wheel members (publish = "wheels"): {pin}')
    skip = change.get("skip", [])
    if not isinstance(skip, list) or not all(isinstance(g, str) for g in skip):
        raise SystemExit(f"plan: [tool.change] skip must be a list of path globs: {skip}")
    return [m for m in members if not glob(m.path, skip)], change


def rolled_member(members: list[Member], want: str) -> str:
    """The member a roll names: by its name, else by its directory's, when one has it."""
    if any(m.name == want for m in members):
        return want
    hits = sorted(m.name for m in members if name_of(m.path) == want)
    if len(hits) == 1:
        return hits[0]
    why = f"is ambiguous: {hits}" if hits else "names no member"
    raise SystemExit(f"plan: --roll {want!r} {why}")


def plan(
    repo: str,
    head: str,
    bases: list[str],
    roll: str = "",
    sources: tuple[str, ...] = (),
    fast: bool = False,
    whole: tuple[str, ...] = (),
) -> dict:
    repo = os.path.abspath(repo)
    if not (head := resolve(repo, head)):
        raise SystemExit(f"plan: head is not a commit in {repo}")
    own = {
        k: resolve(repo, v) for k, _, v in (b.partition("=") for b in bases if "=" in b)
    }
    default = resolve(repo, next((b for b in reversed(bases) if "=" not in b), None))
    members, change = discover(
        repo, head, tuple(b for b in {default, *own.values()} if b)
    )
    # A root image production runs from source: its live revision dates its environment, the
    # base of its build alone, never of a member's tests (its code is live at every push).
    live = {i: own.pop(i) for i in sources if i in own}
    names = {m.name for m in members}
    rolled = {r.strip() for r in roll.split(",") if r.strip()}
    every = rolled == {"all"}
    rolled = names if every else {rolled_member(members, r) for r in sorted(rolled)}
    by_depth = sorted(members, key=lambda m: -len(m.path))
    lock_dirs = {m.lock for m in members if m.lock is not None} | {""}

    def owner(p: str) -> Member | None:
        return next((m for m in by_depth if within(p, m.path)), None)

    def tests_only(p: str, o: Member | None) -> bool:
        """p is in the tests of o, a Gradle member: no change its users build against."""
        return bool(o and o.toolchain == "gradle" and TESTS.match(rel(p, o.path)))

    def build_wide(p: str, m: Member) -> bool:
        return (
            m.toolchain == "gradle"
            and within(p, m.lock)
            and glob(rel(p, m.lock), GRADLE)
            and not tests_only(p, owner(p))
        )

    def used(m: Member) -> list[Member]:
        """The Gradle members m uses, transitively: its build compiles their source."""
        build = {
            norm(o.name): o
            for o in members
            if o.toolchain == "gradle" and o.lock == m.lock
        }
        seen, todo = [m], [m]
        while todo:
            new = [o for k in todo.pop().deps if (o := build.get(k)) and o not in seen]
            seen, todo = seen + new, todo + new
        return seen[1:]

    def gradle_own(p: str) -> bool:
        """p is a Gradle build's own file, never a root project's that encloses the build."""
        return any(build_wide(p, o) for o in members)

    @functools.cache
    def catalog(root: str, base: str) -> dict[Member, list[str]] | None:
        """The includes of the Gradle build at root that name a catalog entry moved since
        base, through their script or a convention plugin they apply, with what each names.
        None when the move is not attributable: a catalog that is not TOML, a part outside
        its four sections, a computed lookup, or an entry named anywhere else in the build
        (build-logic's own dependencies, a root script), which every member builds against."""
        old, new = (
            parse(manifests(repo, s).get(join(root, CATALOG), b""))
            for s in (base, head)
        )
        if not isinstance(old, dict) or not isinstance(new, dict):
            return None
        texts = {
            p: UNAPPLIED.sub("", t)
            for p, t in scripts(repo, head).items()
            if within(p, root)
        }
        # The catalogs its settings declare: create("x") { from(...) }, or Groovy's x { from(...) }.
        named = r"\bcreate\s*\(\s*[\"'](\w+)[\"']|\b(\w+)\s*\{\s*from\s*\("
        cats = {"libs"} | {
            a or b
            for p, t in texts.items()
            if name_of(p).startswith("settings.gradle")
            for a, b in re.findall(named, t)
        }
        if (pats := entries(old, new, cats)) is None:
            return None
        gradle = [o for o in members if o.toolchain == "gradle" and o.lock == root]
        own = {
            join(o.path, f)
            for o in gradle
            if o.script is not None
            for f in ("build.gradle", "build.gradle.kts")
        }
        applied = {p for o in gradle for p in o.applies}
        for p, t in texts.items():
            if OPAQUE.search(t) or (
                p not in own and p not in applied and any(r.search(t) for _, r in pats)
            ):
                return None
        # An included build's other sources (a binary convention plugin) name it unseen.
        nested = [o.path for o in gradle if o.script is None]
        needles = {re.split(r"[-_.]", label)[-1] for label, _ in pats}
        needles |= {"Aliases", *(f"find{k}" for k in ("Library", "Dependency"))}
        needles |= {f"find{k}" for k in ("Plugin", "Version", "Bundle")}
        if nested:
            cmd = ["git", "-C", repo, "--literal-pathspecs", "grep", "-l", "-I", "-F"]
            cmd += [a for n in sorted(needles) for a in ("-e", n)]
            r = subprocess.run([*cmd, head, "--", *nested], capture_output=True)
            if r.returncode > 1:
                raise SystemExit(f"plan: git grep failed: {r.stderr.decode()}")
            for line in r.stdout.decode().splitlines():
                p = line.partition(":")[2]
                if p.endswith(SCRIPT):
                    continue
                t = code(git(repo, "show", f"{head}:{p}"))
                if OPAQUE.search(t) or any(r.search(t) for _, r in pats):
                    return None
        hits = {
            o: [label for label, r in pats if r.search(UNAPPLIED.sub("", o.script))]
            for o in gradle
            if o.script is not None
        }
        return {o: labels for o, labels in hits.items() if labels}

    def consumed(p: str) -> bool:
        """A pin, type-check setting, lock-dir manifest or Gradle build file: other rules answer it."""
        n = name_of(p)
        return (
            n in PINS or n in TYPECHECK or (n in PROJECT and dir_of(p) in lock_dirs)
        ) or any(build_wide(p, m) for m in members)

    def repo_level(p: str) -> bool:
        """A non-ignored path outside every member that no other rule consumes."""
        return not (
            IGNORED.fullmatch(p)
            or glob(p, change.get("skip", []))
            or owner(p)
            or consumed(p)
            or p == "Dockerfile"
        )

    def lock_touched(m: Member, paths: tuple[str, ...]) -> bool:
        if m.toolchain != "uv" or m.lock is None:
            return False
        lock = join(m.lock, "uv.lock")
        return any(
            p == lock or (name_of(p) == "pyproject.toml" and within(p, m.lock))
            for p in paths
        )

    @functools.cache
    def settings_moved(d: str, base: str) -> bool:
        """Workspace root d's pyproject.toml moved in what neither the lock nor a root
        member's own leg answers for: its tool settings and uv's default groups."""

        def rest(sha: str) -> dict | str:
            t = parse(manifests(repo, sha).get(join(d, "pyproject.toml"), b""))
            if isinstance(t, dict):
                for k in ("project", "build-system", "dependency-groups"):
                    t.pop(k, None)
                tool = dig(t, "tool")
                # uv.lock does not record default-groups, yet every leg's sync installs them.
                uv = tool.pop("uv", {})
                if "default-groups" in uv:
                    tool["uv"] = {"default-groups": uv["default-groups"]}
            return t

        return rest(base) != rest(head)

    def package_manager(sha: str) -> str | None:
        raw = manifests(repo, sha).get("package.json")
        return json.loads(raw).get("packageManager") if raw else None

    @functools.cache
    def newer(base: str | None) -> bool:
        """The live artefact's commit descends from head: shipping head rolls it back."""
        if base is None or base == head:
            return False
        cmd = ["git", "-C", repo, "merge-base", "--is-ancestor", head, base]
        return subprocess.run(cmd, capture_output=True).returncode == 0

    def lines(text: str | None) -> frozenset[str]:
        return frozenset((text or "").splitlines())

    @functools.cache
    def graph(lock: str, sha: str) -> dict[str, dict]:
        """uv.lock's packages by name, a forked resolution's entries merged."""
        out: dict[str, dict] = {}
        for p in tomllib.loads(
            manifests(repo, sha)[join(lock, "uv.lock")].decode()
        ).get("package", []):
            e = out.setdefault(
                norm(p["name"]), {"dependencies": [], "optional-dependencies": {}}
            )
            e["dependencies"] += p.get("dependencies", [])
            for k, v in p.get("optional-dependencies", {}).items():
                e["optional-dependencies"].setdefault(k, []).extend(v)
        return out

    @functools.cache
    def declared(m: Member, sha: str, deep: bool = True) -> frozenset[str]:
        """The pins a member declares: its own third-party requirements and, when deep, what
        each names, read from the lock's graph (a deeper chain, an api-client's shared base,
        is that package's to answer for). A moved pin is then the declarer's to test, and
        its users ship on it without a test leg: the fleet runs what the lock says."""
        mine = lines(export(repo, sha, m.lock, m.name, m.group))
        raw = manifests(repo, sha).get(join(m.lock, "uv.lock"))
        if m.group or raw is None:
            return mine
        pkgs = graph(m.lock, sha)
        own = {norm(o.name) for o in members if o.lock == m.lock}
        seen = {r for r in m.runtime if r not in own}
        for n in [*seen] if deep else []:
            deps = pkgs.get(n, {})
            for d in [
                *deps.get("dependencies", []),
                *sum(deps.get("optional-dependencies", {}).values(), []),
            ]:
                seen.add(norm(d["name"]))
        return frozenset(l for l in mine if norm(l) in seen)

    def carries(m: Member) -> list[Member]:
        """The library members m ships with, transitively: the legs its deploy waits on."""
        seen, todo = [], [m]
        while todo:
            t = todo.pop()
            new = [
                o
                for o in members
                if o.library
                and o is not m
                and o not in seen
                and norm(o.name) in t.runtime
                and o.lock == m.lock
            ]
            seen, todo = seen + new, todo + new
        return seen

    @functools.cache
    def covered(m: Member, base: str) -> tuple[frozenset[str], frozenset[str]]:
        """The (added, removed) lines of the full sets of the library members m waits on
        whose own requirements moved: those legs test it, and m ships none of them red. A
        pin one hop below another member's requirement (api-common, below every api-client)
        is carried, tested by no leg of its own, only when such a leg reaches it."""
        added, removed = set(), set()
        for o in carries(m):
            if o.group or declared(o, base, False) == declared(o, head, False):
                continue
            old, new = (export(repo, s, o.lock, o.name, None) for s in (base, head))
            if old is not None and new is not None:
                added |= lines(new) - lines(old)
                removed |= lines(old) - lines(new)
        return frozenset(added), frozenset(removed)

    def reached(m: Member, base: str) -> bool:
        """Every line m's set gained or lost is one a library it waits on gained or lost."""
        old, new = (
            lines(export(repo, s, m.lock, m.name, m.group)) for s in (base, head)
        )
        added, removed = covered(m, base)
        return new - old <= added and old - new <= removed

    @functools.cache
    def orphaned(lock: str, base: str) -> bool:
        """The lock moved a set yet no member declares any of it (a pin deeper than their
        requirements name): nobody's test answers for it, so every member it reaches tests."""
        ms = [o for o in members if o.lock == lock and o.toolchain == "uv"]
        return any(lock_moved(o, base) for o in ms) and all(
            declared(o, base) == declared(o, head) for o in ms
        )

    @functools.cache
    def toolchain_moved(lock: str, base: str) -> bool:
        """The root dev group moved in a pin no member's runtime set carries: pytest, ruff,
        not a library a member declares, which that member's own leg answers for."""

        def runtime(sha: str) -> frozenset[str]:
            return frozenset().union(
                *(
                    lines(export(repo, sha, o.lock, o.name, None))
                    for o in members
                    if o.lock == lock and o.toolchain == "uv" and not o.group
                )
            )

        old, new = (lines(export(repo, s, lock, None, None)) for s in (base, head))
        return bool((old ^ new) - runtime(base) - runtime(head))

    @functools.cache
    def changed_in(base: str) -> frozenset[Member]:
        """The members a diff changes for their users: an owned path outside its tests, or an
        input it reads (a CMake source, a codegen file), which is built into it."""
        paths = diff(repo, base, head)
        owned = {
            o
            for p in paths
            if (o := owner(p)) and not IGNORED.fullmatch(p) and not tests_only(p, o)
        }
        builds = {o.lock for o in members if o.toolchain == "gradle"}
        named = {
            o
            for r in builds
            if join(r, CATALOG) in paths
            for o in catalog(r, base) or {}
        }
        return frozenset(
            owned | named | {o for o in members if any(glob(p, o.reads) for p in paths)}
        )

    def lock_moved(m: Member, base: str) -> str | None:
        """Why m's third-party set at head is not base's, as uv exports it; None if it is."""
        old, new = (export(repo, s, m.lock, m.name, m.group) for s in (base, head))
        if old is None or new is None:
            return f"lock: export failed at {'base' if old is None else 'head'}"
        if old != new:
            return f"lock: {f'group {m.group}' if m.group else 'runtime set'} moved"
        return None

    def environment(base: str, ms: list[Member]) -> list[str]:
        """What a source-run image holds besides the app's code, moved since base: its
        Dockerfile, .dockerignore or smoke, a system-package list anywhere, or a member's
        runtime set."""
        paths = diff(repo, base, head)
        hits = [
            p
            for p in paths
            if p in (SMOKE, "Dockerfile", ".dockerignore") or name_of(p) == SYSTEM
        ]
        hits += [
            f"{m.name} {why}"
            for m in ms
            if lock_touched(m, paths) and (why := lock_moved(m, base))
        ]
        return cap(hits)

    @functools.cache
    def pinned(sha: str) -> frozenset[str]:
        """The members the root's [tool.change] pin names at sha."""
        root = parse(manifests(repo, sha).get("pyproject.toml", b""))
        return frozenset(dig(root, "tool", "change").get("pin", []) if isinstance(root, dict) else [])

    @functools.cache
    def evaluate(
        m: Member, base: str | None
    ) -> tuple[bool, bool, tuple[str, ...], tuple[str, ...]]:
        """(test, ship, reasons, owned) for one member against one base: owned is the paths
        it owns that moved when nothing else (a pin, its lock, a read) tests it."""
        if base is None:
            # Deploy only on positive evidence: no base tests all, or only the roll.
            return (False, False, (), ()) if rolled else (True, False, ("no base",), ())
        paths = diff(repo, base, head)
        lock = join(m.lock, "uv.lock") if m.lock is not None else None
        mine = [
            p
            for p in paths
            if not IGNORED.fullmatch(p)
            and owner(p) is m
            and p != lock
            and (m.toolchain == "gradle" or not gradle_own(p))
        ]
        ship = any(not within(p, join(m.path, "tests")) for p in mine)
        pins = [
            p for p in paths if PINS.get(name_of(p)) == m.toolchain and p not in mine
        ]
        why = [f"pin {p}" for p in pins if within(m.path, dir_of(p))]
        carried = False  # its set moved only in pins a workspace dependency declares
        globs = m.reads + m.watches
        tests = [f"reads {p}" for p in cap([p for p in paths if glob(p, globs)])]
        if m.toolchain == "pnpm":
            # pnpm has no lock-aware selector, so a workspace lock marks every package.
            if m.lock != m.path and join(m.lock, "pnpm-lock.yaml") in paths:
                why.append(f"lock {join(m.lock, 'pnpm-lock.yaml')}")
            moved = package_manager(base) != package_manager(head)
            if moved and owner("package.json") is not m:
                why.append("package.json packageManager")
        if m.toolchain == "gradle":
            # A catalog whose moved entries the plan follows tests only the members naming them.
            cat = join(m.lock, CATALOG)
            named = catalog(m.lock, base) if cat in paths else None
            wide = [
                p
                for p in paths
                if build_wide(p, m)
                and not IGNORED.fullmatch(p)
                and (named is None or p != cat)
            ]
            touched = changed_in(base)
            tests += [f"build {p}" for p in cap(wide)]
            tests += cap((named or {}).get(m, []))
            tests += cap(sorted(f"uses {u.name}" for u in used(m) if u in touched))
        if m.toolchain in ("cargo", "gradle", "command"):
            # Each leg runs inside the repo root's flake shell.
            tests += [f"flake {p}" for p in paths if p in ("flake.nix", "flake.lock")]
        if lock_touched(m, paths):
            if moved := lock_moved(m, base):
                if (
                    moved.startswith("lock: export failed")
                    or declared(m, base, False) != declared(m, head, False)
                    or orphaned(m.lock, base)
                    or not reached(m, base)
                ):
                    why.append(moved)
                else:
                    carried = True
            # A workspace setting (pytest, mypy, tool.change) tests it, ships nothing.
            conf = join(m.lock, "pyproject.toml")
            if conf in paths and conf not in mine and settings_moved(m.lock, base):
                tests.append(f"{conf} settings moved")
            # The dev toolchain is tested with every member but deployed with none.
            if not m.group and toolchain_moved(m.lock, base):
                tests.append("lock: dev group moved")
        # wheel.sh stamps a pinned member from its pinned siblings and the pin list too.
        if m.name in pinned(head):
            ship = ship or m.name not in pinned(base) or any(
                norm(o.name) in m.deps for o in changed_in(base)
            )
        test = bool(mine or why or tests)
        # What the lock says is what runs: a carried pin ships the member, tests it not.
        ship = (ship or bool(why) or carried) and not newer(base)
        held = (
            ("base descends from head: not shipped",)
            if (test or carried) and newer(base)
            else ()
        )
        note = ("lock: carried pin moved, ship only",) if carried and not test else ()
        owned = () if why or tests else tuple(mine)
        return test, ship, (*cap(mine), *why, *tests, *note, *held), owned

    # An image member whose [tool.change] context reaches outside its dir builds what its
    # Dockerfile takes from there: those sources, repo-relative, and the members they hold.
    image_srcs = {
        m: tuple(
            posixpath.normpath(join(m.change["context"], s))
            for s in copied(manifests(repo, head)[join(m.path, "Dockerfile")])
        )
        for m in members
        if m.deploy == "image" and (m.change or {}).get("context")
    }
    held_by = {
        m: [o for o in members if o is not m and any(holds(s, o.path) for s in srcs)]
        for m, srcs in image_srcs.items()
    }

    def image_takes(m: Member, base: str) -> list[str]:
        root = posixpath.normpath(m.change["context"])
        srcs = image_srcs[m]
        hits = []
        for p in diff(repo, base, head):
            o = owner(p)
            if o is m or not any(takes(p, s) for s in srcs):
                continue
            if within(p, join(o.path, "tests") if o else "tests") or tests_only(p, o):
                continue
            if IGNORED.fullmatch(p):
                if any(s != root and takes(p, s) for s in srcs):
                    hits.append(f"image takes {p}")
            elif not (glob(p, change.get("skip", [])) or consumed(p)):
                hits.append(f"image takes {p}")
            elif name_of(p) == "uv.lock" and m.toolchain == "uv" and m.lock is None and not glob(p, change.get("skip", [])):
                # No lock export answers for this member.
                hits.append(f"image takes {p}; no [tool.change] group says what it installs")
        return hits

    artefacts = []
    if "Dockerfile" in tree(repo, head):
        # The root image holds the members its Dockerfile copies from the context.
        srcs = copied(manifests(repo, head)["Dockerfile"])
        image = str(change.get("image") or repo_name(repo)).lower()
        held = [
            m
            for m in members
            if (m.deploy == "mcp" and not m.path or m.deploy not in ("image", "mcp"))
            and any(holds(s, m.path) for s in srcs)
        ]
        artefacts.append((image, held, srcs))
    if stray := set(sources) - {i for i, *_ in artefacts}:
        raise SystemExit(f"plan: --source names no root image: {sorted(stray)}")
    if stray := set(whole) - {i for i, *_ in artefacts}:
        raise SystemExit(f"plan: --whole names no root image: {sorted(stray)}")
    kept = {m for image, ms, _ in artefacts if image in whole for m in ms}
    base_for = {m: own.get(m.name, default) for m in members}
    for image, ms, _ in artefacts:
        base_for |= {m: own[image] for m in ms if image in own and m.name not in own}

    TIMES.clear()
    started = time.monotonic()
    jobs = {
        (b, m.lock, m.name, m.group)
        for m, b in base_for.items()
        if b and lock_touched(m, diff(repo, b, head))
    }
    jobs |= {(b, lock, None, None) for b, lock, _, group in jobs if not group}
    jobs |= {
        (live[image], m.lock, m.name, m.group)
        for image, ms, _ in artefacts
        if image in live
        for m in ms
        if lock_touched(m, diff(repo, live[image], head))
    }
    jobs |= {(head, *j[1:]) for j in jobs}
    for sha in {j[0] for j in jobs}:
        workdir(repo, sha)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda j: export(repo, *j), jobs))
    wall = time.monotonic() - started

    out, reasons, shipped = [], {}, set()
    for m in members:
        test, ship, why, owned = evaluate(m, base_for[m])
        if m in image_srcs and base_for[m] and (taken := image_takes(m, base_for[m])):
            ship = ship or not newer(base_for[m])
            why = (*why, *cap(taken))
        if m.name in rolled:
            test, ship, why = True, not newer(base_for[m]), (*why, "roll")
        # A fast run (a pull request's) checks: a type check, and of a uv member's tests those
        # its change reaches; one that reaches none to select (a lock, a migration, a
        # composing module, a dependency's move) tests whole. main's own run tests it all. A Gradle
        # member holds a unit of its two-unit pool for any check, so it waits for main; a
        # declared command is the repo's own check, and a member live at landing tests whole.
        quick = fast and test and m.name not in rolled and m not in kept
        select = None
        if quick and m.toolchain == "gradle":
            test, quick, why = False, False, (*why, "gradle: main's run tests it")
        elif quick and m.toolchain == "command":
            quick = False
        elif quick:
            if m.toolchain == "uv":
                select = owned and reaches(
                    repo, head, m.path, [rel(p, m.path) for p in owned]
                )
                quick = bool(select)
            why = (
                *why,
                f"scoped: {len(select)} test files reach it"
                if select
                else "tests whole: no narrower selection reaches the change"
                if not quick
                else "checks only: main's run tests it",
            )
        # Tested for a glob it watches and unchanged for its users: none of them is reached
        # through it, which a reused pass (lib.sh tested) reads from `dependents`.
        watched = bool(
            (b := base_for[m])
            and m not in changed_in(b)
            and any(glob(p, m.watches) for p in diff(repo, b, head))
        )
        if why:
            reasons[m.name] = list(why)
        if ship:
            shipped.add(m.name)
        row = {
            k: getattr(m, k) for k in ("name", "path", "toolchain", "library", "deploy", "mcp")
        }
        out.append(
            row
            | {
                "test": test,
                "deploy_now": ship and m.deploy != "none",
                "build_on": runners(m.change or {}, "build_on"),
                "deploy_on": runners(m.change or {}, "deploy_on"),
                "workers": workers(m.change or {}),
                "fast": quick,
                "select": " ".join(select or ()),
                **(
                    {
                        "test_on": runners(
                            m.change,
                            "test_on",
                            join(m.path, DECLARED) if m.toolchain == "command" else "[tool.change]",
                        )
                    }
                    if "test_on" in (m.change or {})
                    else {}
                ),
                "base": base_for[m],
                "dependents": [
                    o.name
                    for o in members
                    if o is not m and o.lock == m.lock and norm(m.name) in o.deps
                    if not watched
                ],
                # The members that ship it, so ship only once it passed. Never a dependency
                # group's user: mcp-common's tests mount servers that use it, so each waited.
                "carried_by": [
                    o.name
                    for o in members
                    if o is not m
                    and (
                        (o.lock == m.lock and norm(m.name) in o.runtime)
                        or m in held_by.get(o, ())
                    )
                ],
            }
        )

    out_artefacts = []
    for image, ms, srcs in artefacts:
        source = image in sources
        base = live.get(image) if source else own.get(image, default)
        # A source-run image ships no member, so only a roll of everything rebuilds it;
        # one running an unknown revision builds, since its environment is unknown too.
        why = [m.name for m in ms if m.name in rolled and (every or not source)]
        if source:
            why = (environment(base, ms) if base else ["no live revision"]) + why
        elif base is not None:
            paths = diff(repo, base, head)
            hits = [
                p
                for p in paths
                if p in (SMOKE, "Dockerfile")
                or (repo_level(p) and not within(p, "tests"))
                # An ignored path (docs) the image names, not one it reaches through `.`.
                or (
                    IGNORED.fullmatch(p) and any(s != "." and takes(p, s) for s in srcs)
                )
            ]
            why = cap(hits) + [
                m.name for m in ms if m.name in rolled or evaluate(m, base)[1]
            ]
        else:
            # A root MCP server is the image: with no base it builds, as it ships.
            why += [m.name for m in ms if m.deploy == "mcp"]
        build = bool(why) and not newer(base)
        if why:
            reasons[f"image:{image}"] = (
                why if build else [*why, "base descends from head: not built"]
            )
        elif source:
            reasons[f"image:{image}"] = ["runs from source; no image input moved"]
        out_artefacts.append(
            {
                "image": image,
                "members": [m.name for m in ms],
                "build": build,
                "source": source,
                "build_on": runners(change, "build_on"),
                "deploy_on": runners(change, "deploy_on"),
            }
        )

    paths = diff(repo, default, head) if default else ()
    repo_paths = (
        [p for p in paths if repo_level(p)]
        if default
        else ([] if rolled else ["no base"])
    )
    typecheck = [p for p in paths if name_of(p) in TYPECHECK and owner(p) is None]
    if repo_paths:
        reasons["repo_suites"] = cap(repo_paths)
        if fast and not every:
            reasons["repo_suites"].append("main's run runs them")
            repo_paths = []
    if typecheck:
        reasons["typecheck_all"] = typecheck
    legs = [o["name"] for o in out if o["test"]]
    print(
        f"plan: {len(TIMES)} uv exports, {sum(TIMES):.2f}s summed, {wall:.2f}s wall",
        file=sys.stderr,
    )
    return {
        "members": out,
        "legs": legs,
        "libraries": [m.name for m in members if m.library and m.name in shipped],
        "artefacts": out_artefacts,
        "repo_suites": bool(repo_paths),
        "typecheck_all": bool(typecheck),
        "changed_members": ",".join(legs),
        "reasons": reasons,
    }


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--repo", required=True)
    ap.add_argument("--head", required=True)
    ap.add_argument("--base", action="append", default=[], help="SHA, or member=SHA")
    ap.add_argument("--roll", default="", help="'all' or a comma list of member or directory names")
    ap.add_argument(
        "--source",
        action="append",
        default=[],
        help="a root image production runs from source: built only for its environment",
    )
    ap.add_argument(
        "--fast",
        action="store_true",
        help="a pull request's run: its members check, and main's run tests them",
    )
    ap.add_argument(
        "--whole",
        action="append",
        default=[],
        help="a root image live at landing with no put-back of a red main: tested whole",
    )
    args = ap.parse_args(argv)
    print(
        json.dumps(
            plan(
                args.repo,
                args.head,
                args.base,
                args.roll,
                tuple(args.source),
                args.fast,
                tuple(args.whole),
            )
        )
    )


if __name__ == "__main__":
    main()

"""An update re-creates no migration the app removed or already tracks, and delivers the new ones."""

import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
TASK = next(
    t
    for t in yaml.safe_load((ROOT / "copier.yaml").read_text())["_tasks"]
    if "alembic/versions" in "".join(t["command"])
)


def _migration(path: Path, rev: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f'revision: str = "{rev}"\n')


def _commit(repo: Path, message: str) -> None:
    identity = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    subprocess.run(["git", "add", "."], cwd=repo, check=True)
    subprocess.run(["git", *identity, "commit", "-qm", message], cwd=repo, check=True)


def test_only_what_is_new_to_the_app_arrives(tmp_path: Path) -> None:
    factory = tmp_path / "factory"
    shipped = factory / "template/backend/alembic/versions"
    _migration(shipped / "20260929_1200_ccc333_removed.py", "ccc333")
    _migration(shipped / "20260930_1400_ddd444_kept.py", "ddd444")
    _commit(factory, "old")
    subprocess.run(["git", "tag", "v1"], cwd=factory, check=True)

    app = tmp_path / "app"
    versions = app / "backend/alembic/versions"
    _migration(versions / "20260930_1400_ddd444_kept.py", "ddd444")
    _migration(versions / "20261005_1800_aaa111_own_name.py", "aaa111")
    (app / ".copier-answers.yml").write_text("_commit: v1\n")
    _commit(app, "app")
    (app / ".copier-answers.yml").write_text("_commit: v2\n")
    _migration(versions / "20260929_1200_ccc333_removed.py", "ccc333")
    _migration(versions / "20260930_1400_aaa111_factory_name.py", "aaa111")
    _migration(versions / "20261101_0000_bbb222_new.py", "bbb222")

    fill = {"{{ _copier_conf.src_path }}": str(factory), "{{ _copier_conf.answers_file }}": ".copier-answers.yml"}
    subprocess.run([fill.get(a, a) for a in TASK["command"]], cwd=app, check=True)

    assert sorted(p.name for p in versions.iterdir()) == [
        "20260930_1400_ddd444_kept.py",
        "20261005_1800_aaa111_own_name.py",
        "20261101_0000_bbb222_new.py",
    ]


def test_inert_in_a_temporary_copy_with_no_commit(tmp_path: Path) -> None:
    file = tmp_path / "backend/alembic/versions/20260929_1200_ccc333_any.py"
    _migration(file, "ccc333")
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    subprocess.run(TASK["command"], cwd=tmp_path, check=True)
    assert file.exists()

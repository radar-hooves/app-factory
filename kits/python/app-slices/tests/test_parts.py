"""One part, one listing: an app mounting some of the parts, run from the built wheel.

Each app is a process of its own, as this suite's carries every part's tables and a `users`
on the one MetaData.
"""

import json
import os
import shutil
import subprocess
import sys
import textwrap
import uuid
import zipfile
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import Engine, create_engine, text

KIT = Path(__file__).resolve().parents[1]
PARTS = ["chores", "dashboards", "rate_limit", "settings"]
SHARED = "3f9a1c7d52e8"

ENV = textwrap.dedent(
    """
    from alembic import context

    context.configure(connection=context.config.attributes["connection"], transaction_per_migration=True)
    with context.begin_transaction():
        context.run_migrations()
    """
)

# An app that holds the shared revision and, of the kit's tables, chores' alone: no `users`.
BASELINE = textwrap.dedent(
    f"""
    import sqlalchemy as sa
    from alembic import op

    revision = "{SHARED}"
    down_revision = None


    def _at(name, **kwargs):
        return sa.Column(name, sa.DateTime(timezone=True), **kwargs)


    def upgrade():
        op.create_table(
            "chores",
            sa.Column("name", sa.String(100), primary_key=True),
            _at("next_due", nullable=False),
            _at("silence_raised_at"),
        )
        op.create_table(
            "chore_runs",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("chore", sa.String(100), nullable=False),
            sa.Column("trigger", sa.String(16), nullable=False),
            sa.Column("actor", sa.String(255)),
            _at("started_at", nullable=False),
            _at("ended_at"),
            sa.Column("outcome", sa.String(16), nullable=False),
            sa.Column("note", sa.Text()),
        )
        op.create_index("ix_chore_runs_chore_started_at", "chore_runs", ["chore", sa.text("started_at DESC")])
    """
)

# What an app does: import the models of the parts it mounts, upgrade, and compare.
APP = textwrap.dedent(
    """
    import importlib, json, os, sys

    from alembic import command
    from alembic.autogenerate import compare_metadata
    from alembic.config import Config
    from alembic.migration import MigrationContext
    from app_slices.db import metadata
    from sqlalchemy import create_engine, inspect

    for part in sys.argv[1:]:
        importlib.import_module(f"app_slices.{part}.models")
    config = Config("alembic.ini")
    with create_engine(os.environ["APP_DATABASE_URL"]).connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "heads")
        context = MigrationContext.configure(connection)
        print(json.dumps({
            "package": importlib.import_module("app_slices").__file__,
            "diff": [str(difference) for difference in compare_metadata(context, metadata)],
            "tables": sorted(inspect(connection).get_table_names()),
            "imported": sorted(m.split(".")[1] for m in sys.modules if m.startswith("app_slices.") and m.endswith(".models")),
            "modelled": sorted(metadata.tables),
        }))
    """
)


@pytest.fixture(scope="module")
def wheel(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """The built wheel, unpacked as an install lays it out."""
    out = tmp_path_factory.mktemp("wheel")
    uv = shutil.which("uv")
    assert uv
    subprocess.run([uv, "build", "--wheel", "--out-dir", str(out), str(KIT)], check=True, capture_output=True)
    [built] = out.glob("*.whl")
    with zipfile.ZipFile(built) as archive:
        archive.extractall(out / "site")
    return out / "site"


@pytest.fixture
def database(engine: Engine) -> Iterator[str]:
    name = f"parts_{uuid.uuid4().hex[:8]}"
    admin = create_engine(engine.url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    yield engine.url.set(database=name).render_as_string(hide_password=False)
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
    admin.dispose()


def _run(site: Path, root: Path, script: str, *args: str, **env: str) -> str:
    done = subprocess.run(
        [sys.executable, "-c", script, *args],
        cwd=root,
        env={**os.environ, "PYTHONPATH": str(site), **env},
        capture_output=True,
        text=True,
    )
    assert done.returncode == 0, done.stderr[-3000:]
    return done.stdout


def _app(root: Path, database: str, site: Path, *mounted: str) -> dict[str, list[str]]:
    """Run an app that mounts `mounted`: its ini lists their branches and its registry their models."""
    (root / "alembic/versions").mkdir(parents=True, exist_ok=True)
    (root / "alembic/env.py").write_text(ENV)
    (root / "alembic/versions/baseline.py").write_text(BASELINE)
    locations = "".join(f"\n    app_slices:{part}/migrations" for part in mounted)
    (root / "alembic.ini").write_text(
        "[alembic]\nscript_location = alembic\npath_separator = newline\n"
        f"version_locations =\n    %(here)s/alembic/versions{locations}\n"
    )
    ran: dict[str, list[str]] = json.loads(_run(site, root, APP, *mounted, APP_DATABASE_URL=database))
    assert str(ran["package"]).startswith(str(site))
    return ran


def _revision(site: Path, part: str, table: str) -> None:
    (site / "app_slices" / part / "migrations" / f"{table}.py").write_text(
        textwrap.dedent(
            f"""
            import sqlalchemy as sa
            from alembic import op

            revision = "{table}"
            down_revision = None
            branch_labels = ("{part}",)
            depends_on = "{SHARED}"


            def upgrade():
                op.create_table("{table}", sa.Column("id", sa.Integer(), primary_key=True))
            """
        )
    )


def test_an_app_mounting_chores_alone_has_chores_alone_and_nothing_to_autogenerate(
    wheel: Path, database: str, tmp_path: Path
) -> None:
    ran = _app(tmp_path, database, wheel, "chores")
    assert ran["diff"] == []
    assert ran["tables"] == ["alembic_version", "chore_runs", "chores"]
    assert ran["imported"] == ["chores"]


@pytest.mark.parametrize(
    ("part", "tables"),
    [
        ("chores", ["chore_runs", "chores"]),
        ("dashboards", ["dashboards"]),
        ("rate_limit", ["rate_limit_counters"]),
        ("settings", ["setting_changes", "setting_overrides"]),
    ],
)
def test_one_parts_models_bring_no_other_parts(wheel: Path, tmp_path: Path, part: str, tables: list[str]) -> None:
    script = f"import app_slices.{part}.models; from app_slices.db import metadata; print(sorted(metadata.tables))"
    assert _run(wheel, tmp_path, script).strip() == str(tables)


def test_a_parts_revision_reaches_the_apps_that_list_it_and_no_other(
    wheel: Path, database: str, tmp_path: Path
) -> None:
    site = tmp_path / "site"
    shutil.copytree(wheel, site)
    _revision(site, "chores", "chores_probe")
    _revision(site, "settings", "settings_probe")

    one = _app(tmp_path / "app", database, site, "chores")
    assert "chores_probe" in one["tables"] and "settings_probe" not in one["tables"]

    # The same database, its app now mounting a second part: the two branches upgrade together.
    _revision(site, "rate_limit", "rate_limit_probe")
    both = _app(tmp_path / "app", database, site, "chores", "rate_limit")
    assert {"chores_probe", "rate_limit_probe"} <= set(both["tables"])
    assert "settings_probe" not in both["tables"]


def test_two_parts_pending_revisions_apply_in_one_upgrade(wheel: Path, database: str, tmp_path: Path) -> None:
    site = tmp_path / "site"
    shutil.copytree(wheel, site)
    _revision(site, "chores", "chores_probe")
    _revision(site, "rate_limit", "rate_limit_probe")

    ran = _app(tmp_path / "app", database, site, "chores", "rate_limit")
    assert {"chores_probe", "rate_limit_probe"} <= set(ran["tables"])


def test_production_imports_need_no_pytest(wheel: Path, tmp_path: Path) -> None:
    script = textwrap.dedent(
        """
        import importlib, pkgutil, sys

        sys.modules["pytest"] = None
        import app_slices

        for module in pkgutil.walk_packages(app_slices.__path__, "app_slices."):
            if module.name.rsplit(".", 1)[-1] != "wiring":
                importlib.import_module(module.name)
        """
    )
    _run(wheel, tmp_path, script)

"""A start on a database a newer build migrated: what `entrypoint.sh` asks `app_slices.rollback`."""

import os
import subprocess
import sys
import textwrap
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import Engine, create_engine, text

# An image's models: a table, one in a schema of its own, and a model mapped onto a view.
APP = textwrap.dedent(
    """
    import os

    from sqlalchemy import create_engine
    from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


    class Base(DeclarativeBase):
        pass


    class Item(Base):
        __tablename__ = "items"
        id: Mapped[int] = mapped_column(primary_key=True)
        name: Mapped[str]


    class Note(Base):
        __tablename__ = "notes"
        __table_args__ = {"schema": "side"}
        id: Mapped[int] = mapped_column(primary_key=True)


    class Total(Base):
        __tablename__ = "totals"
        id: Mapped[int] = mapped_column(primary_key=True)


    def get_engine():
        return create_engine(os.environ["APP_DATABASE_URL"])
    """
)

SCHEMA = (
    "CREATE TABLE items (id serial PRIMARY KEY, name varchar NOT NULL)",
    "CREATE SCHEMA side",
    "CREATE TABLE side.notes (id serial PRIMARY KEY)",
    "CREATE VIEW totals AS SELECT count(*)::int AS id FROM items",
    "CREATE TABLE alembic_version (version_num varchar(32) PRIMARY KEY)",
    "INSERT INTO alembic_version VALUES ('from_a_newer_build')",
)


@pytest.fixture
def database(engine: Engine) -> Iterator[Engine]:
    """A database holding exactly what the models describe, at a revision no image here carries."""
    name = f"rollback_{uuid.uuid4().hex[:8]}"
    admin = create_engine(engine.url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    made = create_engine(engine.url.set(database=name))
    with made.begin() as connection:
        for statement in SCHEMA:
            connection.execute(text(statement))
    yield made
    made.dispose()
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
    admin.dispose()


def _start(database: Engine, root: Path, *changes: str) -> tuple[int, str]:
    with database.begin() as connection:
        for statement in changes:
            connection.execute(text(statement))
    (root / "image.py").write_text(APP)
    done = subprocess.run(
        [sys.executable, "-m", "app_slices.rollback", "image:Base", "image:get_engine"],
        cwd=root,
        env={**os.environ, "APP_DATABASE_URL": database.url.render_as_string(hide_password=False)},
        capture_output=True,
        text=True,
    )
    return done.returncode, done.stderr


def test_a_rollback_starts_and_says_no_migration_ran(database: Engine, tmp_path: Path) -> None:
    code, said = _start(
        database,
        tmp_path,
        "ALTER TABLE items ADD COLUMN newer text",
        "ALTER TABLE items ALTER COLUMN name TYPE text",
        "CREATE TABLE newer (id int PRIMARY KEY)",
    )
    assert code == 0, said
    assert "ERROR app_slices.rollback: This image is behind the database" in said
    assert "no migration ran, this app's own included" in said


@pytest.mark.parametrize(
    ("change", "named"),
    [
        ("ALTER TABLE items DROP COLUMN name CASCADE", "column items.name"),
        ("DROP TABLE side.notes", "table side.notes"),
    ],
)
def test_an_unapplied_migration_of_this_image_refuses_the_start_naming_it(
    database: Engine, tmp_path: Path, change: str, named: str
) -> None:
    code, said = _start(database, tmp_path, change)
    assert code == 1, said
    assert f"it lacks what this image needs: {named}." in said
    assert "Fix forward" in said

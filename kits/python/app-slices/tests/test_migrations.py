"""The package's Alembic branch, run from an app's `alembic.ini` as the factory stamps it.

The baseline below is this package's tables as every app already holds them. A model changed here
without a revision in its part's `migrations/` leaves a difference after `upgrade heads`.
"""

import shutil
import textwrap
import uuid
from collections.abc import Iterator
from pathlib import Path

import app_slices
import app_slices.chores.models
import app_slices.dashboards.models
import app_slices.rate_limit.models
import app_slices.settings.models  # -- every part's models, onto the metadata
import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from app_slices.db import KitBase, metadata
from sqlalchemy import Engine, create_engine, text

INI = Path(__file__).resolve().parents[4] / "template/backend/alembic.ini.jinja"
#: The last revision every app holds, which the branch depends on.
SHARED = "3f9a1c7d52e8"

ENV = textwrap.dedent(
    """
    from alembic import context

    context.configure(connection=context.config.attributes["connection"], transaction_per_migration=True)
    with context.begin_transaction():
        context.run_migrations()
    """
)

# A new app's squashed history: one file carrying the shared id.
BASELINE = textwrap.dedent(
    f'''
    import sqlalchemy as sa
    from alembic import op
    from sqlalchemy.dialects.postgresql import JSONB

    revision = "{SHARED}"
    down_revision = None
    branch_labels = None
    depends_on = None


    def _at(name, **kwargs):
        return sa.Column(name, sa.DateTime(timezone=True), **kwargs)


    def _stamps():
        return [_at(name, server_default=sa.text("now()"), nullable=False) for name in ("created_at", "updated_at")]


    def upgrade():
        op.create_table("users", sa.Column("id", sa.Uuid(), primary_key=True))
        op.create_table(
            "rate_limit_counters",
            sa.Column("key", sa.Text(), primary_key=True),
            sa.Column("count", sa.BigInteger(), nullable=False),
            _at("expires_at", nullable=False),
        )
        op.create_index("ix_rate_limit_counters_expires_at", "rate_limit_counters", ["expires_at"])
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
        op.create_table(
            "setting_overrides",
            sa.Column("key", sa.String(255), primary_key=True),
            sa.Column("value", JSONB(), nullable=False),
            sa.Column("updated_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            *_stamps(),
        )
        op.create_table(
            "setting_changes",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("key", sa.String(255), nullable=False),
            sa.Column("old_value", JSONB()),
            sa.Column("new_value", JSONB(), nullable=False),
            sa.Column("changed_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            sa.Column("changed_by_machine", sa.String(255)),
            _at("changed_at", server_default=sa.text("now()"), nullable=False),
        )
        op.create_index("ix_setting_changes_key", "setting_changes", ["key"])
        op.create_table(
            "dashboards",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("surface", sa.String(100), nullable=False),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("position", sa.Integer(), nullable=False),
            sa.Column("layout", JSONB(), nullable=False),
            sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
            *_stamps(),
        )
        op.create_index("ix_dashboards_user_id_surface_position", "dashboards", ["user_id", "surface", "position"])
    '''
)


@pytest.fixture
def empty(engine: Engine) -> Iterator[Engine]:
    name = f"migrations_{uuid.uuid4().hex[:8]}"
    admin = create_engine(engine.url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    database = create_engine(engine.url.set(database=name))
    yield database
    database.dispose()
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
    admin.dispose()


def _app(root: Path) -> Config:
    (root / "alembic/versions").mkdir(parents=True)
    (root / "alembic/env.py").write_text(ENV)
    (root / "alembic/versions/baseline.py").write_text(BASELINE)
    shutil.copy(INI, root / "alembic.ini")
    return Config(root / "alembic.ini")


def test_upgrading_an_app_gives_it_the_tables_the_models_describe(
    empty: Engine, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `script_location` is relative, as in an app, where alembic runs from `backend/`.
    monkeypatch.chdir(tmp_path)
    config = _app(tmp_path)
    ours = {mapper.local_table.description for mapper in KitBase.registry.mappers}
    with empty.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "heads")
        context = MigrationContext.configure(
            connection, opts={"include_object": lambda _, name, kind, *__: name in ours if kind == "table" else True}
        )
        differences = compare_metadata(context, metadata)
    assert differences == []


def test_each_parts_branch_hangs_off_the_shared_revision(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(tmp_path)
    script = ScriptDirectory.from_config(_app(tmp_path))
    revisions = list(script.walk_revisions())
    kit = Path(app_slices.__file__).parent
    shipped = sorted(kit.glob("*/migrations"))
    assert [path.parent.name for path in shipped] == ["chores", "dashboards", "rate_limit", "settings"]
    for directory in shipped:
        own = [r for r in revisions if Path(r.path).parent == directory]
        roots = [r for r in own if r.down_revision is None]
        assert len(roots) == bool(own)
        for revision in roots:
            assert (revision.branch_labels, revision.dependencies) == ({directory.parent.name}, SHARED)
        assert all(r.dependencies is None for r in own if r.down_revision is not None)

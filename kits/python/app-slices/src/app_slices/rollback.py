"""Whether this image can serve a database a newer one migrated.

`entrypoint.sh` runs it where `alembic upgrade heads` cannot locate the database's
revision: one version table holds every branch, so no migration runs at all, this
image's own included. What it cannot serve is a database lacking a table or column
its models need; extra ones are what a rollback looks like.

    python -m app_slices.rollback <package>.db.registry:Base <package>.db.session:get_engine
"""

import importlib
import logging
import sys
from typing import Any

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, MetaData, inspect

logger = logging.getLogger("app_slices.rollback")


def missing(connection: Connection, metadata: MetaData) -> list[str]:
    """Every table and column `metadata` has and the database lacks."""
    schemas = {table.schema for table in metadata.tables.values()}
    context = MigrationContext.configure(
        connection,
        opts={
            "include_schemas": any(schemas),
            "include_name": lambda name, kind, _: kind != "schema" or name in schemas,
        },
    )
    lacked = []
    # A change to a column arrives as a nested list: it is there, so it is not looked at.
    for difference in compare_metadata(context, metadata):
        if difference[0] == "add_table":
            table = difference[1]
            # A model mapped onto a view is no table to autogenerate, and is there.
            if not inspect(connection).has_table(table.name, schema=table.schema):
                lacked.append(f"table {table.fullname}")
        elif difference[0] == "add_column":
            _, schema, table_name, column = difference
            lacked.append(f"column {f'{schema}.' if schema else ''}{table_name}.{column.name}")
    return sorted(lacked)


def _load(spec: str) -> Any:
    module, _, name = spec.partition(":")
    return getattr(importlib.import_module(module), name)


def main(base: str, engine: str) -> int:
    """Return 1 where the database lacks what these models need, else 0; log either at ERROR."""
    logging.basicConfig(format="%(levelname)s %(name)s: %(message)s")
    metadata = _load(base).metadata
    with _load(engine)().connect() as connection:
        lacked = missing(connection, metadata)
    if lacked:
        logger.error(
            "Refusing to start: the database is at a revision this image does not carry, so no migration ran, "
            "and it lacks what this image needs: %s. Fix forward with a newer image, or downgrade with the "
            "newer image first.",
            ", ".join(lacked),
        )
        return 1
    logger.error(
        "This image is behind the database (a rollback): no migration ran, this app's own included. "
        "Starting, as the database lacks no table or column this image needs."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(*sys.argv[1:]))

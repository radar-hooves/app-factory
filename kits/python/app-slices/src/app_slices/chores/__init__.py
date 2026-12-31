"""Chores: functions an app runs once per period across every process it runs.

Mount: construct one `Chores` in the app, include `chores.router(...)`, call
`chores.register_tool(...)` and enter `chores.lifespan(app)`. Add: a `Chore` in
what `declared` returns. Tables: `models` in `db/registry.py`, and `migrations` in
`alembic.ini`. Design:
`app-factory docs/design/chores.md`.
"""

from app_slices.chores.declaration import At, Chore, current_stopping
from app_slices.chores.errors import ChoresError, ConflictError, NotFoundError
from app_slices.chores.runner import AlertSink, Chores

__all__ = [
    "AlertSink",
    "At",
    "Chore",
    "Chores",
    "ChoresError",
    "ConflictError",
    "NotFoundError",
    "current_stopping",
]

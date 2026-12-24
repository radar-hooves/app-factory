"""What an app declares to run on a period: a `Chore`, and the rules a declaration must meet.

An app lists its own in `app_hooks.CHORES`; the factory's are declared beside
the code that needs them (`api/agent/chores.py`). `runner.declared()` joins
them and refuses to start the app on a bad one.
"""

import asyncio
import re
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from cronsim import CronSim, CronSimError

NAME_PATTERN = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
MAX_NAME_LENGTH = 100


@dataclass(frozen=True, slots=True)
class At:
    """A wall-clock schedule: a five-field cron expression, read in the app's `display_timezone`."""

    cron: str

    def after(self, moment: datetime, zone: ZoneInfo) -> datetime:
        """The first slot after `moment`, in UTC."""
        # Inside a repeated hour cronsim can answer with a time already past.
        slots = (slot.astimezone(UTC) for slot in CronSim(self.cron, moment.astimezone(zone)))
        return next(slot for slot in slots if slot > moment)


@dataclass(frozen=True, slots=True)
class Chore:
    """One function the app runs once per `period` (an interval, or `At` a time), across every process it runs.

    `run_once` takes no arguments and returns the run's note: what it did, or
    why it did nothing. A sync one runs in a thread, never on the event loop;
    an async one is awaited on the loop of the process that claimed it (the
    agent slice's sweeps are async). It opens its own session with
    `get_session_factory()`.

    `kind`, `acts` and `autonomy` are the self-management index's facts for the
    chore: its class (`operational` or `application`), whether it changes
    anything (False: it notifies only), and the R ladder (R0 read-only, R1
    recommend, R2 auto-fix bounded).

    `margin` is how long a run may stay unfinished, after it was due or started,
    before the chore is called silent; declare more for a run that takes longer.
    """

    name: str
    run_once: Callable[[], str | None] | Callable[[], Awaitable[str | None]]
    period: timedelta | At
    purpose: str
    kind: Literal["operational", "application"]
    acts: bool
    autonomy: Literal["R0", "R1", "R2"]
    margin: timedelta = timedelta(hours=1)


# The event that stops this process's `runner.supervise`, held here so a chore can
# read it without importing the runner, which imports the chores that need it.
_stopping: asyncio.Event | None = None


def set_stopping(event: asyncio.Event | None) -> None:
    """Record the event that stops this process's supervisor; `runner.supervise` owns it."""
    global _stopping
    _stopping = event


def current_stopping() -> asyncio.Event:
    """The event that stops this process's supervisor, for a chore that should end early; never set when none runs."""
    return _stopping or asyncio.Event()


def validate(chores: Iterable[Chore]) -> None:
    """Refuse a name that is malformed or declared twice, a period or margin that is not positive, and a bad `At`.

    Raises:
        RuntimeError: naming the chore and the fault.
    """
    seen: set[str] = set()
    for chore in chores:
        if len(chore.name) > MAX_NAME_LENGTH or not NAME_PATTERN.fullmatch(chore.name):
            raise RuntimeError(
                f"chore {chore.name!r}: the name must be lowercase words joined by hyphens, "
                f"at most {MAX_NAME_LENGTH} characters"
            )
        if chore.name in seen:
            raise RuntimeError(f"chore {chore.name!r} is declared twice")
        seen.add(chore.name)
        if chore.margin <= timedelta(0):
            raise RuntimeError(f"chore {chore.name!r}: the margin must be greater than zero")
        if isinstance(chore.period, At):
            _validate_cron(chore.name, chore.period.cron)
        elif chore.period <= timedelta(0):
            raise RuntimeError(f"chore {chore.name!r}: the period must be greater than zero")


def _validate_cron(name: str, cron: str) -> None:
    # cronsim also takes a sixth, seconds, field.
    if len(cron.split()) != 5:
        raise RuntimeError(f"chore {name!r}: {cron!r} is not a five-field cron expression")
    try:
        CronSim(cron, datetime.now(UTC))
    except CronSimError as exc:
        raise RuntimeError(f"chore {name!r}: {cron!r} is not a cron expression: {exc}") from exc

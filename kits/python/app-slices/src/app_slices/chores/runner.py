"""Runs every declared chore once per period or `At` slot across every process of the app.

An advisory lock alone would let each of five workers take its turn, so the
period is the database's: `chores.next_due` is advanced by one atomic UPDATE on
the database clock, and the process whose UPDATE returns a row runs the chore.
Two session advisory locks, on independent connections for the whole run, keep
two runs of one chore from overlapping even when one connection drops. Taking
both permits recovery of an unfinished run (`app-factory docs/design/chores.md`).

Every process watches every chore for silence (owed a finished run for longer
than its margin), so the alarm never depends on the run it watches.

`supervise` depends on the engine and session factory alone: an app's own worker
process joins the same claim with `await chores.supervise(stopping)`.
"""

import asyncio
import contextlib
import datetime
import inspect
import logging
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable, Iterable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Protocol, cast
from zoneinfo import ZoneInfo

from fastapi import APIRouter, FastAPI, params
from fastmcp import FastMCP
from sqlalchemy import Connection, Engine, delete, func, literal_column, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app_slices.chores import routes, tool
from app_slices.chores.declaration import At, Chore, set_stopping, validate
from app_slices.chores.errors import ConflictError, NotFoundError
from app_slices.chores.models import (
    FAILED,
    HAND,
    INTERRUPTED,
    RUNNING,
    SCHEDULE,
    SUCCEEDED,
    ChoreRun,
    ChoreState,
)

logger = logging.getLogger(__name__)

#: The first of the two ints of every chore lock (`pg_try_advisory_lock(int, int)`), so a chore's lock
#: never collides with an app's own bigint key: the two-int form is a different lock space.
LOCK_CLASS = 0x43484F52
# Independent liveness witness: losing either connection alone cannot permit another run.
WITNESS_CLASS = 0x43484F53
#: The longest the loop sleeps between looks at the chores.
MAX_TICK_SECONDS = 15.0
HISTORY_DAYS = 30
NOTE_LIMIT = 2000

ORPHANED = "orphaned: the process running this chore stopped before it finished"
SHUT_DOWN = "stopped: the process running this chore shut down"

_LOCK = text("SELECT pg_try_advisory_lock(:class_id, hashtext('chore:' || :name))")
# A killed container's sockets vanish without a FIN, so Postgres keeps its session, and the lock, until
# keepalive gives up (about two hours by default); on a lock session that is 40 s.
_KEEPALIVE = text(
    "SELECT set_config('tcp_keepalives_idle', '10', false), set_config('tcp_keepalives_interval', '10', false), "
    "set_config('tcp_keepalives_count', '3', false)"
)
_UNLOCK = text("SELECT pg_advisory_unlock(:class_id, hashtext('chore:' || :name))")
_IS_DUE = text(
    "SELECT next_due <= now() OR next_due > now() + make_interval(secs => :secs) FROM chores WHERE name = :name"
)
# The second disjunct clamps a period shortened since the last run.
_CLAIM = text(
    "UPDATE chores SET next_due = now() + make_interval(secs => :secs) "
    "WHERE name = :name AND (next_due <= now() OR next_due > now() + make_interval(secs => :secs)) "
    "RETURNING name"
)
_STORED = text("SELECT next_due, now() FROM chores WHERE name = :name")
# What may be owed a finished run: `next_due` (still to come, it silences nothing), and among the runs since
# the last finished one the oldest running and the oldest interrupted scheduled. `clock_timestamp`, so a read
# after a lock wait is not the transaction's start.
_OWED = text(
    "SELECT c.next_due, u.running, u.interrupted, clock_timestamp() AS now FROM chores c, LATERAL ("
    "SELECT min(r.started_at) FILTER (WHERE r.outcome = 'running') AS running, "
    "min(r.started_at) FILTER (WHERE r.outcome = 'interrupted' AND r.trigger = 'schedule') AS interrupted "
    "FROM chore_runs r WHERE r.chore = c.name AND r.started_at > coalesce((SELECT max(f.started_at) "
    "FROM chore_runs f WHERE f.chore = c.name AND f.outcome IN ('succeeded', 'failed')), '-infinity')"
    ") u WHERE c.name = :name"
)


@dataclass
class _Held:
    """Two independent lock sessions and the run they protect."""

    connection: Connection
    witness: Connection
    run_id: uuid.UUID | None = None
    #: The `At` slot this run claimed, to give back if it is interrupted.
    slot: datetime.datetime | None = None


class AlertSink(Protocol):
    """Where a failing or silent chore is told: the alerts slice's producer, in an app that takes it."""

    def raise_alert(self, session: Session, *, key: str, title: str, body: str, link: str) -> None: ...

    def clear_alert(self, session: Session, key: str) -> object: ...


def _clip(note: str | None) -> str | None:
    if note is not None and len(note) > NOTE_LIMIT:
        return f"{note[: NOTE_LIMIT - 1]}…"
    return note


def _release_connection(
    connection: Connection, name: str, class_id: int = LOCK_CLASS, *, refused: bool = False
) -> None:
    """Unlock and give the connection back, or drop the session when it cannot be unlocked.

    A failed transaction refuses the unlock until it is rolled back; a connection
    that still holds the lock must never reach the pool, so one that cannot unlock
    is invalidated and Postgres drops its session and the lock with it. One whose
    lock was `refused` holds none and is not unlocked.
    """
    with contextlib.suppress(SQLAlchemyError):
        connection.rollback()
    unlocked = refused
    if not refused:
        with contextlib.suppress(SQLAlchemyError):
            connection.execute(_UNLOCK, {"class_id": class_id, "name": name})
            unlocked = True
    if not unlocked:
        with contextlib.suppress(SQLAlchemyError):
            connection.invalidate()
    with contextlib.suppress(SQLAlchemyError):
        connection.close()


def _stage(standing: datetime.timedelta) -> int:
    """0 in a fault's first day, then a new stage at 1, 2, 4, 8, 16 days: each alerts once."""
    return standing.days.bit_length()


def _silent_key(chore: Chore) -> str:
    return f"chore:{chore.name}:silent"


class Chores:
    """An app's chores: the runner, and the router, MCP tool and lifespan bound to it."""

    def __init__(
        self,
        *,
        declared: Callable[[], Iterable[Chore]],
        engine: Callable[[], Engine],
        sessions: Callable[[], sessionmaker[Session]],
        zone: Callable[[], ZoneInfo],
        scheduled: Callable[[], bool],
        alerts: AlertSink | None = None,
    ) -> None:
        """Bind the runner to this app.

        Args:
            declared: the app's chores, asked each time.
            engine: the app's engine, which the lock connections come from.
            sessions: the app's session factory.
            zone: the timezone an `At` chore is read in.
            scheduled: False leaves the schedule to another process (a source checkout).
            alerts: None logs a failing or silent chore and alerts nobody.
        """
        self._declared = declared
        self._engine = engine
        self._sessions = sessions
        self._zone = zone
        self._scheduled = scheduled
        self._alerts = alerts
        self._held: dict[str, _Held] = {}
        # Held so a run's task is never garbage-collected before it ends.
        self._tasks: set[asyncio.Task[None]] = set()
        self._claims: set[asyncio.Task[ChoreRun | None]] = set()

    @property
    def escalation(self) -> str:
        return "silent" if self._alerts is None else "escalate-once"

    def router(
        self,
        *,
        session: Callable[..., Iterator[Session]],
        actor: Callable[..., routes.Actor],
        read: params.Depends,
        write: params.Depends,
    ) -> APIRouter:
        """The chores routes; see `routes.router`."""
        return routes.router(self, session=session, actor=actor, read=read, write=write)

    def register_tool(self, mcp: FastMCP, *, meta: dict[str, object], actor: Callable[[], tool.Actor]) -> None:
        """Register the `chores` tool on the app's server; see `tool.register`."""
        tool.register(self, mcp, meta=meta, actor=actor)

    @asynccontextmanager
    async def lifespan(self, app: FastAPI) -> AsyncGenerator[None]:
        """Run the declared chores for the life of the worker.

        The supervisor task and its stop event are left on `app.state` for
        `/api/system/live`, which answers 503 once the task has died unasked.

        Enter it after whatever a chore needs open, so it is left before that
        closes. A run in flight is waited for, for at most ten seconds, so a
        database that is gone never holds the worker; `shutdown` then marks what
        this worker still holds `interrupted`.
        """
        stopping = asyncio.Event()
        supervisor = asyncio.create_task(self.supervise(stopping))
        app.state.chores_stopping = stopping
        app.state.chores_supervisor = supervisor
        try:
            yield
        finally:
            stopping.set()
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(supervisor, timeout=10)
            await self.shutdown()

    def declared(self) -> tuple[Chore, ...]:
        """The app's chores, validated.

        Raises:
            RuntimeError: a declaration is malformed, duplicated, or has no positive period or valid schedule.
        """
        chores = tuple(self._declared())
        validate(chores)
        return chores

    def find(self, name: str) -> Chore:
        """The declared chore called `name`.

        Raises:
            NotFoundError: none is.
        """
        for chore in self.declared():
            if chore.name == name:
                return chore
        raise NotFoundError(f"Chore {name} not found")

    def _lock(self, name: str) -> bool:
        """Take both locks in order; either surviving session proves the current run is live."""
        connection = self._engine().connect()
        witness: Connection | None = None
        refused: Connection | None = None
        acquired = False
        try:
            connection.execute(_KEEPALIVE)
            if not connection.execute(_LOCK, {"class_id": LOCK_CLASS, "name": name}).scalar():
                refused = connection
                return False
            connection.commit()
            witness = self._engine().connect()
            witness.execute(_KEEPALIVE)
            if not witness.execute(_LOCK, {"class_id": WITNESS_CLASS, "name": name}).scalar():
                refused = witness
                return False
            witness.commit()
            self._held[name] = _Held(connection, witness)
            acquired = True
            return True
        finally:
            if not acquired:
                if witness is not None:
                    _release_connection(witness, name, WITNESS_CLASS, refused=witness is refused)
                _release_connection(connection, name, refused=connection is refused)

    def _unlock(self, name: str) -> None:
        held = self._held.pop(name, None)
        if held is not None:
            _release_connection(held.witness, name, WITNESS_CLASS)
            _release_connection(held.connection, name)

    def _next_slot(self, at: At, moment: datetime.datetime) -> datetime.datetime:
        return at.after(moment, self._zone())

    def _is_due(self, chore: Chore) -> bool:
        """Whether a claim has anything to do: run it, or for an `At` chore move `next_due` to its next slot."""
        with self._sessions()() as session:
            if isinstance(chore.period, At):
                row = session.execute(_STORED, {"name": chore.name}).first()
                return row is None or row[0] != self._next_slot(chore.period, row[1])
            due = session.execute(_IS_DUE, {"secs": chore.period.total_seconds(), "name": chore.name}).scalar()
        return due is None or bool(due)

    def _raise_failure(self, session: Session, chore: Chore, started_at: datetime.datetime, note: str | None) -> None:
        """Raise `chore:<name>` for the failed run when its note is new or its streak of failures reaches a new stage.

        The streak is the failed runs since the last good one; interrupted runs neither break nor extend it.
        """
        assert self._alerts is not None
        earlier = (ChoreRun.chore == chore.name, ChoreRun.started_at < started_at)
        previous = session.execute(
            select(ChoreRun.outcome, ChoreRun.note, ChoreRun.started_at)
            .where(*earlier, ChoreRun.outcome.in_((SUCCEEDED, FAILED)))
            .order_by(ChoreRun.started_at.desc())
            .limit(1)
        ).first()
        last_good = (
            select(func.max(ChoreRun.started_at)).where(*earlier, ChoreRun.outcome == SUCCEEDED).scalar_subquery()
        )
        streak = (
            ChoreRun.chore == chore.name,
            ChoreRun.outcome == FAILED,
            ChoreRun.started_at <= started_at,
            ChoreRun.started_at > func.coalesce(last_good, literal_column("'-infinity'")),
        )
        since = session.execute(select(func.min(ChoreRun.started_at)).where(*streak)).scalar_one()
        stage = _stage(started_at - since)
        if (
            previous is not None
            and previous.outcome == FAILED
            and previous.note == note
            and stage == _stage(previous.started_at - since)
        ):
            return
        title = f"{chore.name} failed"
        detail = f"{note}"
        if stage:
            days = (started_at - since).days
            count = session.execute(select(func.count()).where(*streak)).scalar_one()
            title = f"{chore.name} has been failing for {days} {'day' if days == 1 else 'days'}"
            detail += f"\n{count} runs in a row have failed since {since.astimezone(self._zone()):%d/%m/%Y}."
        self._alerts.raise_alert(
            session,
            key=f"chore:{chore.name}",
            title=title,
            body=f"{detail}\n\n{chore.purpose}",
            link="/settings/chores",
        )

    def _settle(self, session: Session, chore: Chore, run_id: uuid.UUID, outcome: str, note: str | None) -> None:
        """Record how a run ended, once, end any silence, and raise or clear the failure alert.

        The alert is raised when the failure cause changes, and again at each stage of
        a standing one, so one cause failing every period does not nag; a later good
        run clears it. A run already settled (shut down meanwhile) is left as it is.
        """
        settled = session.execute(
            update(ChoreRun)
            .where(ChoreRun.id == run_id, ChoreRun.outcome == RUNNING)
            .values(ended_at=func.now(), outcome=outcome, note=_clip(note))
            .returning(ChoreRun.started_at)
        ).first()
        if settled is None:
            return
        # Unconditional: the row lock it takes orders this finish against `_watch` raising a silence.
        session.execute(update(ChoreState).where(ChoreState.name == chore.name).values(silence_raised_at=None))
        if self._alerts is None:
            return
        self._alerts.clear_alert(session, _silent_key(chore))
        if outcome == SUCCEEDED:
            self._alerts.clear_alert(session, f"chore:{chore.name}")
        else:
            self._raise_failure(session, chore, settled.started_at, _clip(note))

    def _settle_orphans(self, session: Session, chore: Chore) -> None:
        """Settle every run of `chore` still `running` as failed.

        Called holding both independent locks, so no live process owns such a run: its
        process died without settling it, which loses the lock with it.
        """
        for run_id in session.scalars(
            select(ChoreRun.id)
            .where(ChoreRun.chore == chore.name, ChoreRun.outcome == RUNNING)
            .order_by(ChoreRun.started_at)
        ).all():
            logger.error("Chore %s: %s", chore.name, ORPHANED)
            self._settle(session, chore, run_id, FAILED, ORPHANED)

    def _claim_period(self, session: Session, chore: Chore) -> bool:
        """Advance `next_due` past now; True when this process is to run the chore.

        An `At` chore runs when the stored time is a slot of its schedule that has
        come, however long ago. Any other stored time that is not the next slot (the
        schedule was edited) is moved there, committed here, with no run.
        """
        if not isinstance(chore.period, At):
            return (
                session.execute(_CLAIM, {"secs": chore.period.total_seconds(), "name": chore.name}).first() is not None
            )
        stored, now = session.execute(_STORED, {"name": chore.name}).one()
        upcoming = self._next_slot(chore.period, now)
        if stored == upcoming:
            return False
        session.execute(update(ChoreState).where(ChoreState.name == chore.name).values(next_due=upcoming))
        if stored > now or self._next_slot(chore.period, stored - datetime.timedelta(seconds=1)) != stored:
            session.commit()
            return False
        if held := self._held.get(chore.name):
            held.slot = stored
        return True

    def _enrol(self, session: Session, chore: Chore) -> None:
        """Give a chore with no row one: due now, or for an `At` chore at its next slot."""
        first: object = func.now()
        if isinstance(chore.period, At):
            first = self._next_slot(chore.period, session.execute(select(func.now())).scalar_one())
        session.execute(insert(ChoreState).values(name=chore.name, next_due=first).on_conflict_do_nothing())

    def _claim(self, chore: Chore, trigger: str, actor: str | None) -> ChoreRun | None:
        """With the lock held: settle orphans, then for a scheduled run claim the period; write the run `running`.

        None when a scheduled run is not due: another process took the period first.
        """
        with self._sessions()() as session:
            if trigger == SCHEDULE:
                self._enrol(session, chore)
            self._settle_orphans(session, chore)
            session.commit()
            if trigger == SCHEDULE:
                if not self._claim_period(session, chore):
                    session.rollback()
                    return None
                session.execute(
                    delete(ChoreRun).where(
                        ChoreRun.chore == chore.name,
                        ChoreRun.started_at < func.now() - datetime.timedelta(days=HISTORY_DAYS),
                    )
                )
            run = session.scalars(
                insert(ChoreRun)
                .values(chore=chore.name, trigger=trigger, actor=actor, started_at=func.now(), outcome=RUNNING)
                .returning(ChoreRun)
            ).one()
            session.commit()
            return run

    def _begin(self, chore: Chore, trigger: str, actor: str | None) -> ChoreRun | None:
        """Take the lock and claim a run of `chore`; None, holding nothing, when another process has it or it is not due."""
        if chore.name in self._held or not self._lock(chore.name):
            return None
        try:
            run = self._claim(chore, trigger, actor)
        except Exception:
            self._unlock(chore.name)
            raise
        if run is None:
            self._unlock(chore.name)
            return None
        self._held[chore.name].run_id = run.id
        return run

    def _finish(self, chore: Chore, run_id: uuid.UUID, outcome: str, note: str | None) -> None:
        with self._sessions()() as session:
            self._settle(session, chore, run_id, outcome, note)
            session.commit()

    async def _call(self, chore: Chore) -> tuple[str, str | None]:
        try:
            if inspect.iscoroutinefunction(chore.run_once):
                note = await cast("Callable[[], Awaitable[str | None]]", chore.run_once)()
            else:
                note = await asyncio.to_thread(cast("Callable[[], str | None]", chore.run_once))
        except Exception as exc:
            logger.exception("Chore %s failed", chore.name)
            return FAILED, f"{type(exc).__name__}: {exc}"
        return SUCCEEDED, note

    async def _execute(self, chore: Chore, run: ChoreRun) -> None:
        # A cancelled run is `shutdown()`'s to settle and unlock; it is never a failure.
        outcome, note = await self._call(chore)
        try:
            await asyncio.to_thread(self._finish, chore, run.id, outcome, note)
        except Exception:
            # The row stays `running`; the next process to take the lock settles it as an orphan.
            logger.exception("Recording the run of chore %s failed", chore.name)
        finally:
            await asyncio.to_thread(self._unlock, chore.name)

    def _spawn(self, chore: Chore, run: ChoreRun) -> None:
        task = asyncio.create_task(self._execute(chore, run))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _start(self, chore: Chore, trigger: str, actor: str | None) -> ChoreRun | None:
        run = await asyncio.to_thread(self._begin, chore, trigger, actor)
        if run is not None:
            self._spawn(chore, run)
        return run

    def _claim_done(self, task: asyncio.Task[ChoreRun | None]) -> None:
        self._claims.discard(task)
        if not task.cancelled() and (error := task.exception()) is not None:
            logger.error("Claiming a chore failed", exc_info=error)

    async def _start_shielded(self, chore: Chore, trigger: str, actor: str | None) -> ChoreRun | None:
        # A request's cancellation cannot split claiming the run from assigning its executor.
        task = asyncio.create_task(self._start(chore, trigger, actor))
        self._claims.add(task)
        task.add_done_callback(self._claim_done)
        return await asyncio.shield(task)

    async def run_by_hand(self, name: str, actor: str) -> ChoreRun:
        """Start a run of the chore now, on this process's loop, and return it `running`. Its schedule is untouched.

        Raises:
            NotFoundError: no chore of that name is declared.
            ConflictError: it is already running, in this process or another.
        """
        chore = self.find(name)
        run = await self._start_shielded(chore, HAND, actor)
        if run is None:
            raise ConflictError(f"{name} is already running")
        return run

    async def _consider(self, chore: Chore) -> None:
        if chore.name in self._held or not await asyncio.to_thread(self._is_due, chore):
            return
        await self._start_shielded(chore, SCHEDULE, None)

    def _silent_since(self, session: Session, chore: Chore) -> tuple[datetime.datetime, datetime.datetime] | None:
        """(owed since, now) on the database's clock when `chore` has been owed a finished run for over its margin."""
        next_due, running, interrupted, now = session.execute(_OWED, {"name": chore.name}).one()
        # An interrupted run is not late until the occurrence after it has had its margin.
        if interrupted is not None:
            period = chore.period
            interrupted = self._next_slot(period, interrupted) if isinstance(period, At) else interrupted + period
        owed = min(when for when in (next_due, running, interrupted) if when is not None)
        return (owed, now) if now > owed + chore.margin else None

    def _watch_one(self, session: Session, chore: Chore) -> None:
        if session.get(ChoreState, chore.name) is None:
            self._enrol(session, chore)
            session.commit()
            return
        if self._silent_since(session, chore) is None:
            return
        state = session.get_one(ChoreState, chore.name, with_for_update=True, populate_existing=True)
        # Read again under the lock: a run may have just finished (READ COMMITTED sees it).
        silent = self._silent_since(session, chore)
        if silent is None:
            return
        since, now = silent
        raised = state.silence_raised_at
        # One raised before `since` belongs to an earlier silence.
        if raised is not None and raised >= since and _stage(raised - since) == _stage(now - since):
            return
        state.silence_raised_at = now
        when = f"{since.astimezone(self._zone()):%d/%m/%Y %H:%M}"
        detail = f"A run due or started at {when} has not finished."
        logger.error("Chore %s has gone silent. %s", chore.name, detail)
        if self._alerts is not None:
            self._alerts.raise_alert(
                session,
                key=_silent_key(chore),
                title=f"{chore.name} has gone silent",
                body=f"{detail}\n\n{chore.purpose}",
                link="/settings/chores",
            )
        session.commit()

    def _watch(self, chores: tuple[Chore, ...]) -> None:
        """Alert each chore that has gone silent, once per stage across every process."""
        for chore in chores:
            with self._sessions()() as session:
                self._watch_one(session, chore)

    async def supervise(self, stopping: asyncio.Event) -> None:
        """Run each due chore as a task of its own, checking every `min(15 s, the shortest period)`, until `stopping` is set.

        The lifespan runs it on every web worker; an app's own worker process calls
        it the same way and takes part in the same claim, so a chore still runs once
        per period across all of them. Every process also watches every chore for
        silence after each tick's wait. Returns at once when none is declared. A tick
        that fails (the database is down) is logged and retried at the next. Stopped
        by the event rather than cancelled, so a run in flight is waited for.

        A process running from a source checkout schedules
        nothing (`scheduled` answers False): a dev backend is pointed at the app's real database, and production's
        own process is its one scheduler. A hand run is unaffected.
        """
        chores = self.declared()
        if not chores:
            return
        if not self._scheduled():
            logger.info("Running from a source checkout: the scheduled chores are left to production's process")
            return
        intervals = [chore.period.total_seconds() for chore in chores if isinstance(chore.period, datetime.timedelta)]
        tick = min([MAX_TICK_SECONDS, *intervals])
        set_stopping(stopping)
        try:
            while not stopping.is_set():
                try:
                    for chore in chores:
                        if stopping.is_set():
                            break
                        await self._consider(chore)
                except Exception:
                    logger.exception("Checking the chores failed; retrying in %.0fs", tick)
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(stopping.wait(), timeout=tick)
                # After the wait: straight after an outage every worker claims at once, and the first tick
                # would call silent a chore another worker is just claiming.
                if not stopping.is_set():
                    try:
                        await asyncio.to_thread(self._watch, chores)
                    except Exception:
                        logger.exception("Watching for silent chores failed; retrying in %.0fs", tick)
            loop = asyncio.get_running_loop()
            running = {task for task in self._tasks if task.get_loop() is loop}
            if running:
                await asyncio.wait(running)
        finally:
            set_stopping(None)

    def _interrupt_all(self) -> None:
        held = dict(self._held)
        self._held.clear()
        run_ids = [item.run_id for item in held.values() if item.run_id is not None]
        try:
            if run_ids:
                with self._sessions()() as session:
                    scheduled = session.execute(
                        update(ChoreRun)
                        .where(ChoreRun.id.in_(run_ids), ChoreRun.outcome == RUNNING)
                        .values(ended_at=func.now(), outcome=INTERRUPTED, note=SHUT_DOWN)
                        .returning(ChoreRun.chore, ChoreRun.trigger)
                    ).all()
                    for name, trigger in scheduled:
                        if trigger == SCHEDULE:
                            slot = held[name].slot
                            session.execute(
                                update(ChoreState)
                                .where(ChoreState.name == name)
                                .values(next_due=func.least(ChoreState.next_due, func.now() if slot is None else slot))
                            )
                    session.commit()
        except Exception:
            logger.exception("Marking the runs of this process interrupted failed")
        finally:
            for name, item in held.items():
                _release_connection(item.witness, name, WITNESS_CLASS)
                _release_connection(item.connection, name)

    async def shutdown(self) -> None:
        """Stop this process's runs: mark every run it holds `interrupted`, release its locks, then cancel the async ones.

        A scheduled run's period or slot is given back, so another process runs it again rather than waiting for the next.

        Settled first, so a cancelled run's own cleanup finds nothing to unlock and
        its record attempt changes nothing; a sync chore's thread cannot be stopped
        and is abandoned the same way. Call it while the engine is still open.
        """
        loop = asyncio.get_running_loop()
        pending = {task for task in self._claims if task.get_loop() is loop and not task.done()}
        if pending:
            await asyncio.wait(pending)
        await asyncio.to_thread(self._interrupt_all)
        ours = {task for task in self._tasks if task.get_loop() is loop and not task.done()}
        for task in ours:
            task.cancel()
        if ours:
            await asyncio.gather(*ours, return_exceptions=True)

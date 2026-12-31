"""Chores: one run per period across every process, recorded, alerting once per distinct state.

The runner claims through its own sessions and dedicated lock connections on the
real engine, so what it writes is committed. `chore_tables` empties the tables
around each test. The alert sink here keeps what the alerts slice would: one
alert per key, unread when raised, gone when cleared.
"""

import asyncio
import datetime
import threading
from collections.abc import AsyncIterator, Callable, Generator, Iterator
from dataclasses import dataclass
from typing import Annotated, Any
from zoneinfo import ZoneInfo

import pytest
from app_slices.chores import At, Chore, Chores, ConflictError, NotFoundError, runner
from app_slices.chores.models import FAILED, HAND, INTERRUPTED, RUNNING, SCHEDULE, SUCCEEDED, ChoreRun
from fastapi import FastAPI, Header, HTTPException, params
from httpx import ASGITransport, AsyncClient
from sqlalchemy import Connection, Engine, event, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

WRITE = {"x-user": "the-admin", "x-grade": "write"}
READ = {"x-user": "the-admin", "x-grade": "read"}
ZONE = ZoneInfo("Australia/Sydney")
ONE_DAY = datetime.timedelta(days=1)
ONE_HOUR = datetime.timedelta(hours=1)
DAILY = At("0 7 * * *")
#: The suite's engine, for the helpers below.
ENGINE: list[Engine] = []
#: What the running test declares.
DECLARED: list[Chore] = []

Declare = Callable[..., Chore]


@dataclass
class Alert:
    title: str
    body: str
    raised: int
    read_at: int | None = None


class Sink:
    def __init__(self) -> None:
        self.alerts: dict[str, Alert] = {}
        self.raised = 0

    def raise_alert(self, session: Session, *, key: str, title: str, body: str, link: str) -> None:
        assert link == "/settings/chores"
        self.raised += 1
        self.alerts[key] = Alert(title, body, self.raised)

    def clear_alert(self, session: Session, key: str) -> None:
        self.alerts.pop(key, None)


SINK = Sink()
chores: Chores


@pytest.fixture(autouse=True)
def _chores(engine: Engine) -> None:
    """A fresh `Chores` per test, declaring what the test declares."""
    global chores, SINK
    ENGINE[:] = [engine]
    DECLARED.clear()
    SINK = Sink()
    factory = sessionmaker(engine, expire_on_commit=False)
    chores = Chores(
        declared=lambda: tuple(DECLARED),
        engine=lambda: engine,
        sessions=lambda: factory,
        zone=lambda: ZONE,
        scheduled=lambda: True,
        alerts=SINK,
    )


def _chore(
    name: str = "probe",
    run_once: Callable[[], Any] = lambda: "did it",
    period: datetime.timedelta | At = ONE_DAY,
    margin: datetime.timedelta = ONE_HOUR,
) -> Chore:
    return Chore(
        name=name,
        run_once=run_once,
        period=period,
        purpose="A probe.",
        kind="operational",
        acts=False,
        autonomy="R0",
        margin=margin,
    )


def _wipe() -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(text("DELETE FROM chore_runs"))
        connection.execute(text("DELETE FROM chores"))


@pytest.fixture
def chore_tables(_chores: None) -> Generator[None]:
    _wipe()
    yield
    chores._interrupt_all()
    _wipe()


@pytest.fixture
def declare(chore_tables: None) -> Declare:
    def _declare(*declared: Chore) -> Chore:
        DECLARED[:] = declared
        return declared[0]

    return _declare


def _gate(*grades: str) -> params.Depends:
    def check(x_grade: Annotated[str | None, Header()] = None) -> None:
        if x_grade not in grades:
            raise HTTPException(status_code=403)

    return params.Depends(check)


@dataclass
class Caller:
    username: str


def _caller(x_user: Annotated[str, Header()]) -> Caller:
    return Caller(x_user)


@pytest.fixture
async def client(engine: Engine) -> AsyncIterator[AsyncClient]:
    def get_session() -> Iterator[Session]:
        with Session(engine) as db:
            yield db
            db.commit()

    app = FastAPI()
    app.include_router(
        chores.router(session=get_session, actor=_caller, read=_gate("read", "write"), write=_gate("write")),
        prefix="/api/chores",
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http


def _load(name: str = "probe") -> list[ChoreRun]:
    with Session(ENGINE[0]) as session:
        return list(session.scalars(select(ChoreRun).where(ChoreRun.chore == name).order_by(ChoreRun.started_at)))


def _make_due(name: str = "probe") -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(
            text("UPDATE chores SET next_due = now() - interval '1 second' WHERE name = :n"), {"n": name}
        )


def _foreign_lock(name: str) -> Any:
    """Hold the chore's lock on a connection of our own, as another process would."""
    connection = ENGINE[0].connect()
    assert connection.execute(runner._LOCK, {"class_id": runner.LOCK_CLASS, "name": name}).scalar()
    connection.commit()
    return connection


async def _settled(name: str = "probe") -> list[ChoreRun]:
    for _ in range(100):
        runs = _load(name)
        if runs and all(run.outcome != RUNNING for run in runs):
            return runs
        await asyncio.sleep(0.05)
    raise AssertionError(f"{name} did not settle: {[run.outcome for run in _load(name)]}")


def _fail(chore: Chore, note: str = "boom") -> None:
    """Claim a due run of `chore` and settle it failed, as the runner does."""
    run = chores._begin(chore, SCHEDULE, None)
    assert run is not None
    chores._finish(chore, run.id, FAILED, note)
    chores._unlock(chore.name)


# ── Once per period ──────────────────────────────────────────────────────────


@pytest.mark.parametrize("period", [ONE_DAY, DAILY], ids=["interval", "at"])
def test_claimers_at_once_start_one_run(chore_tables: None, period: datetime.timedelta | At) -> None:
    chore = _chore(period=period)
    if isinstance(period, At):
        _set_next_due(_slot(ago=ONE_DAY * 2))
    barrier = threading.Barrier(8)
    started: list[ChoreRun | None] = []

    def _claimer() -> None:
        barrier.wait()
        started.append(chores._begin(chore, SCHEDULE, None))

    threads = [threading.Thread(target=_claimer) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len([run for run in started if run is not None]) == 1
    assert len(_load()) == 1
    chores._unlock("probe")


def test_a_claimer_that_lost_the_period_starts_nothing(chore_tables: None) -> None:
    chore = _chore()
    assert chores._begin(chore, SCHEDULE, None) is not None
    chores._unlock("probe")

    # What a process sees that read the chore as due before the first claimed it and took the lock after.
    assert chores._begin(chore, SCHEDULE, None) is None
    assert len(_load()) == 1
    assert "probe" not in chores._held


def test_a_period_shortened_since_the_last_run_is_clamped(chore_tables: None) -> None:
    assert chores._begin(_chore(period=datetime.timedelta(hours=1)), SCHEDULE, None) is not None
    chores._unlock("probe")

    shorter = _chore(period=datetime.timedelta(seconds=30))
    assert chores._is_due(shorter)
    assert chores._begin(shorter, SCHEDULE, None) is not None
    chores._unlock("probe")
    with ENGINE[0].connect() as connection:
        left: float = connection.execute(text("SELECT extract(epoch FROM next_due - now()) FROM chores")).scalar_one()
    assert 0 < left <= 30
    assert not chores._is_due(shorter)


def test_a_scheduled_claim_forgets_runs_past_the_history_bound(chore_tables: None) -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(
            text(
                "INSERT INTO chore_runs (id, chore, trigger, started_at, ended_at, outcome) VALUES "
                "(gen_random_uuid(), 'probe', 'schedule', now() - interval '31 days', now() - interval '31 days', 'succeeded'),"
                "(gen_random_uuid(), 'probe', 'schedule', now() - interval '29 days', now() - interval '29 days', 'succeeded')"
            )
        )

    assert chores._begin(_chore(), SCHEDULE, None) is not None
    chores._unlock("probe")

    assert len(_load()) == 2


# ── Recording ────────────────────────────────────────────────────────────────


async def test_a_sync_chore_runs_off_the_loop_and_an_async_one_on_it(declare: Declare) -> None:
    where: dict[str, int] = {}
    loop_thread = threading.get_ident()

    def _sync() -> str:
        where["sync"] = threading.get_ident()
        return "synced"

    async def _async() -> str:
        where["async"] = threading.get_ident()
        return "awaited"

    declare(_chore("sync-probe", _sync), _chore("async-probe", _async))

    await chores.run_by_hand("sync-probe", "someone")
    await chores.run_by_hand("async-probe", "someone")
    [sync_run] = await _settled("sync-probe")
    [async_run] = await _settled("async-probe")

    assert where["sync"] != loop_thread
    assert where["async"] == loop_thread
    assert (sync_run.outcome, sync_run.note) == (SUCCEEDED, "synced")
    assert (async_run.outcome, async_run.note) == (SUCCEEDED, "awaited")
    assert sync_run.ended_at is not None
    assert sync_run.ended_at >= sync_run.started_at


async def test_a_failing_run_records_the_exception(declare: Declare) -> None:
    def _boom() -> str:
        raise ValueError("no way")

    declare(_chore(run_once=_boom))

    await chores.run_by_hand("probe", "someone")

    [run] = await _settled()
    await asyncio.gather(*chores._tasks)  # the row settles before the task unlocks
    assert (run.outcome, run.note) == (FAILED, "ValueError: no way")
    assert "probe" not in chores._held


async def test_a_hand_run_names_its_actor_and_leaves_the_schedule_alone(declare: Declare) -> None:
    declare(_chore())

    run = await chores.run_by_hand("probe", "the-admin")
    assert (run.trigger, run.actor, run.outcome) == (HAND, "the-admin", RUNNING)
    await _settled()

    with ENGINE[0].connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM chores")).scalar_one() == 0


async def test_a_hand_run_of_an_unknown_chore_is_not_found(declare: Declare) -> None:
    declare(_chore())

    with pytest.raises(NotFoundError):
        await chores.run_by_hand("nope", "someone")


async def test_a_hand_run_is_refused_while_another_process_runs_the_chore(declare: Declare) -> None:
    declare(_chore())
    foreign = _foreign_lock("probe")
    try:
        with pytest.raises(ConflictError, match="probe is already running"):
            await chores.run_by_hand("probe", "someone")
    finally:
        runner._release_connection(foreign, "probe")

    assert _load() == []


async def test_cancelling_a_hand_request_mid_claim_still_executes_and_releases_the_run(
    declare: Declare, monkeypatch: pytest.MonkeyPatch
) -> None:
    claiming = threading.Event()
    proceed = threading.Event()
    completed = threading.Event()
    begin = chores._begin

    def _blocked_begin(*args: Any) -> ChoreRun | None:
        claiming.set()
        assert proceed.wait(10)
        try:
            return begin(*args)
        finally:
            completed.set()

    monkeypatch.setattr(chores, "_begin", _blocked_begin)
    declare(_chore())
    request = asyncio.create_task(chores.run_by_hand("probe", "someone"))
    try:
        assert await asyncio.to_thread(claiming.wait, 10)
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
    finally:
        proceed.set()
        assert await asyncio.to_thread(completed.wait, 10)

    [run] = await _settled()
    assert (run.outcome, run.note) == (SUCCEEDED, "did it")
    if chores._tasks:
        await asyncio.wait(chores._tasks)
    assert "probe" not in chores._held
    await chores.run_by_hand("probe", "someone")
    assert [run.outcome for run in await _settled()] == [SUCCEEDED, SUCCEEDED]


async def test_a_hand_run_is_refused_while_this_process_runs_it(declare: Declare) -> None:
    release = asyncio.Event()

    async def _wait() -> str:
        await release.wait()
        return "done"

    declare(_chore(run_once=_wait))
    await chores.run_by_hand("probe", "someone")

    with pytest.raises(ConflictError):
        await chores.run_by_hand("probe", "someone")
    release.set()
    await _settled()


# ── Dead processes ───────────────────────────────────────────────────────────


@pytest.mark.parametrize("connection_name", ["connection", "witness"])
async def test_a_dropped_lock_connection_does_not_orphan_a_live_run(declare: Declare, connection_name: str) -> None:
    release = asyncio.Event()

    async def _wait() -> str:
        await release.wait()
        return "still alive"

    chore = declare(_chore(run_once=_wait))
    await chores.run_by_hand("probe", "someone")
    held = chores._held.pop("probe")
    try:
        dropped = getattr(held, connection_name)
        pid = dropped.execute(text("SELECT pg_backend_pid()")).scalar_one()
        dropped.commit()
        with ENGINE[0].begin() as connection:
            assert connection.execute(text("SELECT pg_terminate_backend(:pid)"), {"pid": pid}).scalar_one()
        # With this worker's in-memory guard removed, claim exactly as a second worker does.
        assert chores._begin(chore, HAND, "someone-else") is None
        [run] = _load()
        assert run.outcome == RUNNING
        assert _alert() is None
    finally:
        chores._unlock("probe")
        chores._held["probe"] = held
        release.set()
        if chores._tasks:
            await asyncio.wait(chores._tasks)

    [run] = _load()
    assert (run.outcome, run.note) == (SUCCEEDED, "still alive")
    await chores.run_by_hand("probe", "someone")
    assert [run.outcome for run in await _settled()] == [SUCCEEDED, SUCCEEDED]


def test_a_failed_witness_claim_releases_the_primary_lock(chore_tables: None) -> None:
    with ENGINE[0].connect() as witness:
        assert witness.execute(runner._LOCK, {"class_id": runner.WITNESS_CLASS, "name": "probe"}).scalar_one()
        witness.commit()
        try:
            assert chores._begin(_chore(), HAND, "someone") is None
            assert "probe" not in chores._held
            primary = _foreign_lock("probe")
            runner._release_connection(primary, "probe")
        finally:
            runner._release_connection(witness, "probe", runner.WITNESS_CLASS)


@pytest.mark.parametrize(("refused", "unlocked"), [("LOCK_CLASS", []), ("WITNESS_CLASS", ["LOCK_CLASS"])])
def test_a_refused_lock_is_never_unlocked(
    monkeypatch: pytest.MonkeyPatch, chore_tables: None, refused: str, unlocked: list[str]
) -> None:
    unlocks: list[int] = []

    def _record(_connection: Any, _cursor: Any, statement: str, parameters: Any, *_: Any) -> None:
        if "pg_advisory_unlock" in statement:
            unlocks.append(parameters["class_id"])

    with ENGINE[0].connect() as foreign:
        assert foreign.execute(runner._LOCK, {"class_id": getattr(runner, refused), "name": "probe"}).scalar_one()
        foreign.commit()
        event.listen(ENGINE[0], "before_cursor_execute", _record)
        close = Connection.close

        def _close_and_raise(connection: Connection) -> None:
            close(connection)
            raise SQLAlchemyError("close failed")

        try:
            with monkeypatch.context() as patched:
                patched.setattr(Connection, "close", _close_and_raise)
                assert not chores._lock("probe")
        finally:
            event.remove(ENGINE[0], "before_cursor_execute", _record)
            runner._release_connection(foreign, "probe", getattr(runner, refused))

    assert unlocks == [getattr(runner, name) for name in unlocked]
    if refused == "WITNESS_CLASS":
        runner._release_connection(_foreign_lock("probe"), "probe")


def test_lock_sessions_ask_postgres_to_drop_a_dead_holder_within_a_minute(chore_tables: None) -> None:
    # A killed container never sends a FIN; without keepalive its session and lock outlive it by hours.
    host = ENGINE[0].url.host
    if not host or host.startswith("/"):
        pytest.skip("keepalive is a TCP socket option; a Unix-socket server reports 0")
    assert chores._lock("probe")
    try:
        held = chores._held["probe"]
        for connection in (held.connection, held.witness):
            idle, interval, count = (
                int(connection.execute(text(f"SHOW tcp_keepalives_{name}")).scalar_one())
                for name in ("idle", "interval", "count")
            )
            assert 0 < idle + interval * count <= 60
            connection.commit()
    finally:
        chores._unlock("probe")


def test_a_run_left_running_is_settled_failed_by_the_next_claimer(chore_tables: None) -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(
            text(
                "INSERT INTO chore_runs (id, chore, trigger, started_at, outcome) "
                "VALUES (gen_random_uuid(), 'probe', 'schedule', now() - interval '1 hour', 'running')"
            )
        )

    assert chores._begin(_chore(), SCHEDULE, None) is not None
    chores._unlock("probe")

    orphan, current = _load()
    assert (orphan.outcome, orphan.note) == (FAILED, runner.ORPHANED)
    assert orphan.ended_at is not None
    assert current.outcome == RUNNING


async def test_shutdown_waits_for_a_cancelled_requests_pending_claim(
    declare: Declare, monkeypatch: pytest.MonkeyPatch
) -> None:
    claiming = threading.Event()
    proceed = threading.Event()
    begin = chores._begin

    def _blocked_begin(*args: Any) -> ChoreRun | None:
        claiming.set()
        assert proceed.wait(10)
        return begin(*args)

    async def _wait() -> None:
        await asyncio.Event().wait()

    monkeypatch.setattr(chores, "_begin", _blocked_begin)
    declare(_chore(run_once=_wait))
    request = asyncio.create_task(chores.run_by_hand("probe", "someone"))
    try:
        assert await asyncio.to_thread(claiming.wait, 10)
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
        stopping = asyncio.create_task(chores.shutdown())
        await asyncio.sleep(0)
        assert not stopping.done()
    finally:
        proceed.set()

    await asyncio.wait_for(stopping, timeout=10)
    [run] = _load()
    assert (run.outcome, run.note) == (INTERRUPTED, runner.SHUT_DOWN)
    assert "probe" not in chores._held
    assert not chores._claims
    assert chores._begin(_chore(), HAND, "someone") is not None
    chores._unlock("probe")


async def test_shutdown_interrupts_the_runs_this_process_holds_and_frees_their_locks(declare: Declare) -> None:
    release = threading.Event()
    declare(_chore(run_once=lambda: release.wait(10) and "late"))
    await chores.run_by_hand("probe", "someone")

    await chores.shutdown()
    release.set()
    await asyncio.sleep(0.3)

    [run] = _load()
    assert (run.outcome, run.note) == (INTERRUPTED, runner.SHUT_DOWN)
    assert "probe" not in chores._held
    foreign = _foreign_lock("probe")
    runner._release_connection(foreign, "probe")


def test_an_interrupted_scheduled_run_gives_its_period_back(chore_tables: None) -> None:
    chore = _chore()
    assert chores._begin(chore, SCHEDULE, None) is not None
    assert not chores._is_due(chore)

    chores._interrupt_all()

    assert chores._is_due(chore)
    assert chores._begin(chore, SCHEDULE, None) is not None
    chores._unlock("probe")


def test_an_interrupted_hand_run_leaves_the_schedule_alone(chore_tables: None) -> None:
    chore = _chore()
    assert chores._begin(chore, SCHEDULE, None) is not None
    chores._finish(chore, _load()[0].id, SUCCEEDED, None)
    chores._unlock("probe")
    assert chores._begin(chore, HAND, "someone") is not None

    chores._interrupt_all()

    assert not chores._is_due(chore)


async def test_a_stopping_supervisor_claims_nothing_more(declare: Declare, monkeypatch: pytest.MonkeyPatch) -> None:
    declare(_chore("first"), _chore("second"))
    stopping = asyncio.Event()
    considered: list[str] = []

    async def _consider(chore: Chore) -> None:
        considered.append(chore.name)
        if chore.name == "first":
            stopping.set()

    monkeypatch.setattr(chores, "_consider", _consider)
    monkeypatch.setattr(chores, "_scheduled", lambda: True)

    await asyncio.wait_for(chores.supervise(stopping), timeout=5)

    assert considered == ["first"]


async def test_a_dev_backend_schedules_nothing_and_still_runs_by_hand(
    declare: Declare, monkeypatch: pytest.MonkeyPatch
) -> None:
    declare(_chore())
    considered: list[str] = []

    async def _consider(chore: Chore) -> None:
        considered.append(chore.name)

    monkeypatch.setattr(chores, "_consider", _consider)
    monkeypatch.setattr(chores, "_scheduled", lambda: False)

    await asyncio.wait_for(chores.supervise(asyncio.Event()), timeout=5)

    assert considered == []
    await chores.run_by_hand("probe", "someone")
    assert [run.outcome for run in await _settled()] == [SUCCEEDED]


async def test_shutdown_interrupts_a_run_cancelled_while_it_records_before_its_cleanup_frees_the_lock(
    declare: Declare, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def _quick() -> str:
        return "did it"

    recording = threading.Event()
    proceed = threading.Event()
    record = chores._finish

    def _slow_finish(*args: Any) -> None:
        recording.set()
        proceed.wait(10)
        record(*args)

    monkeypatch.setattr(chores, "_finish", _slow_finish)
    declare(_chore(run_once=_quick))
    await chores.run_by_hand("probe", "someone")
    assert await asyncio.to_thread(recording.wait, 10)

    await chores.shutdown()

    [run] = _load()
    assert (run.outcome, run.note) == (INTERRUPTED, runner.SHUT_DOWN)
    foreign = _foreign_lock("probe")
    runner._release_connection(foreign, "probe")
    assert chores._begin(_chore(), HAND, "someone") is not None
    chores._unlock("probe")
    proceed.set()
    assert _alert() is None


# ── At a wall-clock time ─────────────────────────────────────────────────────


def _zone() -> ZoneInfo:
    return ZONE


def _slot(ago: datetime.timedelta = datetime.timedelta(0), at: At = DAILY) -> datetime.datetime:
    """The first slot after `ago` before now."""
    return at.after(datetime.datetime.now(datetime.UTC) - ago, _zone())


def _set_next_due(when: datetime.datetime) -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(
            text("INSERT INTO chores VALUES ('probe', :w) ON CONFLICT (name) DO UPDATE SET next_due = :w"), {"w": when}
        )


def _next_due() -> datetime.datetime:
    with ENGINE[0].connect() as connection:
        due: datetime.datetime = connection.execute(text("SELECT next_due FROM chores")).scalar_one()
    return due


def _run_if_due(chore: Chore) -> bool:
    run = chores._begin(chore, SCHEDULE, None)
    if run is None:
        return False
    chores._finish(chore, run.id, SUCCEEDED, None)
    chores._unlock(chore.name)
    return True


@pytest.mark.parametrize(
    ("after", "slots"),
    [
        # Sydney skips 02:00 to 03:00 on 04/10/2026: the 02:30 run happens as the clock jumps.
        ("2026-10-03T02:00+00:00", ["2026-10-03T16:00", "2026-10-04T15:30"]),
        # 02:00 to 03:00 comes twice on 04/04/2027: one run, at the first 02:30.
        ("2027-04-03T02:00+00:00", ["2027-04-03T15:30", "2027-04-04T16:30"]),
        # Between the two 02:30s, the next run is tomorrow's, never the one already past.
        ("2027-04-03T16:10+00:00", ["2027-04-04T16:30"]),
    ],
)
def test_daylight_saving_runs_a_skipped_time_late_and_a_repeated_time_once(after: str, slots: list[str]) -> None:
    moment = datetime.datetime.fromisoformat(after)
    for expected in slots:
        moment = At("30 2 * * *").after(moment, ZoneInfo("Australia/Sydney"))
        assert moment == datetime.datetime.fromisoformat(f"{expected}+00:00")


def test_a_new_at_chore_waits_for_its_first_slot(chore_tables: None) -> None:
    chore = _chore(period=DAILY)
    assert chores._is_due(chore)
    assert not _run_if_due(chore)
    assert _next_due() == _slot()
    assert not chores._is_due(chore)


def test_an_at_chore_missed_over_several_slots_runs_once_on_start(chore_tables: None) -> None:
    chore = _chore(period=DAILY)
    _set_next_due(_slot(ago=ONE_DAY * 4))

    assert chores._is_due(chore)
    assert _run_if_due(chore)
    assert not _run_if_due(chore)
    assert len(_load()) == 1
    assert _next_due() == _slot()


@pytest.mark.parametrize("stored", ["off-schedule and past", "a later slot of the schedule it replaced"])
def test_an_edited_schedule_moves_to_its_next_slot_without_a_run(chore_tables: None, stored: str) -> None:
    chore = _chore(period=DAILY)
    weekly = At("0 7 * * mon")
    _set_next_due(
        _slot() - ONE_DAY * 3 - datetime.timedelta(minutes=1)
        if stored.startswith("off")
        else _slot(ago=-ONE_DAY * 8, at=weekly)
    )

    assert chores._is_due(chore)
    assert not _run_if_due(chore)
    assert _next_due() == _slot()


def test_an_interrupted_at_run_gives_its_slot_back(chore_tables: None) -> None:
    chore = _chore(period=DAILY)
    missed = _slot(ago=ONE_DAY * 2)
    _set_next_due(missed)
    assert chores._begin(chore, SCHEDULE, None) is not None

    chores._interrupt_all()

    assert _next_due() == missed
    assert _run_if_due(chore)


@pytest.mark.parametrize("cron", ["0 7 * *", "0 0 7 * * *", "0 7 30 2 *", "daily"])
def test_a_bad_cron_expression_is_refused(declare: Declare, cron: str) -> None:
    declare(_chore(period=At(cron)))
    with pytest.raises(RuntimeError, match="probe"):
        chores.declared()


async def test_an_at_chore_lists_its_schedule_in_place_of_an_interval(client: AsyncClient, declare: Declare) -> None:
    declare(_chore(period=DAILY))
    listed = (await client.get("/api/chores/", headers=WRITE)).json()
    [probe] = [chore for chore in listed if chore["name"] == "probe"]
    assert probe["schedule"] == "0 7 * * *"
    assert probe["period_seconds"] is None


# ── Alerts: once per distinct state ──────────────────────────────────────────


def _alert(key: str = "chore:probe") -> Any:
    return SINK.alerts.get(key)


def _read_the_alert() -> None:
    for alert in SINK.alerts.values():
        alert.read_at = 1


def test_a_failure_raises_one_alert_and_the_same_cause_does_not_raise_it_again(chore_tables: None) -> None:
    chore = _chore()
    _fail(chore, "first")
    raised = _alert()
    assert (raised.title, raised.read_at) == ("probe failed", None)
    assert "first" in raised.body
    assert "A probe." in raised.body

    _read_the_alert()
    _make_due()
    _fail(chore, "first")

    again = _alert()
    assert again.read_at is not None
    assert again.raised == raised.raised
    assert "first" in again.body


def test_a_changed_failure_cause_raises_a_fresh_alert(chore_tables: None) -> None:
    chore = _chore()
    _fail(chore, "ValueError: first")
    _read_the_alert()
    _make_due()

    _fail(chore, "RuntimeError: second")

    alert = _alert()
    assert alert.read_at is None
    assert "RuntimeError: second" in alert.body
    assert "ValueError: first" not in alert.body


def test_a_later_good_run_clears_the_alert_and_a_new_failure_raises_it_again(chore_tables: None) -> None:
    chore = _chore()
    _fail(chore)
    assert _alert() is not None

    _make_due()
    run = chores._begin(chore, SCHEDULE, None)
    assert run is not None
    chores._finish(chore, run.id, SUCCEEDED, "fine")
    chores._unlock("probe")
    assert _alert() is None

    _make_due()
    _fail(chore, "again")
    assert _alert() is not None


def test_an_orphan_raises_the_alert_as_a_failure(chore_tables: None) -> None:
    with ENGINE[0].begin() as connection:
        connection.execute(
            text(
                "INSERT INTO chore_runs (id, chore, trigger, started_at, outcome) "
                "VALUES (gen_random_uuid(), 'probe', 'schedule', now() - interval '1 hour', 'running')"
            )
        )

    assert chores._begin(_chore(), SCHEDULE, None) is not None
    chores._unlock("probe")

    assert runner.ORPHANED in _alert().body


def test_an_interrupted_run_neither_raises_nor_clears_the_alert(chore_tables: None) -> None:
    chore = _chore()
    _fail(chore)
    _make_due()
    run = chores._begin(chore, SCHEDULE, None)
    assert run is not None

    chores._interrupt_all()
    chores._finish(chore, run.id, SUCCEEDED, "too late")

    assert _alert() is not None
    assert _load()[-1].outcome == INTERRUPTED


def test_a_standing_failure_alerts_again_at_each_stage(chore_tables: None) -> None:
    chore = _chore()
    _fail(chore)
    assert _alert().title == "probe failed"

    def _fail_after(passed: datetime.timedelta) -> Any:
        _read_the_alert()
        _age(passed)
        _make_due()
        _fail(chore)
        return _alert()

    assert _fail_after(datetime.timedelta(0)).read_at is not None
    for runs, title in [(3, "1 day"), (4, "2 days"), (5, None), (6, "4 days")]:
        alert = _fail_after(ONE_DAY)
        if title is None:
            assert alert.read_at is not None
            # An interrupted run neither breaks the streak nor counts in it.
            _make_due()
            assert chores._begin(chore, SCHEDULE, None) is not None
            chores._interrupt_all()
            continue
        assert (alert.read_at, alert.title) == (None, f"probe has been failing for {title}")
        began = _load()[0].started_at.astimezone(_zone())
        assert f"boom\n{runs} runs in a row have failed since {began:%d/%m/%Y}." in alert.body

    _make_due()
    run = chores._begin(chore, SCHEDULE, None)
    assert run is not None
    chores._finish(chore, run.id, SUCCEEDED, None)
    chores._unlock("probe")
    _make_due()
    _fail(chore)
    assert _alert().title == "probe failed"


# ── Silence ──────────────────────────────────────────────────────────────────


def _age(by: datetime.timedelta) -> None:
    """Let `by` pass for the probe, by moving everything stored about it that far back."""
    with ENGINE[0].begin() as connection:
        connection.execute(
            text("UPDATE chore_runs SET started_at = started_at - :by, ended_at = ended_at - :by"), {"by": by}
        )
        connection.execute(
            text("UPDATE chores SET next_due = next_due - :by, silence_raised_at = silence_raised_at - :by"), {"by": by}
        )


def _silence_raised() -> datetime.datetime | None:
    with ENGINE[0].connect() as connection:
        query = text("SELECT silence_raised_at FROM chores WHERE name = 'probe'")
        raised: datetime.datetime | None = connection.execute(query).scalar_one()
    return raised


def _overdue() -> None:
    """Leave the probe due two hours ago, with nobody having claimed it."""
    _set_next_due(datetime.datetime.now(datetime.UTC) - ONE_HOUR * 2)


@pytest.mark.parametrize("margin", [ONE_HOUR, ONE_HOUR * 6], ids=["default", "declared"])
def test_a_run_that_never_finishes_alerts_once_past_its_margin(chore_tables: None, margin: datetime.timedelta) -> None:
    chore = _chore(margin=margin)
    assert chores._begin(chore, SCHEDULE, None) is not None

    _age(margin - datetime.timedelta(minutes=1))
    chores._watch((chore,))
    assert _silence_raised() is None

    _age(datetime.timedelta(minutes=2))
    chores._watch((chore,))
    raised = _silence_raised()
    assert raised is not None
    alert = _alert("chore:probe:silent")
    assert (alert.title, alert.read_at) == ("probe has gone silent", None)
    started = _load()[0].started_at.astimezone(_zone())
    assert f"{started:%d/%m/%Y %H:%M} has not finished." in alert.body
    assert "A probe." in alert.body
    _read_the_alert()

    chores._watch((chore,))
    assert _silence_raised() == raised
    assert _alert("chore:probe:silent").read_at is not None


def test_a_silence_standing_for_a_day_alerts_again_once(chore_tables: None) -> None:
    chore = _chore()
    _overdue()
    chores._watch((chore,))
    _read_the_alert()

    _age(ONE_DAY)
    before = _silence_raised()
    chores._watch((chore,))
    again = _silence_raised()
    assert before is not None
    assert again is not None
    assert again > before
    assert _alert("chore:probe:silent").read_at is None
    _read_the_alert()

    chores._watch((chore,))
    assert _silence_raised() == again
    assert _alert("chore:probe:silent").read_at is not None


def test_an_at_chore_caught_up_after_a_restart_is_not_called_silent(chore_tables: None) -> None:
    chore = _chore(period=DAILY)
    _set_next_due(_slot(ago=ONE_DAY * 4))
    assert chores._begin(chore, SCHEDULE, None) is not None

    chores._watch((chore,))

    assert _silence_raised() is None


def test_a_chore_with_no_row_is_enrolled_and_one_nobody_claims_is_silent(chore_tables: None) -> None:
    chore = _chore()
    chores._watch((chore,))
    assert _silence_raised() is None

    _overdue()
    chores._watch((chore,))

    assert _silence_raised() is not None
    assert _alert("chore:probe:silent") is not None


@pytest.mark.parametrize("outcome", [SUCCEEDED, FAILED])
def test_the_next_finish_ends_a_silence_and_a_later_one_alerts_again(chore_tables: None, outcome: str) -> None:
    chore = _chore()

    def _hang() -> ChoreRun:
        _make_due()
        run = chores._begin(chore, SCHEDULE, None)
        assert run is not None
        _age(ONE_HOUR * 2)
        chores._watch((chore,))
        assert _silence_raised() is not None
        assert _alert("chore:probe:silent").read_at is None
        return run

    chores._watch((chore,))
    run = _hang()
    chores._finish(chore, run.id, outcome, None)
    chores._unlock("probe")

    assert _silence_raised() is None
    assert _alert("chore:probe:silent") is None
    _hang()


def test_scheduled_runs_interrupted_every_time_are_silent_after_a_period_and_its_margin(chore_tables: None) -> None:
    chore = _chore(period=ONE_HOUR)
    step = datetime.timedelta(minutes=40)

    def _rerun() -> ChoreRun:
        _make_due()
        run = chores._begin(chore, SCHEDULE, None)
        assert run is not None
        return run

    for _ in range(2):
        _rerun()
        chores._interrupt_all()
        _age(step)
    # A rerun in flight and nothing overdue: only the first interruption can be what is owed.
    run = _rerun()
    _age(step - datetime.timedelta(minutes=1))
    chores._watch((chore,))
    assert _silence_raised() is None

    _age(datetime.timedelta(minutes=2))
    chores._watch((chore,))
    assert _silence_raised() is not None

    # A finish settles the interruptions before it.
    chores._finish(chore, run.id, SUCCEEDED, None)
    chores._unlock("probe")
    _make_due()
    chores._watch((chore,))
    assert _silence_raised() is None


def test_an_interrupted_hand_run_leaves_nothing_owed(chore_tables: None) -> None:
    chore = _chore()
    chores._watch((chore,))
    assert chores._begin(chore, HAND, None) is not None
    chores._interrupt_all()
    _age(ONE_DAY * 2)
    _make_due()

    chores._watch((chore,))

    assert _silence_raised() is None


@pytest.mark.parametrize("edited", [False, True], ids=["rerun in flight", "schedule edited to weekly"])
def test_an_interrupted_at_run_is_not_owed_before_the_next_slot(chore_tables: None, edited: bool) -> None:
    # Daily at the time it was two hours ago, so the next slot is tomorrow's whenever this runs.
    slot = (datetime.datetime.now(_zone()) - ONE_HOUR * 2).replace(second=0, microsecond=0)
    chore = _chore(period=At(f"{slot.minute} {slot.hour} * * *"))
    _set_next_due(slot)
    assert chores._begin(chore, SCHEDULE, None) is not None
    chores._interrupt_all()
    with ENGINE[0].begin() as connection:
        connection.execute(text("UPDATE chore_runs SET started_at = :at"), {"at": slot})

    if edited:
        weekday = (slot + ONE_DAY * 3).isoweekday() % 7
        chore = _chore(period=At(f"{slot.minute} {slot.hour} * * {weekday}"))
        assert chores._begin(chore, SCHEDULE, None) is None
        assert _next_due() > datetime.datetime.now(datetime.UTC)
    else:
        assert chores._begin(chore, SCHEDULE, None) is not None
    chores._watch((chore,))

    assert _silence_raised() is None


def test_watchers_at_once_report_a_silence_once(chore_tables: None, monkeypatch: pytest.MonkeyPatch) -> None:
    chore = _chore()
    _overdue()
    errors: list[object] = []
    monkeypatch.setattr(runner.logger, "error", lambda *args: errors.append(args))
    barrier = threading.Barrier(8)

    def _watcher() -> None:
        barrier.wait()
        chores._watch((chore,))

    threads = [threading.Thread(target=_watcher) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len(errors) == 1


def test_a_run_finishing_as_the_watch_looks_is_not_called_silent(
    chore_tables: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    chore = _chore()
    run = chores._begin(chore, SCHEDULE, None)
    assert run is not None
    _age(ONE_HOUR * 2)
    silent_since = chores._silent_since

    def _then_finish(session: Session, probe: Chore) -> Any:
        looked = silent_since(session, probe)
        assert looked is not None
        monkeypatch.setattr(chores, "_silent_since", silent_since)
        chores._finish(probe, run.id, SUCCEEDED, None)
        return looked

    monkeypatch.setattr(chores, "_silent_since", _then_finish)
    chores._watch((chore,))

    assert _silence_raised() is None
    assert _alert("chore:probe:silent") is None


async def test_the_supervisor_still_watches_when_claiming_fails(
    declare: Declare, monkeypatch: pytest.MonkeyPatch
) -> None:
    declare(_chore())
    _overdue()

    async def _consider(chore: Chore) -> None:
        raise RuntimeError("claiming failed")

    monkeypatch.setattr(chores, "_consider", _consider)
    monkeypatch.setattr(runner, "MAX_TICK_SECONDS", 0.01)
    monkeypatch.setattr(chores, "_scheduled", lambda: True)
    stopping = asyncio.Event()
    supervising = asyncio.create_task(chores.supervise(stopping))
    try:
        async with asyncio.timeout(10):
            while _silence_raised() is None:
                await asyncio.sleep(0.02)
    finally:
        stopping.set()
        await asyncio.wait_for(supervising, timeout=5)


# ── Declaring ────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("bad", "message"),
    [
        ([_chore("Bad_Name")], "lowercase words joined by hyphens"),
        ([_chore("")], "lowercase words joined by hyphens"),
        ([_chore("two"), _chore("two")], "declared twice"),
        ([_chore(period=datetime.timedelta(0))], "greater than zero"),
        ([_chore(period=datetime.timedelta(seconds=-1))], "greater than zero"),
        ([_chore(margin=datetime.timedelta(0))], "margin must be greater than zero"),
    ],
)
def test_an_invalid_declaration_is_refused(declare: Declare, bad: list[Chore], message: str) -> None:
    declare(*bad)

    with pytest.raises(RuntimeError, match=message):
        chores.declared()


# ── REST ─────────────────────────────────────────────────────────────────────


async def test_the_list_shows_each_chores_facts_and_last_run(client: AsyncClient, declare: Declare) -> None:
    declare(_chore())
    _fail(_chore())
    _make_due()
    assert chores._begin(_chore(), SCHEDULE, None) is not None
    chores._unlock("probe")

    response = await client.get("/api/chores/", headers=WRITE)

    assert response.status_code == 200, response.text
    [probe] = [chore for chore in response.json() if chore["name"] == "probe"]
    assert probe["period_seconds"] == ONE_DAY.total_seconds()
    assert probe["autonomy"] == "R0"
    assert probe["mechanism"] == "app scheduled job"
    assert probe["escalation"] == "escalate-once"
    assert probe["next_due"] is not None
    assert probe["last_run"]["outcome"] == RUNNING


async def test_running_by_hand_over_rest_returns_the_run(client: AsyncClient, declare: Declare) -> None:
    declare(_chore())

    response = await client.post("/api/chores/probe/run", headers=WRITE)

    assert response.status_code == 200, response.text
    assert (response.json()["trigger"], response.json()["actor"]) == (HAND, "the-admin")
    await _settled()
    runs = await client.get("/api/chores/probe/runs", headers=WRITE)
    assert [run["outcome"] for run in runs.json()] == [SUCCEEDED]
    assert runs.json()[0]["note"] == "did it"


async def test_runs_list_newest_first_and_are_bounded(client: AsyncClient, declare: Declare) -> None:
    declare(_chore())
    for _ in range(3):
        await client.post("/api/chores/probe/run", headers=WRITE)
        await _settled()

    runs = (await client.get("/api/chores/probe/runs", headers=WRITE, params={"limit": 2})).json()

    assert len(runs) == 2
    assert runs[0]["started_at"] > runs[1]["started_at"]
    assert (await client.get("/api/chores/probe/runs", headers=WRITE, params={"limit": 0})).status_code == 422
    assert (await client.get("/api/chores/nope/runs", headers=WRITE)).status_code == 404
    assert (await client.post("/api/chores/nope/run", headers=WRITE)).status_code == 404


async def test_a_run_over_rest_while_it_runs_is_a_conflict(client: AsyncClient, declare: Declare) -> None:
    declare(_chore())
    foreign = _foreign_lock("probe")
    try:
        response = await client.post("/api/chores/probe/run", headers=WRITE)
    finally:
        runner._release_connection(foreign, "probe")

    assert response.status_code == 409


async def test_reading_chores_needs_admin_and_running_one_needs_admin_write(
    client: AsyncClient, declare: Declare
) -> None:
    declare(_chore())

    assert (await client.get("/api/chores/")).status_code == 403
    assert (await client.get("/api/chores/", headers=READ)).status_code == 200
    assert (await client.get("/api/chores/probe/runs", headers=READ)).status_code == 200
    assert (await client.post("/api/chores/probe/run", headers=READ)).status_code == 403
    assert _load() == []

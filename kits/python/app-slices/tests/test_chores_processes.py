"""A chore runs once per period across every process supervising it, never once per process.

Real processes, each with its own engine and `supervise`, as gunicorn's workers are; what they
left in `chore_runs` is read: how many, how far apart, and whether any overlapped.
"""

import itertools
import os
import subprocess
import sys
import textwrap
import time
from pathlib import Path

from sqlalchemy import Engine, text

PROCESSES = 3
PERIOD_SECONDS = 1.0
HOLD_SECONDS = 6.0

WORKER = textwrap.dedent(
    """
    import asyncio
    import os
    import time
    from datetime import timedelta
    from zoneinfo import ZoneInfo

    from app_slices.chores import Chore, Chores
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    engine = create_engine(os.environ["PROBE_DATABASE"])
    factory = sessionmaker(engine, expire_on_commit=False)


    def probe() -> str:
        time.sleep(0.3)
        return f"pid {os.getpid()}"


    chore = Chore(
        name="probe", run_once=probe, period=timedelta(seconds=1), purpose="Probe.",
        kind="operational", acts=False, autonomy="R0",
    )
    chores = Chores(
        declared=lambda: (chore,), engine=lambda: engine, sessions=lambda: factory,
        zone=lambda: ZoneInfo("UTC"), scheduled=lambda: True,
    )


    async def main() -> None:
        stopping = asyncio.Event()
        asyncio.get_running_loop().call_later(float(os.environ["PROBE_SECONDS"]), stopping.set)
        await chores.supervise(stopping)


    asyncio.run(main())
    """
)


def _wipe(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM chore_runs"))
        connection.execute(text("DELETE FROM chores"))


def test_one_run_per_period_whatever_the_process_count(engine: Engine, tmp_path: Path) -> None:
    script = tmp_path / "worker.py"
    script.write_text(WORKER)
    env = {
        **os.environ,
        "PROBE_DATABASE": engine.url.render_as_string(False),
        "PROBE_SECONDS": str(HOLD_SECONDS),
    }
    _wipe(engine)
    launched = time.monotonic()
    workers = [subprocess.Popen([sys.executable, str(script)], env=env) for _ in range(PROCESSES)]
    try:
        assert [worker.wait(timeout=60) for worker in workers] == [0] * PROCESSES
        elapsed = time.monotonic() - launched
        with engine.connect() as connection:
            runs = connection.execute(
                text(
                    "SELECT ended_at, started_at, outcome, extract(epoch FROM started_at) AS started "
                    "FROM chore_runs WHERE chore = 'probe' ORDER BY started_at"
                )
            ).all()
    finally:
        for worker in workers:
            worker.kill()
        _wipe(engine)

    assert 2 <= len(runs) <= elapsed / PERIOD_SECONDS + 1, f"{len(runs)} runs in {elapsed:.0f}s"
    for earlier, later in itertools.pairwise(runs):
        assert later.started - earlier.started >= PERIOD_SECONDS - 0.05
        assert earlier.ended_at is not None
        assert earlier.ended_at <= later.started_at
    assert {run.outcome for run in runs} == {"succeeded"}

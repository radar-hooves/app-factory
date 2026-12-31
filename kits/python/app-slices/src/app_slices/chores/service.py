"""Reads over chores: what is declared, when each is next due, and how its runs went.

Running one is `Chores.run_by_hand`, which needs the process's event loop.
"""

from typing import TYPE_CHECKING, Literal, cast

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app_slices.chores.declaration import At
from app_slices.chores.models import ChoreRun, ChoreState
from app_slices.chores.schemas import ChoreRead, ChoreRunRead

if TYPE_CHECKING:
    from app_slices.chores.runner import Chores

MECHANISM = "app scheduled job"


def list_chores(chores: Chores, session: Session) -> list[ChoreRead]:
    """Every declared chore with its facts, its next due time and its latest run."""
    next_due = dict(session.execute(select(ChoreState.name, ChoreState.next_due)).tuples().all())
    ranked = select(
        ChoreRun,
        func.row_number()
        .over(partition_by=ChoreRun.chore, order_by=(ChoreRun.started_at.desc(), ChoreRun.id.desc()))
        .label("rank"),
    ).subquery()
    newest = aliased(ChoreRun, ranked)
    latest = {run.chore: run for run in session.scalars(select(newest).where(ranked.c.rank == 1))}
    return [
        ChoreRead(
            name=chore.name,
            purpose=chore.purpose,
            kind=chore.kind,
            acts=chore.acts,
            autonomy=chore.autonomy,
            period_seconds=None if isinstance(chore.period, At) else chore.period.total_seconds(),
            schedule=chore.period.cron if isinstance(chore.period, At) else None,
            mechanism=MECHANISM,
            escalation=cast("Literal['escalate-once', 'silent']", chores.escalation),
            next_due=next_due.get(chore.name),
            last_run=ChoreRunRead.model_validate(latest[chore.name]) if chore.name in latest else None,
        )
        for chore in chores.declared()
    ]


def list_runs(chores: Chores, session: Session, name: str, *, limit: int) -> list[ChoreRun]:
    """The newest runs of one chore.

    Raises:
        NotFoundError: no chore of that name is declared.
    """
    chores.find(name)
    return list(
        session.scalars(
            select(ChoreRun)
            .where(ChoreRun.chore == name)
            .order_by(ChoreRun.started_at.desc(), ChoreRun.id.desc())
            .limit(limit)
        )
    )

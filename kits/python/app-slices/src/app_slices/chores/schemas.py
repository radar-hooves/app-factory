"""Pydantic schemas for chores."""

import datetime
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict


class ChoreRunRead(BaseModel):
    """One run of a chore."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chore: str
    trigger: Literal["schedule", "hand"]
    actor: str | None
    started_at: datetime.datetime
    ended_at: datetime.datetime | None
    outcome: Literal["running", "succeeded", "failed", "interrupted"]
    note: str | None


class ChoreRead(BaseModel):
    """A declared chore: its facts for the self-management index, when it is next due, and its last run.

    `mechanism` and `escalation` are the same for every chore: `app scheduled job`,
    and `escalate-once` (`silent` where the app takes no alerts slice).
    """

    name: str
    purpose: str
    kind: Literal["operational", "application"]
    acts: bool
    autonomy: Literal["R0", "R1", "R2"]
    #: The interval of an interval chore, or else `schedule`, its `At` cron expression.
    period_seconds: float | None
    schedule: str | None
    mechanism: str
    escalation: Literal["escalate-once", "silent"]
    next_due: datetime.datetime | None
    last_run: ChoreRunRead | None

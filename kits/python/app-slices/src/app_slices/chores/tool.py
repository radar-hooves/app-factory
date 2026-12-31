"""MCP tool over the chores slice: the self-management index's read, a chore's history, and a run by hand.

An app registers it on its own server, behind its own gate (`meta`), naming who
calls (`actor`):

    chores.register_tool(mcp, meta=requires("admin", write=True), actor=resolve_actor)
"""

import asyncio
from collections.abc import Callable
from typing import TYPE_CHECKING, Literal, Protocol

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError

from app_slices.chores import service
from app_slices.chores.errors import ChoresError
from app_slices.chores.routes import refusal
from app_slices.chores.schemas import ChoreRunRead

if TYPE_CHECKING:
    from app_slices.chores.runner import Chores

MAX_LIMIT = 100


class Actor(Protocol):
    """Whoever `actor` resolves: anything with the id a hand run records."""

    @property
    def id(self) -> str: ...


def register(runner: Chores, mcp: FastMCP, *, meta: dict[str, object], actor: Callable[[], Actor]) -> None:
    """Register the `chores` dispatcher on `mcp`."""

    def _list() -> list[dict[str, object]]:
        with runner._sessions()() as session:
            return [chore.model_dump(mode="json") for chore in service.list_chores(runner, session)]

    def _runs(name: str, limit: int) -> list[dict[str, object]]:
        with runner._sessions()() as session:
            runs = service.list_runs(runner, session, name, limit=limit)
            return [ChoreRunRead.model_validate(run).model_dump(mode="json") for run in runs]

    @mcp.tool(meta=meta)
    async def chores(
        action: Literal["list", "runs", "run"],
        name: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, object]] | dict[str, object]:
        """The functions this app runs once per period, and their history.

        Actions:
            list: every chore with its facts for the self-management index (name,
                purpose, kind, acts, autonomy, period_seconds, schedule, mechanism,
                escalation), when it is next due and its last run.
            runs: the newest runs of one chore, newest first. Needs `name`.
            run: start one run of a chore now and return it, `running`; its
                schedule is untouched. Needs `name`. Refused while it is running.

        Args:
            action: "list", "runs" or "run".
            name: the chore's name, as `list` shows it.
            limit: how many runs `runs` returns, 1 to 100.
        """
        if action == "list":
            return await asyncio.to_thread(_list)
        if name is None:
            raise ToolError(f"{action} needs a name")
        try:
            if action == "runs":
                return await asyncio.to_thread(_runs, name, max(1, min(limit, MAX_LIMIT)))
            run = await runner.run_by_hand(name, actor().id)
        except ChoresError as exc:
            raise ToolError(bytes(refusal(exc).body).decode()) from exc
        return ChoreRunRead.model_validate(run).model_dump(mode="json")

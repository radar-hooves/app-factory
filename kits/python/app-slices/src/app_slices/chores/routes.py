"""HTTP routes for chores: the operator's side, which the admin page calls.

In the factory's `api/main.py`:

    api_router.include_router(
        chores.router(
            session=get_session,
            actor=get_current_user,
            read=module_dependency("admin"),
            write=module_dependency("admin", write=True),
        ),
        prefix="/chores",
        tags=["chores"],
    )

A chore's own schedule is the runner's (`Chores.supervise`); these only read and run by hand.
"""

import logging
from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING, Annotated, Protocol

from fastapi import APIRouter, Depends, Query, Request, params
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app_slices.chores import service
from app_slices.chores.errors import ChoresError
from app_slices.chores.schemas import ChoreRead, ChoreRunRead

if TYPE_CHECKING:
    from app_slices.chores.runner import Chores

logger = logging.getLogger(__name__)

MAX_PAGE_SIZE = 100


class Actor(Protocol):
    """Whoever the `actor` dependency resolves: the app's user row, or anything with its username."""

    @property
    def username(self) -> str: ...


def refusal(exc: ChoresError) -> JSONResponse:
    """The household error body (`{"error", "message"}`), as an app's own handlers write it."""
    return JSONResponse(status_code=exc.status_code, content={"error": exc.error_code, "message": str(exc)})


def _refused(request: Request, exc: ChoresError) -> JSONResponse:
    context = {"path": request.url.path, "method": request.method}
    logger.warning("%s: %s", type(exc).__name__, exc, extra=context)
    return refusal(exc)


def router(
    chores: Chores,
    *,
    session: Callable[..., Iterator[Session]],
    actor: Callable[..., Actor],
    read: params.Depends,
    write: params.Depends,
) -> APIRouter:
    """The chores routes, bound to this app.

    Args:
        chores: the app's `Chores`.
        session: the app's session generator, taken with `scope="function"`.
        actor: a dependency resolving the caller, recorded on a hand run.
        read: the gate on every route.
        write: the further gate on a run.
    """
    routes = APIRouter(dependencies=[read])

    @routes.get("/", response_model=list[ChoreRead], operation_id="listChores")
    def list_chores(db: Annotated[Session, Depends(session, scope="function")]) -> list[ChoreRead]:
        """Every declared chore with its facts, when it is next due and its last run."""
        return service.list_chores(chores, db)

    @routes.get("/{name}/runs", response_model=list[ChoreRunRead], operation_id="listChoreRuns")
    def list_chore_runs(
        request: Request,
        name: str,
        db: Annotated[Session, Depends(session, scope="function")],
        limit: int = Query(default=20, ge=1, le=MAX_PAGE_SIZE, description="How many of the newest to return"),
    ) -> list[ChoreRunRead] | JSONResponse:
        """The newest runs of one chore, newest first.

        Raises:
            NotFoundError: no chore of that name is declared.
        """
        try:
            runs = service.list_runs(chores, db, name, limit=limit)
        except ChoresError as exc:
            return _refused(request, exc)
        return [ChoreRunRead.model_validate(run) for run in runs]

    @routes.post("/{name}/run", response_model=ChoreRunRead, dependencies=[write], operation_id="runChore")
    async def run_chore(
        request: Request, name: str, user: Annotated[Actor, Depends(actor)]
    ) -> ChoreRunRead | JSONResponse:
        """Start one run of a chore now and return it, `running`. Its schedule is untouched.

        Raises:
            NotFoundError: no chore of that name is declared.
            ConflictError: it is already running, in this process or another.
        """
        try:
            run = await chores.run_by_hand(name, user.username)
        except ChoresError as exc:
            return _refused(request, exc)
        return ChoreRunRead.model_validate(run)

    return routes

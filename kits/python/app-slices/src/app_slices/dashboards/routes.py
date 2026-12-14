"""HTTP routes for user-arranged dashboards (`app-factory docs/design/dashboards.md`).

An app mounts them with its own session, caller and gate, the same dependencies its own routes
use. In the factory's `api/main.py`:

    api_router.include_router(
        dashboards.router(
            domains=api,  # imports every api/<domain>/dashboards.py
            session=get_session,
            actor=get_current_user,
            gate=Depends(require_app_module),
        ),
        prefix="/dashboards",
        tags=["dashboards"],
    )

Every route is the caller's own: another person's dashboard is a 404.
"""

import uuid
from collections.abc import Callable, Iterator
from types import ModuleType
from typing import Annotated, Protocol

from fastapi import APIRouter, Depends, Header, Query, Response, params
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app_slices.dashboards import service
from app_slices.dashboards.declare import discover
from app_slices.dashboards.schemas import (
    Dashboard,
    DashboardComponent,
    DashboardCreate,
    DashboardPreset,
    DashboardReset,
    DashboardSummary,
    DashboardUpdate,
)


class Actor(Protocol):
    """Whoever the `actor` dependency resolves: the app's user row, or anything with its id."""

    @property
    def id(self) -> uuid.UUID: ...


def _etag(dashboard: Dashboard) -> str:
    return f'"{dashboard.version}"'


def _matches(if_none_match: str | None, etag: str) -> bool:
    """RFC 9110 weak comparison: `W/"3"` names `"3"`, a comma list is searched, `*` matches."""
    if not if_none_match:
        return False
    opaque = etag.removeprefix("W/")
    return any(tag == "*" or tag.removeprefix("W/") == opaque for tag in (t.strip() for t in if_none_match.split(",")))


def _refused(exc: service.DashboardsError) -> JSONResponse:
    """The household error body (`{"error", "message"}`); a stale write also carries the current dashboard."""
    body: dict[str, object] = {"error": exc.error_code, "message": str(exc)}
    if isinstance(exc, service.StaleVersion):
        body["dashboard"] = exc.dashboard.model_dump(mode="json")
    return JSONResponse(status_code=exc.status_code, content=body)


def router(
    *,
    domains: ModuleType,
    session: Callable[..., Iterator[Session]],
    actor: Callable[..., Actor],
    gate: params.Depends,
) -> APIRouter:
    """The dashboard routes, bound to this app.

    Args:
        domains: the package whose `<domain>/dashboards.py` modules declare components and
            presets (`declare.discover`); imported here, once.
        session: the app's session generator, taken with `scope="function"` so the session
            commits before the response is sent.
        actor: a dependency resolving the caller; every query is filtered by its id.
        gate: the gate on every route: any signed-in member of the app.
    """
    discover(domains)
    routes = APIRouter(dependencies=[gate])

    @routes.get("/components", response_model=list[DashboardComponent], operation_id="listDashboardComponents")
    def list_components(
        surface: Annotated[str, Query(min_length=1, max_length=100)],
    ) -> list[DashboardComponent] | JSONResponse:
        """The components the app declares for `surface`: title, sizes and config schema."""
        try:
            return service.list_components(surface)
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.get("/presets", response_model=list[DashboardPreset], operation_id="listDashboardPresets")
    def list_presets(
        surface: Annotated[str, Query(min_length=1, max_length=100)],
    ) -> list[DashboardPreset] | JSONResponse:
        """The presets the app declares for `surface`."""
        try:
            return service.list_presets(surface)
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.get("", response_model=list[DashboardSummary], operation_id="listDashboards")
    def list_dashboards(
        surface: Annotated[str, Query(min_length=1, max_length=100)],
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> list[DashboardSummary] | JSONResponse:
        """The caller's dashboards on `surface`, by position; a first visit clones the default preset."""
        try:
            return service.list_dashboards(db, caller.id, surface)
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.post("", response_model=Dashboard, status_code=201, operation_id="createDashboard")
    def create_dashboard(
        data: DashboardCreate,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> Dashboard | JSONResponse:
        """A new dashboard after the caller's last on the surface: empty, or cloned from `preset`."""
        try:
            return service.create_dashboard(db, caller.id, data.surface, data.name, data.preset)
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.get("/{dashboard_id}", response_model=Dashboard, operation_id="getDashboard")
    def get_dashboard(
        dashboard_id: uuid.UUID,
        response: Response,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
        if_none_match: Annotated[str | None, Header()] = None,
    ) -> Dashboard | Response:
        """One dashboard with its `ETag`; a request naming that tag gets 304 and no body."""
        try:
            dashboard = service.get_dashboard(db, caller.id, dashboard_id)
        except service.DashboardsError as exc:
            return _refused(exc)
        etag = _etag(dashboard)
        if _matches(if_none_match, etag):
            return Response(status_code=304, headers={"ETag": etag})
        response.headers["ETag"] = etag
        return dashboard

    @routes.put("/{dashboard_id}", response_model=Dashboard, operation_id="updateDashboard")
    def update_dashboard(
        dashboard_id: uuid.UUID,
        data: DashboardUpdate,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> Dashboard | JSONResponse:
        """Replace the whole layout read at `version`: 409 with the current dashboard when it has moved."""
        try:
            return service.update_dashboard(
                db, caller.id, dashboard_id, version=data.version, items=data.items, name=data.name
            )
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.post("/{dashboard_id}/reset", response_model=Dashboard, operation_id="resetDashboard")
    def reset_dashboard(
        dashboard_id: uuid.UUID,
        data: DashboardReset,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> Dashboard | JSONResponse:
        """Replace the layout from `preset` (the surface's default when none is named)."""
        try:
            return service.reset_dashboard(db, caller.id, dashboard_id, version=data.version, preset=data.preset)
        except service.DashboardsError as exc:
            return _refused(exc)

    @routes.delete("/{dashboard_id}", status_code=204, operation_id="deleteDashboard")
    def delete_dashboard(
        dashboard_id: uuid.UUID,
        db: Annotated[Session, Depends(session, scope="function")],
        caller: Annotated[Actor, Depends(actor)],
    ) -> Response:
        """Delete one of the caller's dashboards."""
        try:
            service.delete_dashboard(db, caller.id, dashboard_id)
        except service.DashboardsError as exc:
            return _refused(exc)
        return Response(status_code=204)

    return routes

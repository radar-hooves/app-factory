"""The OpenAPI document of the routes an app wrote itself, for its generated frontend types.

A route whose endpoint this package defines is typed by the kit that calls it, so a
release here changes no app's types. `/openapi.json` still serves everything.

    python -m app_slices.openapi <module>:<app>
"""

import contextlib
import importlib
import json
import sys
from typing import Any

from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi
from fastapi.routing import RouteContext, iter_route_contexts


def _ours(route: RouteContext) -> bool:
    module: str = getattr(route.endpoint, "__module__", "")
    return module.split(".")[0] == __package__


def app_openapi(app: FastAPI) -> dict[str, Any]:
    """`app.openapi()` without the routes this package defines."""
    return get_openapi(
        title=app.title,
        version=app.version,
        openapi_version=app.openapi_version,
        description=app.description,
        routes=[route for route in iter_route_contexts(app.routes) if not _ours(route)],
        webhooks=app.webhooks.routes,
        separate_input_output_schemas=app.separate_input_output_schemas,
    )


def main(target: str) -> None:
    module, _, name = target.partition(":")
    # Importing an app may print; stdout is the document's alone.
    with contextlib.redirect_stdout(sys.stderr):
        document = app_openapi(getattr(importlib.import_module(module), name))
    print(json.dumps(document))


if __name__ == "__main__":
    main(sys.argv[1])

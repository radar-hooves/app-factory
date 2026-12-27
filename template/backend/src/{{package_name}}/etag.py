"""Conditional GET: a file's tag from its content, and `If-None-Match` compared as RFC 9110 §13.1.2 requires.

An image build gives every file one fixed mtime, so a date, or a tag made of mtime and size, can stay the
same across two builds whose bytes differ.
"""

import hashlib
import os
from pathlib import Path
from typing import Any

from starlette.responses import FileResponse


def bytes_etag(data: bytes) -> str:
    """A strong tag of `data`."""
    return '"' + hashlib.sha256(data).hexdigest()[:16] + '"'


def content_etag(path: str | os.PathLike[str]) -> str:
    """A strong tag of the file's bytes, read on every call since a development rebuild changes them."""
    return bytes_etag(Path(path).read_bytes())


class TaggedFileResponse(FileResponse):
    """A `FileResponse` under the caller's `etag`, with no `Last-Modified`."""

    def __init__(
        self, path: str | os.PathLike[str], *, etag: str, headers: dict[str, str] | None = None, **kwargs: Any
    ) -> None:
        super().__init__(path, headers={**(headers or {}), "ETag": etag}, **kwargs)

    def set_stat_headers(self, stat_result: os.stat_result) -> None:
        super().set_stat_headers(stat_result)
        del self.headers["last-modified"]

    def _should_use_range(self, http_if_range: str) -> bool:
        # Starlette's reads `Last-Modified`, which this response does not carry.
        return http_if_range == self.headers["etag"]


def etag_matches(if_none_match: str | None, etag: str) -> bool:
    """Whether `If-None-Match` names `etag`, weakly: `W/"x"` matches `"x"`, a comma list is searched, `*` matches.

    A hop in front of the app (the CDN edge) may weaken a strong tag it forwards, so an exact string compare never answers 304.
    """
    if not if_none_match:
        return False
    opaque = etag.removeprefix("W/")
    return any(tag == "*" or tag.removeprefix("W/") == opaque for tag in (t.strip() for t in if_none_match.split(",")))

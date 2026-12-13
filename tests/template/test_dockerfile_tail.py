"""The runtime stage is named, so an app's own stages below the marker can build on it."""

import re
from pathlib import Path

from render import render

MARKER = "# App-owned below this line"


def test_the_runtime_stage_is_named_and_last_above_the_marker(tmp_path: Path) -> None:
    text = (render(tmp_path / "app") / "Dockerfile").read_text()
    above = text[: text.index(MARKER)]
    assert re.findall(r"^FROM .*$", above, re.M)[-1].endswith(" AS runtime")


def test_the_image_carries_its_revision_as_an_oci_label(tmp_path: Path) -> None:
    text = (render(tmp_path / "app") / "Dockerfile").read_text()
    assert "LABEL org.opencontainers.image.revision=${GIT_SHA}" in text.split(MARKER)[0]


def test_every_base_image_is_pinned_to_a_digest(tmp_path: Path) -> None:
    text = (render(tmp_path / "app") / "Dockerfile").read_text()
    bases = re.findall(r"^FROM (\S+) AS (?!package\b|debian-archive\b)", text.split(MARKER)[0], re.M)
    external = [b for b in bases if b not in {"builder", "runtime", "scratch"}]
    assert len(external) == 3
    assert all(re.search(r"@sha256:[0-9a-f]{64}$", b) for b in external), external

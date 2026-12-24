"""The container healthcheck polls `/api/system/live` and passes on a 200 alone; it is no copier answer."""

from render import render


def test_the_probe_requires_a_200_from_the_liveness_route() -> None:
    text = (render() / "compose.yaml").read_text()
    probe = text[text.index("healthcheck:") : text.index("interval:")]
    assert "localhost:8398/api/system/live" in probe
    assert "response.getcode() == 200 else 1" in probe
    assert "openapi" not in probe

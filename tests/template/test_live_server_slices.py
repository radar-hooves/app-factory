"""The E2E backend's starter and the harness it boots the app with are rendered for every app."""

from pathlib import Path

from render import render


def test_a_lean_app_keeps_the_backend_the_suites_start(tmp_path: Path) -> None:
    app = render(tmp_path / "app", omitted_slices="[agent, alerts, feedback, files]")
    for name in ("e2e_server.py", "live_server.py"):
        assert (app / "backend/tests/support" / name).exists()

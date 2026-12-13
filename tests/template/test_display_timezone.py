"""One display time zone: the root setting exists, and the agent slice no longer carries a second."""

from pathlib import Path

from render import render


def test_one_display_timezone_setting_and_no_quota_zone(tmp_path: Path) -> None:
    src = render(tmp_path / "app") / "backend" / "src" / "factory_selftest"
    assert 'display_timezone: str = "Australia/Brisbane"' in (src / "config" / "__init__.py").read_text()
    assert "quota_timezone" not in "".join(p.read_text() for p in src.rglob("*.py"))

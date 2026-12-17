"""`calls_models` stamps the one-shot model call, and an app that does not answer it carries none of it."""

from pathlib import Path

from render import render


def test_the_call_is_stamped_only_when_asked_for(tmp_path: Path) -> None:
    on = render(tmp_path / "on", calls_models="true") / "backend"
    off = render(tmp_path / "off") / "backend"
    assert (on / "src/factory_selftest/llm.py").is_file()
    assert (on / "src/factory_selftest/config/sections/llm.py").is_file()
    assert (on / "tests/test_llm.py").is_file()
    assert '"openai>=' in (on / "pyproject.toml").read_text()
    assert not (off / "src/factory_selftest/llm.py").exists()
    assert not (off / "src/factory_selftest/config/sections/llm.py").exists()
    assert not (off / "tests/test_llm.py").exists()
    assert "openai" not in (off / "pyproject.toml").read_text()

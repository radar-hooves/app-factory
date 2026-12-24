"""The stamped shell links each icon size an app may draw separately, and keeps the SVG path."""

from render import render


def test_app_html_links_each_icon_size() -> None:
    html = (render() / "frontend/src/app.html").read_text()
    assert 'favicon.svg" type="image/svg+xml"' in html
    assert 'favicon-16.png" sizes="16x16"' in html
    assert 'favicon.png" sizes="32x32"' in html
    assert 'apple-touch-icon.png"' in html


def test_app_html_links_the_palette_sheet_only_with_the_settings_slice() -> None:
    taken = (render() / "frontend/src/app.html").read_text()
    omitted = (render(omitted_slices="[settings]") / "frontend/src/app.html").read_text()
    assert 'id="ds-palette"' in taken
    assert 'id="ds-palette"' not in omitted

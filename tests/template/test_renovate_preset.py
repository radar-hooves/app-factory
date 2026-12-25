"""An app stamped with no `github_repo` answer gets a valid renovate.json, with no malformed local preset."""

import json

from render import render


def test_empty_github_repo_renders_no_app_preset() -> None:
    extends = json.loads((render(github_repo="") / "renovate.json").read_text())["extends"]
    assert extends == ["local>radar-hooves/master-project", "docker:pinDigests"]


def test_github_repo_answer_renders_the_app_preset() -> None:
    extends = json.loads((render(github_repo="acme/widget") / "renovate.json").read_text())["extends"]
    assert extends == [
        "local>radar-hooves/master-project",
        "docker:pinDigests",
        "local>acme/widget//.github/renovate-app",
    ]


def test_the_dockerfile_syntax_line_is_never_pinned() -> None:
    """The rule is the stamp's own: one in a preset is outranked by `docker:pinDigests`, listed after it."""
    rules = json.loads((render() / "renovate.json").read_text())["packageRules"]
    assert [r["pinDigests"] for r in rules if "docker/dockerfile" in r["matchPackageNames"]] == [False]

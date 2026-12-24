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

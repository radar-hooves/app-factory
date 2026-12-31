"""The pytest plugin an app's `tests/conftest.py` names: `pytest_plugins = ["app_slices.wiring"]`.

Each part's wiring tests are a module an app's own test file imports (`app_slices.chores.wiring`),
so they run under the app's `conftest.py`; this has pytest rewrite their asserts.
"""

import pytest

pytest.register_assert_rewrite("app_slices.chores.wiring")

"""Every kit model, imported; and why each has no workspace column.

An app's `db/registry.py` spreads `WORKSPACE_EXEMPT` into its own, so a table this
package adds needs no app edit.
"""

from app_slices.chores.models import ChoreRun, ChoreState
from app_slices.dashboards.models import Dashboard
from app_slices.settings.models import SettingChange, SettingOverride

WORKSPACE_EXEMPT: dict[type, str] = {
    Dashboard: "personal-subject: the person who arranged it — one person's arrangement of a page; merging two members onto one row breaks the feature",
    ChoreState: "no per-workspace division: when each chore the app declares is next due, one row per chore for the whole deployment",
    ChoreRun: "no per-workspace division: the record of a chore's run, which is the app's and names no workspace",
    SettingOverride: "app-level settings row: a runtime setting is deployment-wide, read and written under the reserved admin entitlement (app-factory docs/design/settings.md)",
    SettingChange: "app-level settings row: the append-only audit trail for SettingOverride, same scope",
}

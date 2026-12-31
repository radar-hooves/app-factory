# Migrations a factory release carries

**A factory migration never names an app's revision.** The app's migrations are one chain; the factory's later migrations are a second branch that hangs off the last factory revision every app already holds. `copier update` then needs no repointing, whatever the app's own migrations are.

```
app:     …  d9e6 ── e1f7 ── 0048_own ── 0049_own ── 2bce ── 0050_own   ← app head
                      ╲                            (barrier,
                       ╲                            repointed)
factory:                ╲─ depends_on ── d943 ── f002                  ← factory head
```

**A barrier is the one exception.** A revision that changes what the app's own revisions reference (a key's type) must sit after every revision written before it and before every one written after, so it goes on the app's own chain and each app points its `down_revision` at its own head when it takes it. `2bce3d4f6105` (every key a UUID v7, `uuid7-rekey.md`) is the one barrier; in a fresh stamp it follows `e1f7a3b4c5d6`. A factory revision that touches a table a barrier changed names the barrier in `depends_on`.

- The first factory migration after `e1f7a3b4c5d6` sets `down_revision = None`, `branch_labels = ("factory",)` and `depends_on = "e1f7a3b4c5d6"`, the last revision that was chained by hand. Each later one sets `down_revision` to its factory predecessor and nothing else. None names a revision an app wrote.
- A factory migration that touches an app table (`users`, `workspaces`) adds that table's factory revision to `depends_on`, never the app's.
- A database holds a row per head that no other head depends on: the app chain's, the factory branch's and one for each mounted part's branch that has a revision. Everything that migrates runs `alembic upgrade heads` (entrypoint, `conftest.py`, the chat e2e server); `upgrade head` refuses two heads.
- An app writes its own migration with `alembic revision --autogenerate --head <its head>`; bare `revision` refuses two heads. It never writes a merge. A rollback names its target (`downgrade -1` and `stamp head` refuse two heads).
- `tests/migrations/test_migration_branch.py` holds the rule: no factory revision after `e1f7a3b4c5d6` chains onto anything but the factory or a barrier, and each barrier chains onto the app chain's last hand-chained revision or barrier.

## The package's branches

A kit's table changes in the kit. Each `app-slices` part with tables (`chores`, `dashboards`, `rate_limit`, `settings`) ships `app_slices/<part>/migrations/` in the wheel, one Alembic branch labelled with the part's name, so an app takes a new column by moving its manifest and lock. An app mounts a part by listing it twice: its `models` (with their `WORKSPACE_EXEMPT`) in `db/registry.py`, and its branch in `alembic.ini` (`app_slices:<part>/migrations` under `version_locations`, `path_separator = newline`). An app without a part has neither, so has none of its tables. `dashboards` and `settings` reference `users`.

- A branch's first revision has `down_revision = None`, `branch_labels = ("<part>",)` and `depends_on = "3f9a1c7d52e8"`, the last shared revision every app holds, whatever its parent there. Each later one sets `down_revision` to its predecessor. The revisions up to `3f9a1c7d52e8` stay in each app as its history.
- A model change ships its revision in the same release; `kits/python/app-slices/tests/test_migrations.py` fails one that does not.
- An app's `revision --autogenerate --head <its head>` writes into the app's own directory and proposes nothing for a mounted part's tables; it is refused while a part's revision is unapplied.
- An app that stops mounting a part keeps the table its own history made, and autogenerate offers to drop it. The app takes that as its own migration, or leaves the part's models listed.
- A history squashed into one file keeps the id `3f9a1c7d52e8`, which the branches resolve their dependency by, and describes the parts' tables as they stood before them: a squash that already holds a branch's column has that revision add it twice.

## A rollback

A database migrated by a newer image or package is at a revision this image cannot locate, and one `alembic_version` holds every branch, so no migration runs, the app's own included. `entrypoint.sh` then asks `app_slices.rollback`, which compares the database with this image's models (Alembic's `compare_metadata`, no revision lookup):

- A table or column the models need is missing: the start is refused (exit 1), naming it. Fix forward, or downgrade with the newer image first.
- Nothing is missing (extra tables and columns are what a rollback looks like): the app starts, and logs at ERROR that it is behind the database and no migration ran.

It sees tables and columns only: an unapplied migration that changes data, an index, a constraint or a type starts.

An app with its own code reading `ScriptDirectory.get_current_head()` or `MigrationContext.get_current_revision()` (a version page, an admin migration status page, a custom e2e server) reads `get_heads()` and `get_current_heads()` instead: both raise once `alembic_version` holds two rows. The first factory branch migration is `d943d70b8845`.

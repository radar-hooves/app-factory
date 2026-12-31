"""The household web app's shared slices, imported rather than stamped.

An app MOUNTS a part (includes its router; where it has tables, imports its
`models` in `db/registry.py` and lists its `migrations` in `alembic.ini`),
CONFIGURES it through its arguments, and ADDS its own tables, routes and pages
beside it. It never edits a file here; a need this
package does not meet is a request to app-factory.
"""

# Chores

A chore is a function an app declares with a period: an interval, or `At` a wall-clock time. It runs once per period or slot across every process the app runs (all gunicorn workers, and an app's own worker process where one exists), never once per worker. Every run is recorded; a failing or silent one raises an alert; the operator or an agent can run one by hand. Code: `app_slices.chores` (`kits/python/app-slices`), which an app mounts and never copies; `chores.py` in the app constructs its one `Chores`, and the app runs `app_slices.chores.wiring` as its own test. An app that omits `users` (nothing to gate the routes on) or has no tool to spare omits `chores`: the routes and the tool leave the render, and the runner, tables and declared chores stay.

The word is the one yggdrasil's trove runner uses (`Job(run_once, interval)`). "Jobs" already means agent jobs here.

## The contract

```python
@dataclass(frozen=True, slots=True)
class Chore:
    name: str          # lowercase words joined by hyphens, unique; the alert key is "chore:<name>"
    run_once: Callable[[], str | None] | Callable[[], Awaitable[str | None]]
    period: timedelta | At  # an interval > 0, or At("0 7 * * *")
    purpose: str       # one line, for the self-management index
    kind: Literal["operational", "application"]
    acts: bool         # False: notifies only
    autonomy: Literal["R0", "R1", "R2"]
    margin: timedelta = timedelta(hours=1)  # how late a finished run may be before the chore is silent
```

`run_once` takes no arguments and returns the run's note: what it did, or why it did nothing. A sync one runs in a thread; an async one is awaited on the loop of the process that claimed it (the agent slice's sweeps are async). It opens its own session with `get_session_factory()`.

An app lists its own in `app_hooks.CHORES`, an optional hook read with `getattr`, so `main.py` is never edited. The declared set is the factory's chores (the agent slice's `agent-orphans`, `agent-lessons`, `agent-retention`, each every 60 s, rendered only with that slice; the rate limiter's `limiter.chore`, `rate-limit-retention`, only while it is on) plus the app's. `create_app()` refuses to start with a `RuntimeError` on a malformed or duplicate name, a period that is not positive, a margin that is not positive, or an `At` that is not a five-field cron expression with a slot.

```python
Chore(name="bank-read", period=At("0 3 * * *"), margin=timedelta(hours=2), ...)  # 03:00 household time; may take 2 h
Chore(name="order-pull", period=timedelta(hours=3), ...)                         # every 3 h; silent an hour after it is owed
```

## What the app holds

```python
chores = Chores(declared=..., engine=get_engine, sessions=get_session_factory, zone=..., scheduled=..., alerts=...)

chores.router(session=, actor=, read=, write=)  # api/main.py
chores.register_tool(mcp, meta=, actor=)        # mcp/server.py
chores.lifespan(app)                            # main.py
```

`declared` is asked each time, `scheduled` answering False leaves the schedule to another process, and `alerts` is any `raise_alert` and `clear_alert` (`AlertSink`); without one a failing or silent chore is only logged. A host app leaves out a part by leaving out its line. It replaces one route by registering its own at the same path first, which is then the one served (`/openapi.json` still documents the kit's), and the tool by registering its own `chores` in place of `register_tool`.

## Once per period

```
every worker, every tick (min(15 s, shortest period))
  └─ next_due read cheaply: due? ── no ──► nothing
        │ yes
        ▼
  session advisory locks  CHOR then CHOS, each on its own connection
        │ not acquired ──► another process runs it: skip silently
        ▼
  settle orphans (neither session holds its lock) ──► failed
  UPDATE chores SET next_due = now()+period
     WHERE name=? AND (next_due <= now() OR next_due > now()+period) RETURNING name
        │ no row ──► not due (another process claimed the period): release, record nothing
        ▼
  delete this chore's runs older than 30 days; insert run `running`; commit
  run_once ──► UPDATE chore_runs ... WHERE id=? AND outcome='running'; release both locks
```

- **The period is the database's.** An advisory lock alone would let five workers each run in turn. `chores.next_due`, advanced by one atomic UPDATE on the database clock, is what makes it once. The second disjunct clamps a period shortened since the last run.
- **Each active chore holds two connections** with independent advisory locks. Losing one session still blocks a second claim. Losing both permits recovery, so writes must tolerate a retry. The two-int keys use reserved classes separate from app bigint keys. Each lock commits immediately. A connection that cannot unlock is invalidated.
- **Cancellation** of a hand request leaves the claim and its handoff to the executor together. Shutdown drains pending claims before interrupting runs.
- **Shutdown** (`chores.shutdown()`, from the lifespan, engine still open) cancels this process's async runs, marks every run it holds `interrupted`, puts a scheduled run's `next_due` back to now at the latest, so the period it claimed runs again on the next process to look, and releases its locks. The supervisor claims nothing once it is stopping. A sync thread cannot be stopped; its record attempt finds the run settled and changes nothing.
- An app's own worker process joins the same claim with `await chores.supervise(stopping)`.

Tables `chores` (`name`, `next_due`, `silence_raised_at`) and `chore_runs` (`id`, `chore`, `trigger` `schedule|hand`, `actor`, `started_at`, `ended_at`, `outcome` `running|succeeded|failed|interrupted`, `note`). Neither is workspace-scoped (`app_slices.chores.models`, whose Alembic branch is `app_slices/chores/migrations/`).

## At a wall-clock time

`At` holds a five-field cron expression, read in the app's `display_timezone`; `cronsim` computes its slots. The claim is the same, with `next_due` holding the next slot, and a run starts within one tick of it.

| Stored `next_due`                                      | Effect                                     |
| ------------------------------------------------------ | ------------------------------------------ |
| none (a new chore)                                     | set to the next slot; no run               |
| a slot that has come, however long ago                 | runs once; moves to the next slot          |
| anything else but the next slot (the schedule changed) | moves to the next slot; no run             |

The time is the household's wall clock on both sides of a clock change: a time daylight saving skips runs as the clock jumps forward; a repeated time runs once, at the first. A hand run leaves `next_due` alone. A catch-up runs however late it is, so a job that is worthless after its hour checks the time itself.

## Alerts

Two, through the alerts slice's in-process producer API. Each is raised once per distinct state, never once per run or tick, which would mark it unread every period. With the alerts slice omitted both are logged and nobody is alerted.

A fault that stands reaches a new state, and alerts again, at 1, 2, 4, 8 and 16 days. That tells a job that failed once from one failing for days, and stops short of a daily nag.

**Failing, `chore:<name>`.** Raised when a run fails (or an orphan is settled failed) and the previous result was a success, there was none, the failure note changed, or the streak of failures reached a new state. "bank-read failed" in the first day; after it "bank-read has been failing for 4 days", with how many runs in a row have failed and since when. Any `succeeded` run clears it; `interrupted` raises, clears and counts for nothing. A streak is read from `chore_runs`, so it reaches back 30 days at most.

**Silent, `chore:<name>:silent`.** Raised when the chore has been owed a finished run for longer than its `margin`, whatever the cause. Any finish, good or failed, clears it. A run is owed since the earliest of:

| What stands                                                            | Owed since                               | Catches                                                     |
| ---------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------- |
| `next_due` has passed                                                  | `next_due`                               | nobody claims it: never started, the claim failing          |
| a run is still `running`                                               | its start                                | stuck, or its process killed (no wait for the next period)  |
| scheduled runs `interrupted`, none finished since the last finished run | the period or slot after the oldest one  | every run cut short by a restart                            |

Every process looks at every chore each tick, on the database clock, whether or not claiming worked, so the alarm needs neither the run nor the process it watches. `chores.silence_raised_at`, written under a row lock, makes it one alert across processes. A run caught up after an outage is owed from its own start, so it raises nothing. If every process is gone, nothing inside the app can say so: `/api/system/live` and the container healthcheck do.

A chore whose run takes longer than an hour declares a longer `margin`.

## By hand

`POST /api/chores/{name}/run` (`admin:write`) and the `chores` MCP tool's `run` action start one run now and return it `running`: unknown name is 404, a chore already running anywhere is 409. A hand run does not touch `next_due`. `GET /api/chores` and `GET /api/chores/{name}/runs` (`admin`), and the tool's `list` and `runs`, read facts, next due time and history. `list` adds the two facts constant for every chore: mechanism `app scheduled job`, escalation `escalate-once` (`silent` without alerts).

## Relation to agent jobs

The agent slice's old `jobs.supervise()` ran its three sweeps on every worker each minute. They are now chores, so one loop per worker serves them and the app's own, and each runs on whichever worker claims the period. `retry_unsettled` reads the supervisor's stopping event for its early exit.

## Rejected

- **A loop per worker, unclaimed:** N workers run every chore N times a period.
- **APScheduler with a shared job store:** its FAQ names duplicate execution across processes; the claim above is the guard it lacks.
- **A second worker container per app:** a second image, health check and deploy for what the web workers can claim.
- **A godswood-style single leader:** one process runs everything, so a slow chore delays the rest and a dead leader stops all until re-election; the per-chore lock and `next_due` have neither.

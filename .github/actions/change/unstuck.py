"""Watch one Linux check without intercepting its streams or reading its arguments."""

import contextlib
import ctypes
import os
import signal
import subprocess
import sys
import time
from pathlib import Path


def tree():
    # The action shares its cgroup with other work. Follow every thread's children,
    # including setsid workers. The subreaper inherits them if their parent exits.
    pending = [(os.getpid(), None)]
    seen = set()
    while pending:
        pid, parent = pending.pop()
        if pid in seen:
            continue
        seen.add(pid)
        proc = Path(f"/proc/{pid}")
        try:
            for task in (proc / "task").iterdir():
                pending.extend((int(child), pid) for child in (task / "children").read_text().split())
            if parent is not None:
                yield proc, parent
        except FileNotFoundError, ProcessLookupError:
            continue


def progress():
    ticks = written = 0
    for proc, _ in tree():
        try:
            # utime through cstime include children already waited for. wchar counts
            # bytes passed to write calls, including pipes and cached file writes.
            fields = (proc / "stat").read_bytes().rsplit(b")", 1)[1].split()
            ticks += sum(map(int, fields[11:15]))
            for line in (proc / "io").read_bytes().splitlines():
                if line.startswith(b"wchar:"):
                    written += int(line.split()[1])
        except FileNotFoundError, ProcessLookupError, PermissionError:
            continue
    return ticks, written


def stop(sig):
    deadline = time.monotonic() + 10
    while True:
        for proc, parent in tree():
            # A worker may exit between enumeration and signalling: confirm its parent first.
            with contextlib.suppress(FileNotFoundError, ProcessLookupError):
                if int((proc / "stat").read_bytes().rsplit(b")", 1)[1].split()[1]) == parent:
                    os.kill(int(proc.name), sig)
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            return
        time.sleep(0.1)
        if time.monotonic() >= deadline:
            sig = signal.SIGKILL


cancelled = 0


def cancel(sig, frame):
    global cancelled
    cancelled = sig


def reap(own):
    # A subreaper inherits orphans. Left unreaped, a killed one still reads as alive to whoever killed it.
    with contextlib.suppress(ChildProcessError):
        while (dead := os.waitid(os.P_ALL, 0, os.WEXITED | os.WNOHANG | os.WNOWAIT)) and dead.si_pid != own:
            os.waitpid(dead.si_pid, 0)


def run(command, limit):
    with subprocess.Popen(command) as child:
        signal.signal(signal.SIGCHLD, lambda sig, frame: reap(child.pid))
        reap(child.pid)
        interval = min(15, limit / 3)
        last = time.monotonic()
        previous = progress()
        while True:
            sample = time.monotonic() + interval
            while not cancelled and (remaining := sample - time.monotonic()) > 0:
                try:
                    rc = child.wait(timeout=min(0.5, remaining))
                    if not cancelled:
                        return rc if rc >= 0 else 128 - rc
                except subprocess.TimeoutExpired:
                    continue
            if cancelled:
                stop(cancelled)
                return 128 + cancelled
            current = progress()
            now = time.monotonic()
            if current != previous:
                previous, last = current, now
            elif now - last >= limit and child.poll() is None:
                # env and shell launchers may have exec'd the tool since startup.
                name = os.path.basename(command[0])
                with contextlib.suppress(OSError):
                    name = os.path.basename(os.readlink(f"/proc/{child.pid}/exe"))
                print(
                    f"unstuck: {name} (pid {child.pid}, arguments redacted) had no CPU or writes for {now - last:.1f}s",
                    file=sys.stderr,
                )
                stop(signal.SIGTERM)
                return None


def main():
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, cancel)
    prctl = ctypes.CDLL(None, use_errno=True).prctl
    if prctl(36, 1, 0, 0, 0):  # PR_SET_CHILD_SUBREAPER
        raise OSError(ctypes.get_errno(), "cannot supervise descendants")
    limit = float(os.environ.get("CHANGE_IDLE_SECONDS", "300"))
    if not limit > 0:
        sys.exit("CHANGE_IDLE_SECONDS must be positive")
    realise = sys.argv[1] == "--realise"
    command = sys.argv[2:] if realise else sys.argv[1:]
    for attempt in range(3 if realise else 1):
        if cancelled:
            return 128 + cancelled
        if attempt:
            print(f"unstuck: retrying shell entry ({attempt + 1}/3)", file=sys.stderr)
        rc = run(command, limit)
        if rc is not None:
            return rc
    return 124


if __name__ == "__main__":
    sys.exit(main())

"""Provision a native PostgreSQL cluster for the pytest session."""

import logging
import secrets
import socket
import subprocess
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

logger = logging.getLogger(__name__)


def _postgres_bin(major: str) -> Path:
    if pg_ctl := which("pg_ctl"):
        try:
            version = subprocess.check_output([pg_ctl, "--version"], text=True).strip().split()[-1]
            if version == major or version.startswith(f"{major}."):
                return Path(pg_ctl).resolve().parent
        except OSError, subprocess.CalledProcessError:
            pass

    try:
        output = subprocess.check_output(
            ["nix", "build", "--no-link", "--print-out-paths", f"nixpkgs#postgresql_{major}^out"],
            stderr=subprocess.PIPE,
            text=True,
        )
    except OSError, subprocess.CalledProcessError:
        raise RuntimeError(
            f"Docker is unavailable and PostgreSQL {major} could not be found on PATH or through Nix."
        ) from None
    return Path(output.strip()) / "bin"


@contextmanager
def local_postgres(major: str) -> Iterator[dict[str, str]]:
    binaries = _postgres_bin(major)
    host = "127.0.0.1"
    user = "postgres"
    password = secrets.token_urlsafe(24)
    # In memory where the host offers it (Linux), so the cluster never writes to disk.
    memory = "/dev/shm" if Path("/dev/shm").is_dir() else None
    with TemporaryDirectory(prefix="pytest-postgres-", dir=memory) as directory:
        data = Path(directory) / "data"
        log = Path(directory) / "postgres.log"
        subprocess.run(
            [
                binaries / "initdb",
                "-D",
                data,
                "-U",
                user,
                "-A",
                "scram-sha-256",
                "--pwfile=/dev/stdin",
                "--encoding=UTF8",
            ],
            input=f"{password}\n",
            text=True,
            check=True,
            stdout=subprocess.DEVNULL,
        )
        with socket.socket() as reservation:
            reservation.bind((host, 0))
            port = reservation.getsockname()[1]
        pg_ctl = [str(binaries / "pg_ctl"), "-D", str(data), "-w"]
        try:
            options = f"-h {host} -p {port} -k '' -c max_connections=400"
            started = subprocess.run(
                [*pg_ctl, "-l", log, "-o", options, "start"], stdout=subprocess.DEVNULL, check=False
            )
            if started.returncode:
                raise RuntimeError(log.read_text() if log.exists() else "PostgreSQL failed to start.")
            logger.info("Started native PostgreSQL %s test cluster on %s:%d.", major, host, port)
            yield {"host": host, "port": str(port), "user": user, "password": password}
        finally:
            if (data / "postmaster.pid").exists():
                subprocess.run([*pg_ctl, "-m", "fast", "stop"], stdout=subprocess.DEVNULL, check=True)

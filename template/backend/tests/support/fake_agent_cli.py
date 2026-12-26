#!/usr/bin/env python3
"""Stand-in for `claude -p ... --output-format stream-json`.

Run as a REAL subprocess by test_agent_api.py (via `AgentSettings.executable`
pointed at this file), so that test exercises the `agent_common` driver's
actual argv and environment construction rather than a mock standing in for it — the "drives
a fake CLI through argv, env, ownership and SSE framing" proof
`app-factory docs/design/agent-console.md` asks chunk 1 for.

Speaks just enough of the wire format: one `system`/`init` event carrying a
session id, one `assistant` event whose text ECHOES what this process was
actually invoked with (the question, the tool flags, the MCP config path and
whether `--strict-mcp-config` rode beside it, the model read off
`CLAUDE_CONFIG_DIR/settings.json`, and every telemetry variable the driver's
`environment()` may have set) so the test can assert on argv and env by
reading the stream rather than a side channel, and one `result` event.

`--resume <id>` re-emits that SAME id — the real CLI's own behaviour
`ownership.py`'s docstring measures and is built on — so a resumed turn
claims no new row.

A question of exactly `__crash__` exits 3 having printed nothing, so the
suite can also drive the driver's OWN synthetic error frame (a CLI that dies
badly) rather than only the happy path.

A question of exactly `__giant__` emits one `assistant` frame whose text is
`GIANT_TEXT_SIZE` bytes — comfortably past asyncio's default 64 KiB
`StreamReader` limit — so the suite can drive `ask()`'s own `readline()` loop
against a line actually big enough to raise `ValueError: Separator is found,
but chunk is longer than limit` were `create_subprocess_exec`'s `limit=` not
raised. A real line that size is a `user`/`tool_result` frame carrying many
rows; this fakes the size, not the frame shape, since the size is the whole
defect.

A question of exactly `__mcp_probe__` does something else again: it reads
the `--mcp-config` file this process was handed, expands `${VAR}` in the one
server entry's `url` and `headers` from this process's environment, runs its
`headersHelper` command exactly as the real CLI's own
(Zod-validated) `headersHelper` field is described -- a shell command whose
stdout is a JSON object of header key/value strings -- and makes one real
HTTP GET at the server's `url` with those headers. This is what proves a
persona's `.mcp.json` actually presents the bearer its own MCP server
demands, without depending on the real `claude` binary's own headersHelper
implementation (verified separately, out of this fake CLI's reach, against
the pinned Dockerfile version's own bundled schema). A stdio entry is started
instead, as the real CLI starts one (this process's environment under the
entry's own `env`), and asked to `initialize`; its answer is reported.

Every `assistant` frame carries `stop_reason: null`, as every one stream-json
prints does (measured on 2.1.283), and the result line carries
`structured_output` whenever `--json-schema` rode on the argv, exactly as the
real CLI would.

With `--input-format stream-json` on the argv this is a different program,
as the real CLI is (measured on 2.1.283, `stream_json_session` below): the
prompt on the command line is ignored, every `user` frame on stdin is one
turn, `--replay-user-messages` echoes each frame back as its turn starts,
the process stays alive between turns for as long as stdin is open, and it
exits once stdin closes and every frame already read has been answered. Each
turn's frame text is the trigger there. `__hang__` never answers, standing
in for a turn still working when a test stops it; `__chatty_stderr__` writes
past a 64 KiB pipe buffer to stderr before answering, so a run whose stderr
is not drained beside its stdout blocks; `__await_message__` holds its turn
open until the NEXT frame is on stdin, so a test can send a message while a
turn is genuinely still working; `__image__:<path>` answers with a Read of
that file in the real tool-result shape (the image's bytes twice, as the
Messages API block and as the CLI's own `tool_use_result`);
`__secret_stderr__` exits 2 having written a bearer token and a signed URL
to stderr. Every turn appends its frame to a transcript at
`$CLAUDE_CONFIG_DIR/projects/<cwd>/<session>.jsonl`, where the real CLI
keeps one.

A one-shot turn (`-p`) keeps that transcript too, the question as it starts
and the answer once given, as a chat reads a conversation back from it.
`__hang__` names the session and then never answers, standing in for a
turn a stop ends. With `fakeAgentPace` in the persona's settings.json
(seconds between words; the driver passes this process no environment of
the test's own, so the persona's home is where it can be said), the answer
is prose streamed a word at a time as `stream_event` deltas before
the whole `assistant` event, as `--include-partial-messages` streams it: a
turn slow enough for a page to be refreshed or stopped under it.

A question opening `__write__:<path>:<text>` writes the rest of its first
line to `<path>` under the working folder through a `Write` step, its
`tool_use` and its `tool_result` both printed and kept, before answering, as
the real CLI reports a document it wrote. Every transcript line carries a
`uuid`, and a `parentUuid` naming the line before it or, for the first line
a run keeps, the message `--resume-session-at` names: an edited question
branches the transcript as the real CLI's does.
"""

import base64
import json
import os
import re
import select
import subprocess
import sys
import time
import uuid

import httpx

CRASH_TRIGGER = "__crash__"
GIANT_TRIGGER = "__giant__"
#: Well past 65536 (asyncio's default `StreamReader` limit), so this trigger
#: only survives the read loop when `ask()` passes its own `limit=`.
GIANT_TEXT_SIZE = 200_000
MCP_PROBE_TRIGGER = "__mcp_probe__"
HANG_TRIGGER = "__hang__"
CHATTY_STDERR_TRIGGER = "__chatty_stderr__"
AWAIT_MESSAGE_TRIGGER = "__await_message__"
IMAGE_TRIGGER = "__image__:"
SECRET_STDERR_TRIGGER = "__secret_stderr__"
WRITE_TRIGGER = "__write__:"
#: How long `__await_message__` holds its turn open for a next frame before answering anyway.
AWAIT_MESSAGE_SECONDS = 5.0
#: Past the 64 KiB default pipe buffer a stderr write blocks on once full.
CHATTY_STDERR_BYTES = 200_000

#: The telemetry variables the driver's `environment()` may pass through
#: or compute, in the order the echo line reports them.
TELEMETRY_VARS = (
    "CLAUDE_CODE_ENABLE_TELEMETRY",
    "OTEL_EXPORTER_OTLP_ENDPOINT",
    "OTEL_EXPORTER_OTLP_HEADERS",
    "OTEL_EXPORTER_OTLP_PROTOCOL",
    "OTEL_METRICS_EXPORTER",
    "OTEL_LOGS_EXPORTER",
    "OTEL_RESOURCE_ATTRIBUTES",
    "OTEL_SERVICE_NAME",
)


def _emit(event: dict[str, object]) -> None:
    print(json.dumps(event), flush=True)


def _flag(argv: list[str], name: str) -> str | None:
    return argv[argv.index(name) + 1] if name in argv else None


def _probe_mcp(argv: list[str]) -> dict[str, object]:
    """Run the configured `headersHelper` and call the one server it names."""
    config_path = _flag(argv, "--mcp-config")
    with open(config_path or "") as handle:
        servers = json.load(handle)["mcpServers"]
    name, server = next(iter(servers.items()))
    if "command" in server:
        started = subprocess.Popen(
            [server["command"], *server.get("args", [])],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env={**os.environ, **server.get("env", {})},
        )
        assert started.stdin is not None and started.stdout is not None
        started.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize"}).encode() + b"\n")
        started.stdin.flush()
        answer = json.loads(started.stdout.readline() or "null")
        started.stdin.close()
        started.wait(timeout=10)
        return {"server": name, "answer": answer}

    # Claude Code expands `${VAR}` in a header from its own environment
    # (measured on 2.1.283: a persona's `Bearer ${ASKER_TOKEN}`).
    headers: dict[str, str] = {name: os.path.expandvars(value) for name, value in (server.get("headers") or {}).items()}
    helper = server.get("headersHelper")
    if helper:
        completed = subprocess.run(helper, shell=True, capture_output=True, text=True, check=True)
        headers.update(json.loads(completed.stdout))

    response = httpx.get(os.path.expandvars(server["url"]), headers=headers, timeout=5.0)
    return {"server": name, "status_code": response.status_code, "body": response.text}


def _result(session_id: str, text: str, argv: list[str]) -> dict[str, object]:
    """The terminal `result` line, carrying `structured_output` when `--json-schema` was on the argv."""
    result: dict[str, object] = {
        "type": "result",
        "subtype": "success",
        "session_id": session_id,
        "result": text,
        "is_error": False,
    }
    if _flag(argv, "--json-schema") is not None:
        result["structured_output"] = {"text": text}
    return result


def _echo(question: str, argv: list[str]) -> str:
    """This process's own argv and environment, reported back as an assistant's text."""
    config_dir = os.environ.get("CLAUDE_CONFIG_DIR", "")
    settings_path = os.path.join(config_dir, "settings.json") if config_dir else ""
    model = ""
    if settings_path and os.path.isfile(settings_path):
        with open(settings_path) as handle:
            model = json.load(handle).get("model", "")
    return " | ".join(
        [
            f"question={question}",
            f"model={model}",
            f"model_flag={_flag(argv, '--model')}",
            f"resumed={'--resume' in argv}",
            f"pid={os.getpid()}",
            f"ppid={os.getppid()}",
            f"partial={'--include-partial-messages' in argv}",
            f"allowed={_flag(argv, '--allowedTools')}",
            f"disallowed={_flag(argv, '--disallowedTools')}",
            f"mcp_config={_flag(argv, '--mcp-config')}",
            f"strict_mcp_config={'--strict-mcp-config' in argv}",
            f"effort={_flag(argv, '--effort')}",
            f"permission_mode={_flag(argv, '--permission-mode')}",
            f"restricted={'--restricted' in argv}",
            f"tools={_flag(argv, '--tools')}",
            f"resume_at={_flag(argv, '--resume-session-at')}",
            f"thinking_off={os.environ.get('MAX_THINKING_TOKENS')}",
            f"append_system_prompt={_flag(argv, '--append-system-prompt')}",
            f"input_format={_flag(argv, '--input-format')}",
            # Present only if the driver leaked the parent's own environment
            # through rather than building the child's from scratch.
            f"marker={os.environ.get('AGENT_TEST_MARKER', 'absent')}",
            # The library as the person asking, for a persona whose .mcp.json names its reader door.
            f"library={os.environ.get('LIBRARY_URL', 'absent')}",
            f"library_token={'set' if os.environ.get('LIBRARY_TOKEN') else 'absent'}",
            "telemetry=" + ",".join(f"{name}={os.environ.get(name, 'absent')}" for name in TELEMETRY_VARS),
        ]
    )


class _Stdin:
    """Stdin read by line off the raw descriptor, so "is another frame waiting" can be asked of it.

    `sys.stdin`'s own buffering reads ahead, and a frame sitting in that
    buffer is invisible to `select()` on the descriptor.
    """

    def __init__(self) -> None:
        self._buffer = b""

    def waiting(self, timeout: float) -> bool:
        if b"\n" in self._buffer:
            return True
        readable, _, _ = select.select([0], [], [], timeout)
        return bool(readable)

    def line(self) -> bytes | None:
        while b"\n" not in self._buffer:
            chunk = os.read(0, 65536)
            if not chunk:
                return None
            self._buffer += chunk
        line, self._buffer = self._buffer.split(b"\n", 1)
        return line


def _assistant(session_id: str, content: list[dict[str, object]]) -> dict[str, object]:
    """An `assistant` event as stream-json prints it: `stop_reason` is null on every one."""
    return {
        "type": "assistant",
        "message": {
            "id": f"msg_{uuid.uuid4().hex[:24]}",
            "type": "message",
            "role": "assistant",
            "model": "fake",
            "content": content,
            "stop_reason": None,
            "stop_sequence": None,
            "usage": {"input_tokens": 1, "output_tokens": 1},
        },
        "parent_tool_use_id": None,
        "session_id": session_id,
        "uuid": str(uuid.uuid4()),
    }


def _image_turn(session_id: str, relative: str) -> str:
    """A Read of ``relative`` in the real tool-result shape; returns the closing text."""
    path = os.path.abspath(relative)
    with open(path, "rb") as handle:
        data = base64.b64encode(handle.read()).decode()
    call_id = f"toolu_{uuid.uuid4().hex[:24]}"
    _emit(_assistant(session_id, [{"type": "tool_use", "id": call_id, "name": "Read", "input": {"file_path": path}}]))
    _emit(
        {
            "type": "user",
            "message": {
                "role": "user",
                "content": [
                    {
                        "tool_use_id": call_id,
                        "type": "tool_result",
                        "content": [
                            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": data}}
                        ],
                    }
                ],
            },
            "parent_tool_use_id": None,
            "session_id": session_id,
            "uuid": str(uuid.uuid4()),
            "timestamp": "2026-09-29T00:00:00.000Z",
            "tool_use_result": {
                "type": "image",
                "file": {
                    "base64": data,
                    "type": "image/png",
                    "originalSize": len(data),
                    "dimensions": {"originalWidth": 1, "originalHeight": 1, "displayWidth": 1, "displayHeight": 1},
                },
            },
        }
    )
    return f"read {relative}"


def _transcript(session_id: str) -> str:
    folder = os.path.join(
        os.environ.get("CLAUDE_CONFIG_DIR", "."), "projects", re.sub(r"[^A-Za-z0-9]", "-", os.getcwd())
    )
    os.makedirs(folder, exist_ok=True)
    return os.path.join(folder, f"{session_id}.jsonl")


def _settings() -> dict[str, object]:
    path = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR", ""), "settings.json")
    if not os.path.isfile(path):
        return {}
    with open(path) as handle:
        loaded: dict[str, object] = json.load(handle)
    return loaded


#: The `parentUuid` the next line kept takes; empty until this run keeps its first.
_parent: list[str | None] = []


def _keep(session_id: str, event: dict[str, object]) -> None:
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
    path = _transcript(session_id)
    if not _parent:
        _parent.append(_flag(sys.argv[1:], "--resume-session-at") or _last_uuid(path))
    line = str(uuid.uuid4())
    with open(path, "a") as handle:
        kept = {**event, "session_id": session_id, "timestamp": stamp, "uuid": line, "parentUuid": _parent[0]}
        handle.write(json.dumps(kept) + "\n")
    _parent[0] = line


def _last_uuid(path: str) -> str | None:
    if not os.path.isfile(path):
        return None
    with open(path) as handle:
        lines = [json.loads(line) for line in handle if line.strip()]
    return str(lines[-1].get("uuid")) if lines else None


def _write_turn(session_id: str, text: str) -> None:
    """`__write__:<path>:<text>`: write the text through a `Write` step, kept as the real CLI keeps one."""
    relative, _, body = text.removeprefix(WRITE_TRIGGER).split("\n", 1)[0].partition(":")
    target = os.path.join(os.getcwd(), relative)
    with open(target, "w") as handle:
        handle.write(body)
    call: dict[str, object] = {
        "type": "tool_use",
        "id": "toolu_fake_write",
        "name": "Write",
        "input": {"file_path": target, "content": body},
    }
    used = _assistant(session_id, [call])
    _emit(used)
    _keep(session_id, used)
    done: dict[str, object] = {
        "type": "user",
        "message": {
            "role": "user",
            "content": [{"type": "tool_result", "tool_use_id": "toolu_fake_write", "content": "File created"}],
        },
    }
    _emit({**done, "session_id": session_id})
    _keep(session_id, done)


def _paced(session_id: str, question: str, pace: float) -> str:
    """A prose answer, streamed a word at a time."""
    answer = (
        f"You asked: {question}\n\n"
        "Here is a considered answer, written slowly enough to be refreshed, reopened or stopped "
        "part-way through. Everything a person reads arrives first as a stream of small pieces, "
        "then once more whole, as Claude Code itself sends it."
    )
    _emit({"type": "stream_event", "event": {"type": "message_start"}, "session_id": session_id})
    start = {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}
    _emit({"type": "stream_event", "event": start, "session_id": session_id})
    for word in re.findall(r"\S+\s*", answer):
        time.sleep(pace)
        delta = {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": word}}
        _emit({"type": "stream_event", "event": delta, "session_id": session_id})
    return answer


def stream_json_session(argv: list[str]) -> None:
    """The CLI under `--input-format stream-json`: one turn per stdin frame, until stdin closes."""
    session_id = _flag(argv, "--resume") or _flag(argv, "--session-id") or f"fake-{uuid.uuid4().hex[:12]}"
    replay = "--replay-user-messages" in argv
    stdin = _Stdin()
    while (raw := stdin.line()) is not None:
        if not raw.strip():
            continue
        frame = json.loads(raw)
        _keep(session_id, {"type": "user", "message": frame.get("message")})
        content = (frame.get("message") or {}).get("content") or []
        text = next((b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text"), "")
        if text == CRASH_TRIGGER:
            sys.exit(3)
        if text == SECRET_STDERR_TRIGGER:
            sys.stderr.write(
                "gateway said 401 for Authorization: Bearer sk-live-123 at https://gw.example/v1?sig=abc\n"
            )
            sys.exit(2)
        _emit({"type": "system", "subtype": "init", "session_id": session_id, "model": "fake", "cwd": os.getcwd()})
        if replay:
            _emit(
                {
                    "type": "user",
                    "message": frame.get("message"),
                    "parent_tool_use_id": None,
                    "session_id": session_id,
                    "uuid": str(uuid.uuid4()),
                    "timestamp": "2026-09-29T00:00:00.000Z",
                    "isReplay": True,
                }
            )
        if text == HANG_TRIGGER:
            time.sleep(3600)
        if text == AWAIT_MESSAGE_TRIGGER:
            stdin.waiting(AWAIT_MESSAGE_SECONDS)
        if text == CHATTY_STDERR_TRIGGER:
            sys.stderr.write("x" * CHATTY_STDERR_BYTES)
            sys.stderr.flush()
        if text.startswith(WRITE_TRIGGER):
            _write_turn(session_id, text)
        if text == MCP_PROBE_TRIGGER:
            answer = json.dumps(_probe_mcp(argv))
        elif text.startswith(IMAGE_TRIGGER):
            answer = _image_turn(session_id, text.removeprefix(IMAGE_TRIGGER))
        else:
            answer = _echo(text, argv)
        if "--include-partial-messages" in argv:
            _stream_text(session_id, answer)
        whole = _assistant(session_id, [{"type": "text", "text": answer}])
        _emit(whole)
        _keep(session_id, whole)
        _emit(_result(session_id, answer, argv))


def _stream_text(session_id: str, answer: str) -> None:
    """The deltas `--include-partial-messages` prints before a whole message: a word each, a
    signature and an empty thinking delta among them (both ignorable), then the block's stop."""

    def emit(inner: dict[str, object]) -> None:
        _emit({"type": "stream_event", "event": inner, "session_id": session_id})

    emit({"type": "message_start"})
    emit({"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}})
    emit({"type": "content_block_delta", "index": 0, "delta": {"type": "signature_delta", "signature": "sig"}})
    emit({"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": ""}})
    for word in re.findall(r"\S+\s*", answer):
        emit({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": word}})
    emit({"type": "content_block_stop", "index": 0})


def main() -> None:
    argv = sys.argv[1:]
    if _flag(argv, "--input-format") == "stream-json":
        stream_json_session(argv)
        return
    question = _flag(argv, "-p") or ""
    if question == CRASH_TRIGGER:
        sys.exit(3)
    resume = _flag(argv, "--resume")
    session_id = resume or _flag(argv, "--session-id") or f"fake-{uuid.uuid4().hex[:12]}"

    if question == GIANT_TRIGGER:
        _emit({"type": "system", "subtype": "init", "session_id": session_id, "model": ""})
        _emit(
            {
                "type": "assistant",
                "message": {"content": [{"type": "text", "text": "x" * GIANT_TEXT_SIZE}], "stop_reason": None},
            }
        )
        _emit({"type": "result", "subtype": "success", "session_id": session_id, "result": "", "is_error": False})
        return

    if question == MCP_PROBE_TRIGGER:
        result = _probe_mcp(argv)
        echo = json.dumps(result)
        _emit({"type": "system", "subtype": "init", "session_id": session_id, "model": ""})
        _emit({"type": "assistant", "message": {"content": [{"type": "text", "text": echo}], "stop_reason": None}})
        _emit({"type": "result", "subtype": "success", "session_id": session_id, "result": echo, "is_error": False})
        return

    _keep(session_id, {"type": "user", "message": {"role": "user", "content": question}})
    if question == HANG_TRIGGER:
        _emit({"type": "system", "subtype": "init", "session_id": session_id, "model": ""})
        time.sleep(3600)
    echo = _echo(question, argv)
    model = next(p.removeprefix("model=") for p in echo.split(" | ") if p.startswith("model="))
    _emit({"type": "system", "subtype": "init", "session_id": session_id, "model": model})
    if question.startswith(WRITE_TRIGGER):
        _write_turn(session_id, question)
    pace = float(str(_settings().get("fakeAgentPace") or 0))
    answer = _paced(session_id, question, pace) if pace else echo
    whole = _assistant(session_id, [{"type": "text", "text": answer}])
    _emit(whole)
    _keep(session_id, whole)
    _emit(_result(session_id, answer, argv))


if __name__ == "__main__":
    main()

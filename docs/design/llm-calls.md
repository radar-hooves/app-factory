# One-shot model calls

Status: **shipped** behind the `calls_models` copier answer (default false). Need first raised by supacrawl; shape settled by master-project, 17/12/2026.

## Decision

A web app that sends a model one task and wants a validated pydantic instance back calls the household gateway's OpenAI-compatible route with the `openai` SDK's own structured-output call. Nothing wraps it.

```text
app code ──llm.structured(task, Schema, model="<alias>", images=…)──▶ openai SDK
        chat.completions.parse(response_format=Schema)  ──▶ gateway /v1/chat/completions
                                  ◀── schema-valid JSON, validated into Schema ◀──
```

- **The gateway enforces the schema.** The request carries a strict `json_schema`; a model row that returns invalid JSON is a gateway fault, fixed there. No client repair loop, no prompt-mode switch.
- **No household package.** Shared libraries publish to the private index only, and a public consumer can take no private dependency. `openai` is public and already does the transport, the request and the validation.
- **No wrapper class.** The gateway's API is OpenAI chat-completions, so the app consumes it as such.
- **Opt-in.** `calls_models: true` stamps `<model_module>.py` (a single module, default `llm`), the `llm` settings section and the `openai` dependency; false stamps none, so an app with no model calls carries no SDK. The `gateway-only-models` hook already confines `import openai` to that module.
- **Its own settings.** `<APP>_LLM_GATEWAY_URL` is the OpenAI base (ends `/v1`), which is not the host root `AgentSettings.gateway_url` gives Claude Code. `<APP>_LLM_GATEWAY_KEY` is vended as `<project>-gateway`, and only while a URL is set.

## The call, for a repo not born from the factory

```python
import base64
from openai import AsyncOpenAI
from pydantic import BaseModel


class Grid(BaseModel):
    cells: list[int]


async def lit_cells(png: bytes) -> Grid:
    url = "data:image/png;base64," + base64.b64encode(png).decode()
    async with AsyncOpenAI(base_url=GATEWAY_OPENAI_URL, api_key=GATEWAY_KEY) as client:
        completion = await client.chat.completions.parse(
            model=ALIAS,  # a gateway alias, from the app's deployment config
            messages=[{"role": "user", "content": [
                {"type": "text", "text": "Which cells are lit?"},
                {"type": "image_url", "image_url": {"url": url}},
            ]}],
            response_format=Grid,
        )
    message = completion.choices[0].message
    if message.parsed is None:
        raise RuntimeError(message.refusal or "no content")
    return message.parsed
```

Measured by master-project, 17/12/2026, strict json_schema, client retries 0, a 3x3 grid image: a claudette bridge row and an ollama row each returned schema-valid JSON first try.

## Not here

Apps with their own model module (the existing per-app copies) converge afterwards, one at a time; until then they answer `calls_models: false`.

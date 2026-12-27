# tauri-plugin-mcp-server

A Tauri 2 desktop app offers its own running functions to an agent as an MCP server by declaring tools.

```toml
tauri-plugin-mcp-server = { git = "https://github.com/radar-hooves/app-factory", tag = "<factory release>" }
serde = { version = "1", features = ["derive"] }
```

```rust
use rmcp::{handler::server::wrapper::Parameters, schemars, tool, tool_handler, tool_router};
use tauri_plugin_mcp_server::{ToolError, rmcp};

#[derive(Clone)]
struct PlayerTools {
    app: tauri::AppHandle,
}

#[derive(serde::Deserialize, schemars::JsonSchema)]
struct VolumeParams {
    /// 0 to 100.
    level: u8,
}

#[tool_router]
impl PlayerTools {
    #[tool(description = "Set the player's volume")]
    async fn volume(&self, Parameters(p): Parameters<VolumeParams>) -> Result<String, ToolError> {
        if p.level > 100 {
            return Err(ToolError::new("out_of_range", "level is 0 to 100"));
        }
        let name = &self.app.package_info().name;
        Ok(format!("{name} volume {}", p.level))
    }
}

#[tool_handler]
impl rmcp::ServerHandler for PlayerTools {}

// In the app's builder:
// .plugin(tauri_plugin_mcp_server::init(|app| PlayerTools { app: app.clone() }))
```

`#[tool_router(server_handler)]`, which folds the last block into the first, names `::rmcp` outright, so it works only in an app that also depends on `rmcp` itself.

Any `rmcp::ServerHandler` will do. The function given to `init` is called for every request, so state lives in the app. A `ToolError` reaches the model as an `isError` result reading `{"error":"<code>","message":"<message>"}`; put only text meant for the caller in it.

## The switch

Add `mcp-server:default` to the window's capability, then:

```ts
const status = await invoke('plugin:mcp-server|set_enabled', { enabled: true })
```

`set_enabled`, `status` and `rotate_token` each return `{ enabled, running, url, clientFile, error }`, never the token. A change that fails (a taken port, say) does not reject: read `error`. From Rust, `app.state::<McpServer<tauri::Wry>>()` has `set_enabled`, `rotate_token`, `status` and `token`.

The server is off until switched on. The kit owns that setting (`mcp-server.json` in the app's config directory), so the app stores nothing and the server starts itself once the app is ready.

Switching off refuses new requests at once, and after 2 s drops those still running on your routes and ends their streamed responses; rotating does the same to the old token's immediately. Neither drops a tool already running: its `RequestContext`'s `ct` is cancelled, and one that does not watch it (`context.ct.cancelled()`) runs to its end.

## Connecting a client

`client.json` is an MCP client entry (`type`, `url`, `headers`):

| OS | Path |
| --- | --- |
| Linux | `~/.cache/<identifier>/mcp-server/client.json` |
| macOS | `~/Library/Caches/<identifier>/mcp-server/client.json` |
| Windows | `%LOCALAPPDATA%\<identifier>\mcp-server\client.json` |

A client that takes a headers command runs `jq -c .headers <path>`; its URL is `jq -r .url <path>`. An agent on another machine goes over SSH: run the client on the app's machine, or forward a local port with `ssh -L`.

## What is checked

The server listens on `127.0.0.1` only. Every request, on every route, is refused if it has an `Origin` header (403), if `Host` is not `localhost`, `127.0.0.1` or `[::1]` (403), or without `Authorization: Bearer <token>` (401).

The port is derived from the bundle identifier, in 20000-29999; if it is taken, the next free one of the following 50 is used and written to `client.json`, with a new token.

## The token

It is stored in `client.json` and nowhere else: a client reads it there, and backup tools conventionally skip the user's cache directory (a `CACHEDIR.TAG` marks it for those that ask). If the cache is cleared, the next start mints a new token. So does a start that finds the derived port taken, since its holder may have been sent the old one. One limit remains: the port is predictable, so on a machine shared with other people, someone who takes it while the app is off can be sent the token by a client that tries to connect. Rotate if that may have happened. On Linux and macOS the file is `0600`; on Windows it has the permissions of the user's profile.

## Builder

```rust
tauri_plugin_mcp_server::Builder::new(tools)
    .port(24000)                // this port or an error, never another
    .routes(router)             // the app's own axum routes, behind the same checks; `/mcp` is taken
    .adopt_token(move || old()) // a token the app already issued, so its clients keep working
    .build()
```

`adopt_token` is asked whenever no token is stored, which includes after the cache is cleared. Have it remove the app's old copy as it hands it over, or a token since rotated away can return.

Tests run on Linux and, in CI, macOS. Windows is untested.

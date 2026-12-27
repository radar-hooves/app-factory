//! A Tauri 2 app offers its own functions to an agent as an MCP server by
//! declaring tools: any [`rmcp::ServerHandler`], handed to [`init`].
//!
//! The server listens on `127.0.0.1` only, is off until the user switches it
//! on, and refuses every request that has an `Origin`, a non-loopback `Host`
//! or the wrong bearer token. See the README.

mod commands;
mod error;
mod gate;
mod server;
mod store;

use std::sync::Arc;

use rmcp::ServerHandler;
use rmcp::transport::streamable_http_server::session::local::LocalSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use tauri::plugin::{Builder as PluginBuilder, TauriPlugin};
use tauri::{AppHandle, Manager, RunEvent, Runtime};

pub use axum;
pub use error::{Error, ToolError};
pub use rmcp;
pub use server::{McpServer, Status};

type Adopt = Box<dyn Fn() -> Option<String> + Send + Sync>;
type MakeTools<R> = Box<dyn FnOnce(AppHandle<R>, axum::Router) -> server::MakeRouter + Send>;

/// The server with its defaults, serving `tools`, which is called once per
/// request.
pub fn init<R: Runtime, S: ServerHandler>(
    tools: impl Fn(&AppHandle<R>) -> S + Send + Sync + 'static,
) -> TauriPlugin<R> {
    Builder::new(tools).build()
}

pub struct Builder<R: Runtime> {
    tools: MakeTools<R>,
    port: Option<u16>,
    routes: axum::Router,
    adopt: Option<Adopt>,
}

impl<R: Runtime> Builder<R> {
    pub fn new<S: ServerHandler>(
        tools: impl Fn(&AppHandle<R>) -> S + Send + Sync + 'static,
    ) -> Self {
        let tools = Arc::new(tools);
        Self {
            tools: Box::new(move |app, routes| {
                Box::new(move |stop| {
                    let (app, tools) = (app.clone(), Arc::clone(&tools));
                    let mcp = StreamableHttpService::new(
                        move || Ok(tools(&app)),
                        Arc::new(LocalSessionManager::default()),
                        StreamableHttpServerConfig::default()
                            .with_legacy_session_mode(false)
                            .with_cancellation_token(stop),
                    );
                    axum::Router::new()
                        .route_service("/mcp", mcp)
                        .fallback_service(routes.clone())
                })
            }),
            port: None,
            routes: axum::Router::new(),
            adopt: None,
        }
    }

    /// A fixed port instead of the one derived from the bundle identifier.
    pub fn port(mut self, port: u16) -> Self {
        self.port = Some(port);
        self
    }

    /// The app's own HTTP routes, on the same port behind the same checks.
    /// `/mcp` is the server's.
    pub fn routes(mut self, routes: axum::Router) -> Self {
        self.routes = routes;
        self
    }

    /// Asked for a token only while none is stored, so clients of a token the
    /// app issued itself keep working.
    pub fn adopt_token(
        mut self,
        adopt: impl Fn() -> Option<String> + Send + Sync + 'static,
    ) -> Self {
        self.adopt = Some(Box::new(adopt));
        self
    }

    pub fn build(self) -> TauriPlugin<R> {
        let Self {
            tools,
            port,
            routes,
            adopt,
        } = self;
        PluginBuilder::new("mcp-server")
            .invoke_handler(tauri::generate_handler![
                commands::status,
                commands::set_enabled,
                commands::rotate_token,
            ])
            .setup(move |app, _api| {
                let router = tools(app.clone(), routes);
                app.manage(McpServer::new(app.clone(), port, adopt, router));
                Ok(())
            })
            // Ready follows the app's own setup, so the state its tools read is managed.
            .on_event(|app, event| {
                if let RunEvent::Ready = event {
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        app.state::<McpServer<R>>().start_if_enabled().await;
                    });
                }
            })
            .build()
    }
}

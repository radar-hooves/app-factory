//! The listener's life: started, stopped and re-keyed one change at a time.

use std::io;
use std::net::{Ipv4Addr, TcpListener};
use std::path::PathBuf;
use std::sync::{Arc, PoisonError, RwLock};
use std::time::Duration;

use serde::Serialize;
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Manager, Runtime};
use tokio_util::sync::CancellationToken;

use crate::gate::{self, Live};
use crate::store::{self, Stored};
use crate::{Adopt, Error};

pub(crate) type MakeRouter = Box<dyn Fn(CancellationToken) -> axum::Router + Send + Sync>;

/// Derived ports sit below every desktop platform's ephemeral range.
const FIRST_PORT: u16 = 20_000;
const PORTS: u16 = 10_000;
const FURTHER_PORTS: u16 = 50;
const GRACE: Duration = Duration::from_secs(2);

/// What a settings pane shows. Never the token.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// The saved setting.
    pub enabled: bool,
    pub running: bool,
    /// Where it is listening, while it is.
    pub url: Option<String>,
    /// Where a client reads how to connect.
    pub client_file: Option<String>,
    /// Why the last change or start failed.
    pub error: Option<String>,
}

struct Running {
    port: u16,
    live: Arc<Live>,
    stop: CancellationToken,
    task: JoinHandle<()>,
}

/// What can be read without waiting for a change in progress.
#[derive(Default)]
struct View {
    serving: Option<(u16, Arc<Live>)>,
    error: Option<String>,
}

/// The app's MCP server, as managed state.
pub struct McpServer<R: Runtime> {
    app: AppHandle<R>,
    port: Option<u16>,
    adopt: Option<Adopt>,
    router: MakeRouter,
    running: tokio::sync::Mutex<Option<Running>>,
    view: RwLock<View>,
}

impl<R: Runtime> McpServer<R> {
    pub(crate) fn new(
        app: AppHandle<R>,
        port: Option<u16>,
        adopt: Option<Adopt>,
        router: MakeRouter,
    ) -> Self {
        Self {
            app,
            port,
            adopt,
            router,
            running: Default::default(),
            view: Default::default(),
        }
    }

    /// Start or stop the server, and remember which. It stays off if it cannot
    /// start.
    pub async fn set_enabled(&self, enabled: bool) -> Result<(), Error> {
        let mut running = self.running.lock().await;
        let result = self.switch(&mut running, enabled).await;
        self.record(&result);
        result
    }

    /// Replace the token. The old one is refused from then on.
    pub async fn rotate_token(&self) -> Result<(), Error> {
        let running = self.running.lock().await;
        let result = self.rekey(running.as_ref());
        self.record(&result);
        result
    }

    pub fn status(&self) -> Status {
        let enabled = self.setting().is_ok_and(|path| store::enabled(&path));
        let client_file = self
            .client_file()
            .ok()
            .map(|path| path.display().to_string());
        let view = self.view.read().unwrap_or_else(PoisonError::into_inner);
        Status {
            enabled,
            running: view.serving.is_some(),
            url: view.serving.as_ref().map(|(port, _)| store::url(*port)),
            client_file,
            error: view.error.clone(),
        }
    }

    /// The token, for an app that shows it. None until the first start.
    pub fn token(&self) -> Option<String> {
        let view = self.view.read().unwrap_or_else(PoisonError::into_inner);
        if let Some((_, live)) = &view.serving {
            return live.get();
        }
        match store::load_token(&self.client_file().ok()?) {
            Ok(Stored::Token(token)) => Some(token),
            _ => None,
        }
    }

    pub(crate) async fn start_if_enabled(&self) {
        let mut running = self.running.lock().await;
        if running.is_none() && self.setting().is_ok_and(|path| store::enabled(&path)) {
            let result = self.start().map(|started| *running = Some(started));
            self.record(&result);
        }
    }

    async fn switch(&self, running: &mut Option<Running>, enabled: bool) -> Result<(), Error> {
        let setting = self.setting()?;
        if !enabled {
            let saved = store::save_enabled(&setting, false);
            self.stop(running).await;
            return saved;
        }
        if running.is_none() {
            *running = Some(self.start()?);
        }
        let saved = store::save_enabled(&setting, true);
        if saved.is_err() {
            self.stop(running).await;
        }
        saved
    }

    fn start(&self) -> Result<Running, Error> {
        let listener = self.listen()?;
        let failed = |source| Error::Listen {
            port: self.preferred_port(),
            source,
        };
        let port = listener.local_addr().map_err(failed)?.port();
        listener.set_nonblocking(true).map_err(failed)?;

        let client_file = self.client_file()?;
        // Whoever holds the derived port may have been sent the old token.
        let moved = self.port.is_none() && port != self.preferred_port();
        let token = if moved {
            self.mint()?
        } else {
            match store::load_token(&client_file)? {
                Stored::Token(token) => token,
                Stored::Missing => match self.adopted() {
                    Some(token) => token,
                    None => self.mint()?,
                },
                Stored::Corrupt => self.mint()?,
            }
        };
        store::write_client(&client_file, port, &token)?;

        let live = Arc::new(Live::new(token));
        let stop = CancellationToken::new();
        let router = (self.router)(stop.clone()).layer(axum::middleware::from_fn_with_state(
            Arc::clone(&live),
            gate::check,
        ));
        let task = tauri::async_runtime::spawn(serve(listener, router, stop.clone()));
        self.view
            .write()
            .unwrap_or_else(PoisonError::into_inner)
            .serving = Some((port, Arc::clone(&live)));
        Ok(Running {
            port,
            live,
            stop,
            task,
        })
    }

    async fn stop(&self, running: &mut Option<Running>) {
        let Some(running) = running.take() else {
            return;
        };
        let revoked = running.live.withdraw();
        self.view
            .write()
            .unwrap_or_else(PoisonError::into_inner)
            .serving = None;
        running.stop.cancel();
        if let Err(e) = running.task.await {
            tracing::warn!(error = %e, "MCP server task failed");
        }
        // Connections outlive the listener, so what is still running is ended.
        if let Some(revoked) = revoked {
            revoked.cancel();
        }
    }

    fn rekey(&self, running: Option<&Running>) -> Result<(), Error> {
        let token = self.mint()?;
        let port = running.map_or_else(|| self.preferred_port(), |r| r.port);
        store::write_client(&self.client_file()?, port, &token)?;
        if let Some(running) = running {
            running.live.replace(token);
        }
        Ok(())
    }

    fn record(&self, result: &Result<(), Error>) {
        let error = result.as_ref().err().map(ToString::to_string);
        if let Some(error) = &error {
            tracing::warn!(%error, "MCP server");
        }
        self.view
            .write()
            .unwrap_or_else(PoisonError::into_inner)
            .error = error;
    }

    fn setting(&self) -> Result<PathBuf, Error> {
        Ok(self.app.path().app_config_dir()?.join("mcp-server.json"))
    }

    fn client_file(&self) -> Result<PathBuf, Error> {
        let cache = self.app.path().app_cache_dir()?;
        Ok(cache.join("mcp-server").join("client.json"))
    }

    fn adopted(&self) -> Option<String> {
        self.adopt
            .as_ref()
            .and_then(|adopt| adopt())
            .filter(|token| store::usable(token))
    }

    fn mint(&self) -> Result<String, Error> {
        store::mint(&self.app.package_info().name)
    }

    fn preferred_port(&self) -> u16 {
        self.port
            .unwrap_or_else(|| derived_port(&self.app.config().identifier))
    }

    fn listen(&self) -> Result<TcpListener, Error> {
        let first = self.preferred_port();
        let bind = |port| TcpListener::bind((Ipv4Addr::LOCALHOST, port));
        let mut result: io::Result<TcpListener> = bind(first);
        if self.port.is_none() {
            for step in 1..=FURTHER_PORTS {
                if result.is_ok() {
                    break;
                }
                result = bind(FIRST_PORT + (first - FIRST_PORT + step) % PORTS);
            }
        }
        result.map_err(|source| Error::Listen {
            port: first,
            source,
        })
    }
}

/// FNV-1a, written out so the port survives a rebuild.
fn derived_port(identifier: &str) -> u16 {
    let hash = identifier.bytes().fold(0x811c_9dc5_u32, |hash, byte| {
        (hash ^ u32::from(byte)).wrapping_mul(0x0100_0193)
    });
    FIRST_PORT + (hash % u32::from(PORTS)) as u16
}

async fn serve(listener: TcpListener, router: axum::Router, stop: CancellationToken) {
    let listener = match tokio::net::TcpListener::from_std(listener) {
        Ok(listener) => listener,
        Err(e) => return tracing::error!(error = %e, "MCP server could not serve"),
    };
    let server = axum::serve(listener, router)
        .with_graceful_shutdown(stop.clone().cancelled_owned())
        .into_future();
    let grace_over = async {
        stop.cancelled().await;
        tokio::time::sleep(GRACE).await;
    };
    // A client that holds its connection open cannot hold up a switch-off.
    tokio::select! {
        result = server => if let Err(e) = result {
            tracing::error!(error = %e, "MCP server stopped");
        },
        () = grace_over => {}
    }
}

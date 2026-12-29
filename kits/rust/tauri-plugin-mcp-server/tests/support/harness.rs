//! A mock app around the real plugin, its directories in a temporary folder,
//! and a raw HTTP connection that sends exactly the headers it is given.

#![allow(dead_code)]

use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use rmcp::handler::server::wrapper::Parameters;
use rmcp::service::RequestContext;
use rmcp::{RoleServer, schemars, tool, tool_router};
use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};
use tauri::utils::config::AppDirectoriesOverride;
use tauri::{AppHandle, Manager};
use tauri_plugin_mcp_server::{Builder, McpServer, ToolError};

#[derive(Default)]
pub struct Volume(pub AtomicU8);

/// How far a slow call got.
#[derive(Default)]
pub struct Slow {
    pub entered: AtomicBool,
    pub finished: AtomicBool,
    /// The tool saw its request cancelled.
    pub told: AtomicBool,
}

pub const SLOW: Duration = Duration::from_secs(4);

impl Slow {
    pub async fn run(&self) {
        self.entered.store(true, Ordering::SeqCst);
        tokio::time::sleep(SLOW).await;
        self.finished.store(true, Ordering::SeqCst);
    }
}

#[derive(Clone)]
pub struct PlayerTools {
    app: AppHandle<MockRuntime>,
}

#[derive(serde::Deserialize, schemars::JsonSchema)]
pub struct VolumeParams {
    level: u8,
}

#[tool_router(server_handler)]
impl PlayerTools {
    #[tool(description = "Set the volume")]
    async fn volume(&self, Parameters(p): Parameters<VolumeParams>) -> Result<String, ToolError> {
        if p.level > 100 {
            return Err(ToolError::new("out_of_range", "level is 0 to 100"));
        }
        self.app
            .state::<Volume>()
            .0
            .store(p.level, Ordering::SeqCst);
        Ok("done".to_string())
    }

    #[tool(description = "Take a while")]
    async fn slow(&self, context: RequestContext<RoleServer>) -> String {
        let slow = Arc::clone(&self.app.state::<Arc<Slow>>());
        tokio::select! {
            () = slow.run() => {}
            () = context.ct.cancelled() => slow.told.store(true, Ordering::SeqCst),
        }
        "done".to_string()
    }
}

pub fn builder() -> Builder<MockRuntime> {
    Builder::new(|app: &AppHandle<MockRuntime>| PlayerTools { app: app.clone() })
}

pub fn context(identifier: &str, dir: &Path) -> tauri::Context<MockRuntime> {
    // Match telemetry's ring provider: AWS-LC failed to build on ARM.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let mut context = mock_context(noop_assets());
    let config = context.config_mut();
    config.identifier = identifier.to_string();
    config.app.app_directories_override = Some(AppDirectoriesOverride::Root(dir.to_path_buf()));
    context
}

pub fn app(identifier: &str, dir: &Path, plugin: Builder<MockRuntime>) -> tauri::App<MockRuntime> {
    mock_builder()
        .plugin(plugin.build())
        .manage(Volume::default())
        .manage(Arc::new(Slow::default()))
        .build(context(identifier, dir))
        .unwrap()
}

/// An app with its event loop running, so `RunEvent::Ready` is delivered. The
/// mock loop has no way out; its thread ends with the test process.
pub fn running_app(identifier: &str, dir: &Path) -> AppHandle<MockRuntime> {
    let (identifier, dir) = (identifier.to_string(), dir.to_path_buf());
    let (send, receive) = mpsc::channel();
    std::thread::spawn(move || {
        let app = app(&identifier, &dir, builder());
        send.send(app.handle().clone()).unwrap();
        app.run(|_, _| {});
    });
    receive.recv().unwrap()
}

pub fn server(app: &AppHandle<MockRuntime>) -> tauri::State<'_, McpServer<MockRuntime>> {
    app.state::<McpServer<MockRuntime>>()
}

pub fn enable(app: &AppHandle<MockRuntime>, on: bool) {
    block_on(server(app).set_enabled(on)).unwrap();
}

pub fn block_on<F: std::future::Future>(future: F) -> F::Output {
    tauri::async_runtime::block_on(future)
}

pub fn wait_for(what: &str, done: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !done() {
        assert!(Instant::now() < deadline, "timed out waiting for {what}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

pub fn client_file(dir: &Path) -> PathBuf {
    dir.join("caches/mcp-server/client.json")
}

pub struct Entry {
    pub url: String,
    pub port: u16,
    pub token: String,
}

/// What a client learns from the client file.
pub fn entry(dir: &Path) -> Entry {
    let json: serde_json::Value =
        serde_json::from_slice(&std::fs::read(client_file(dir)).unwrap()).unwrap();
    assert_eq!(json["type"], "http");
    let url = json["url"].as_str().unwrap().to_string();
    let port = url
        .strip_prefix("http://127.0.0.1:")
        .and_then(|rest| rest.strip_suffix("/mcp"))
        .unwrap()
        .parse()
        .unwrap();
    let token = json["headers"]["Authorization"]
        .as_str()
        .and_then(|value| value.strip_prefix("Bearer "))
        .unwrap()
        .to_string();
    Entry { url, port, token }
}

pub fn port_is_free(port: u16) -> bool {
    TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_ok()
}

pub struct Conn(TcpStream);

pub struct Reply {
    pub status: u16,
    pub head: String,
    pub body: String,
}

impl Conn {
    pub fn open(port: u16) -> Self {
        let stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        Self(stream)
    }

    /// None once the server has closed the connection.
    pub fn send(
        &mut self,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: &str,
    ) -> Option<Reply> {
        let mut request = format!(
            "{method} {path} HTTP/1.1\r\ncontent-length: {}\r\n",
            body.len()
        );
        for (name, value) in headers {
            request.push_str(&format!("{name}: {value}\r\n"));
        }
        request.push_str("\r\n");
        request.push_str(body);
        self.write(&request)?;
        self.reply()
    }

    pub fn write(&mut self, bytes: &str) -> Option<()> {
        self.0.write_all(bytes.as_bytes()).ok()
    }

    /// The next response, whole.
    pub fn reply(&mut self) -> Option<Reply> {
        let mut seen = Vec::new();
        let mut chunk = [0; 4096];
        loop {
            let text = String::from_utf8_lossy(&seen);
            if let Some((head, body)) = text.split_once("\r\n\r\n") {
                let head = head.to_ascii_lowercase();
                let complete = match head
                    .lines()
                    .find_map(|line| line.strip_prefix("content-length: "))
                {
                    Some(length) => body.len() >= length.parse::<usize>().unwrap(),
                    None => body.ends_with("0\r\n\r\n"),
                };
                if complete {
                    return Some(Reply {
                        status: head.split(' ').nth(1).unwrap().parse().unwrap(),
                        body: body.to_string(),
                        head,
                    });
                }
            }
            match self.0.read(&mut chunk) {
                Ok(0) | Err(_) => return None,
                Ok(read) => seen.extend_from_slice(&chunk[..read]),
            }
        }
    }

    /// Whether a response still arriving ends before the deadline.
    pub fn ends(&mut self) -> bool {
        let deadline = Instant::now() + Duration::from_secs(8);
        let mut seen = Vec::new();
        let mut chunk = [0; 4096];
        while Instant::now() < deadline {
            match self.0.read(&mut chunk) {
                Ok(0) | Err(_) => return true,
                Ok(read) => seen.extend_from_slice(&chunk[..read]),
            }
            if seen.ends_with(b"0\r\n\r\n") {
                return true;
            }
        }
        false
    }

    /// Sends a GET and returns once the response has begun.
    pub fn begin(&mut self, path: &str, token: &str) -> String {
        self.write(&format!(
            "GET {path} HTTP/1.1\r\nhost: localhost\r\nauthorization: Bearer {token}\r\n\r\n"
        ))
        .unwrap();
        let mut chunk = [0; 4096];
        let read = self.0.read(&mut chunk).unwrap();
        String::from_utf8_lossy(&chunk[..read]).into_owned()
    }

    /// A GET with a loopback `Host` and the given token.
    pub fn get(&mut self, path: &str, token: &str) -> Option<Reply> {
        let bearer = format!("Bearer {token}");
        self.send(
            "GET",
            path,
            &[("host", "127.0.0.1"), ("authorization", &bearer)],
            "",
        )
    }
}

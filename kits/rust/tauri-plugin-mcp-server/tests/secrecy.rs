//! The token reaches no log, at any level, and no command's response. A test
//! binary of its own: the subscriber is the whole process's.

#[path = "support/harness.rs"]
mod harness;

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use harness::*;
use tauri::WebviewWindowBuilder;
use tauri::test::{INVOKE_KEY, get_ipc_response, mock_builder};
use tauri::utils::acl::ExecutionContext;
use tauri::utils::acl::resolved::{Resolved, ResolvedCommand};
use tauri::webview::InvokeRequest;
use tempfile::tempdir;

#[derive(Clone, Default)]
struct Captured(Arc<Mutex<Vec<u8>>>);

impl std::io::Write for Captured {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[test]
fn the_token_is_in_no_log_and_no_command_response() {
    let logs = Captured::default();
    let writer = logs.clone();
    tracing_subscriber::fmt()
        .with_max_level(tracing_subscriber::filter::LevelFilter::TRACE)
        .with_writer(move || writer.clone())
        .init();

    // The mock context allows no plugin command; this allows these three.
    let mut resolved = Resolved::default();
    for command in ["status", "set_enabled", "rotate_token"] {
        resolved.allowed_commands.insert(
            format!("plugin:mcp-server|{command}"),
            vec![ResolvedCommand {
                context: ExecutionContext::Local,
                windows: vec!["main".parse().unwrap()],
                ..Default::default()
            }],
        );
    }
    let dir = tempdir().unwrap();
    let mut context = context("com.example.secrecy", dir.path());
    *context.runtime_authority_mut() = tauri::runtime_authority!(BTreeMap::new(), resolved);
    let app = mock_builder()
        .plugin(builder().build())
        .manage(Volume::default())
        .build(context)
        .unwrap();
    let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let invoke = |command: &str, body: serde_json::Value| {
        let response = get_ipc_response(
            &webview,
            InvokeRequest {
                cmd: format!("plugin:mcp-server|{command}"),
                callback: tauri::ipc::CallbackFn(0),
                error: tauri::ipc::CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: tauri::ipc::InvokeBody::Json(body),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .unwrap();
        response.deserialize::<serde_json::Value>().unwrap()
    };

    let on = invoke("set_enabled", serde_json::json!({ "enabled": true }));
    assert_eq!(on["running"], true, "{on}");
    assert_eq!(on["enabled"], true);
    assert!(on["clientFile"].as_str().unwrap().ends_with("client.json"));
    let Entry { port, token, url } = entry(dir.path());
    assert_eq!(on["url"], url.as_str());

    let bearer = format!("Bearer {token}");
    let headers = [
        ("host", "127.0.0.1"),
        ("authorization", bearer.as_str()),
        ("content-type", "application/json"),
        ("accept", "application/json, text/event-stream"),
    ];
    let listed = Conn::open(port)
        .send(
            "POST",
            "/mcp",
            &headers,
            r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#,
        )
        .unwrap();
    assert!(listed.body.contains("volume"), "{}", listed.body);
    let mut refused = headers.to_vec();
    refused.push(("origin", "https://example.com"));
    Conn::open(port).send("GET", "/mcp", &refused, "").unwrap();

    let rotated = invoke("rotate_token", serde_json::json!({}));
    let fresh = entry(dir.path()).token;
    let status = invoke("status", serde_json::json!({}));
    let off = invoke("set_enabled", serde_json::json!({ "enabled": false }));
    assert_eq!(off["running"], false);

    let logged = String::from_utf8_lossy(&logs.0.lock().unwrap()).into_owned();
    assert!(logged.contains("origin_refused"), "nothing was captured");
    for secret in [&token, &fresh] {
        assert!(!logged.contains(secret.as_str()), "a token was logged");
        for response in [&on, &rotated, &status, &off] {
            assert!(!response.to_string().contains(secret.as_str()));
        }
    }
}

//! The plugin in a mock app, driven by a real MCP client and by raw HTTP.

#[path = "support/harness.rs"]
mod harness;

use std::convert::Infallible;
use std::net::{Ipv4Addr, TcpListener};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use harness::*;
use rmcp::ServiceExt;
use rmcp::model::CallToolRequestParams;
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use tauri::Manager;
use tauri_plugin_mcp_server::axum::Router;
use tauri_plugin_mcp_server::axum::body::Body;
use tauri_plugin_mcp_server::axum::http::HeaderMap;
use tauri_plugin_mcp_server::axum::routing::get;
use tempfile::tempdir;

#[test]
fn off_by_default_nothing_listens_and_no_token_exists() {
    let dir = tempdir().unwrap();
    let app = running_app("com.example.player", dir.path());
    // Long enough for a start on Ready to have happened, were there one.
    std::thread::sleep(Duration::from_millis(500));

    let status = server(&app).status();
    assert!(!status.enabled && !status.running && status.url.is_none());
    assert!(server(&app).token().is_none());
    assert!(!client_file(dir.path()).exists());
    // The port FNV-1a gives this identifier, so a change to the hash shows.
    assert!(port_is_free(24597));
    enable(&app, true);
    assert_eq!(entry(dir.path()).port, 24597);
}

#[test]
fn a_client_configured_from_the_file_lists_and_calls_the_tool() {
    let dir = tempdir().unwrap();
    let app = app("com.example.client", dir.path(), builder());
    enable(app.handle(), true);
    let entry = entry(dir.path());
    assert!(entry.token.starts_with("sk-test-"));
    assert_eq!(entry.token.len(), "sk-test-".len() + 40);

    block_on(async {
        let config = StreamableHttpClientTransportConfig::with_uri(entry.url.as_str())
            .auth_header(entry.token.as_str());
        let client = ().serve(StreamableHttpClientTransport::from_config(config)).await.unwrap();
        let tools = client.list_all_tools().await.unwrap();
        assert!(tools.iter().any(|tool| tool.name == "volume"));

        let call = |level: u8| {
            CallToolRequestParams::new("volume").with_arguments(
                serde_json::json!({ "level": level })
                    .as_object()
                    .unwrap()
                    .clone(),
            )
        };
        let done = client.call_tool(call(30)).await.unwrap();
        assert_ne!(done.is_error, Some(true));
        assert_eq!(app.state::<Volume>().0.load(Ordering::SeqCst), 30);

        let refused = client.call_tool(call(200)).await.unwrap();
        assert_eq!(refused.is_error, Some(true));
        let text = &refused.content[0].as_text().unwrap().text;
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(text).unwrap(),
            serde_json::json!({ "error": "out_of_range", "message": "level is 0 to 100" })
        );

        // Switched off, the connected client gets nothing further.
        server(app.handle()).set_enabled(false).await.unwrap();
        assert!(client.call_tool(call(40)).await.is_err());
        assert_eq!(app.state::<Volume>().0.load(Ordering::SeqCst), 30);
    });
}

#[test]
fn every_route_is_behind_the_same_checks() {
    let dir = tempdir().unwrap();
    let routes = Router::new().route(
        "/ping",
        get(|headers: HeaderMap| async move {
            if headers.contains_key("authorization") {
                "token passed on"
            } else {
                "pong"
            }
        }),
    );
    let app = app("com.example.gate", dir.path(), builder().routes(routes));
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());
    let bearer = format!("Bearer {token}");
    let auth = ("authorization", bearer.as_str());
    let host = ("host", "127.0.0.1");

    for path in ["/mcp", "/ping", "/unknown"] {
        let check = |headers: &[(&str, &str)], status: u16, code: &str| {
            let reply = Conn::open(port).send("GET", path, headers, "").unwrap();
            assert_eq!(reply.status, status, "{path} {code}");
            assert!(
                reply.body.contains(&format!(r#""error":"{code}""#)),
                "{}",
                reply.body
            );
            assert!(reply.head.contains("content-type: application/json"));
            assert_eq!(
                reply.head.contains("www-authenticate: bearer"),
                status == 401
            );
        };
        check(&[host], 401, "unauthorized");
        let wrong = format!("Bearer {token}x");
        check(&[host, ("authorization", &wrong)], 401, "unauthorized");
        for origin in ["https://example.com", "null"] {
            check(&[host, auth, ("origin", origin)], 403, "origin_refused");
        }
        for headers in [
            &[auth, ("host", "evil.example")][..],
            &[auth, ("host", "localhost@evil.example")][..],
            &[auth, host, ("host", "evil.example")][..],
            &[auth][..],
        ] {
            check(headers, 403, "host_refused");
        }
    }

    let lower = format!("bearer {token}");
    for headers in [
        &[auth, ("host", "localhost:9999")][..],
        &[auth, ("host", "[::1]:1")][..],
        &[host, ("authorization", lower.as_str())][..],
    ] {
        let reply = Conn::open(port).send("GET", "/ping", headers, "").unwrap();
        assert_eq!((reply.status, reply.body.as_str()), (200, "pong"));
    }
    let unknown = Conn::open(port).get("/unknown", &token).unwrap();
    assert_eq!(unknown.status, 404);
}

#[test]
fn rotate_and_disable_reach_a_connection_already_open() {
    let dir = tempdir().unwrap();
    let app = app("com.example.rotate", dir.path(), builder());
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());
    let mut conn = Conn::open(port);
    assert_eq!(conn.get("/unknown", &token).unwrap().status, 404);

    block_on(server(app.handle()).rotate_token()).unwrap();
    let fresh = entry(dir.path()).token;
    assert_ne!(fresh, token);
    assert_eq!(conn.get("/unknown", &token).unwrap().status, 401);
    assert_eq!(conn.get("/unknown", &fresh).unwrap().status, 404);

    enable(app.handle(), false);
    assert!(
        conn.get("/unknown", &fresh)
            .is_none_or(|reply| reply.status == 401)
    );
    assert!(port_is_free(port));
    enable(app.handle(), true);
    assert_eq!(entry(dir.path()).port, port);
    assert_eq!(entry(dir.path()).token, fresh);

    // Rotating while off replaces the stored token and starts nothing.
    enable(app.handle(), false);
    block_on(server(app.handle()).rotate_token()).unwrap();
    assert!(port_is_free(port));
    assert_ne!(server(app.handle()).token().unwrap(), fresh);
}

fn call_slow(port: u16, token: &str) {
    let bearer = format!("Bearer {token}");
    Conn::open(port).send(
        "POST",
        "/mcp",
        &[
            ("host", "127.0.0.1"),
            ("authorization", &bearer),
            ("content-type", "application/json"),
            ("accept", "application/json, text/event-stream"),
        ],
        r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"slow"}}"#,
    );
}

#[test]
fn disable_ends_what_is_still_running() {
    let dir = tempdir().unwrap();
    let route = Arc::new(Slow::default());
    let seen = Arc::clone(&route);
    let routes = Router::new().route(
        "/slow",
        get(move || async move {
            seen.run().await;
            "done"
        }),
    );
    let app = app("com.example.slow", dir.path(), builder().routes(routes));
    let tool = Arc::clone(&app.state::<Arc<Slow>>());
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());

    let for_route = token.clone();
    let calls = [
        std::thread::spawn(move || {
            Conn::open(port).get("/slow", &for_route);
        }),
        std::thread::spawn(move || call_slow(port, &token)),
    ];
    wait_for("both calls", || {
        route.entered.load(Ordering::SeqCst) && tool.entered.load(Ordering::SeqCst)
    });

    let started = Instant::now();
    enable(app.handle(), false);
    assert!(started.elapsed() < SLOW);
    for call in calls {
        call.join().unwrap();
    }
    std::thread::sleep(SLOW);
    assert!(!route.finished.load(Ordering::SeqCst), "the route ran on");
    // rmcp runs a tool on a task of its own: it is told, not dropped.
    assert!(tool.told.load(Ordering::SeqCst), "the tool was not told");
}

#[test]
fn a_body_withheld_across_a_rotate_reaches_no_tool() {
    let dir = tempdir().unwrap();
    let app = app("com.example.withheld", dir.path(), builder());
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());
    let body = r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"volume","arguments":{"level":30}}}"#;
    let mut conn = Conn::open(port);
    conn.write(&format!(
        "POST /mcp HTTP/1.1\r\nhost: localhost\r\nauthorization: Bearer {token}\r\n\
         content-type: application/json\r\naccept: application/json, text/event-stream\r\n\
         content-length: {}\r\n\r\n",
        body.len()
    ))
    .unwrap();
    std::thread::sleep(Duration::from_millis(300));

    block_on(server(app.handle()).rotate_token()).unwrap();
    // The server may already have answered and closed.
    let _ = conn.write(body);
    assert_eq!(conn.reply().map_or(401, |reply| reply.status), 401);
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(app.state::<Volume>().0.load(Ordering::SeqCst), 0);
}

#[test]
fn an_endless_response_ends_with_its_token() {
    let dir = tempdir().unwrap();
    let endless = get(|| async {
        Body::from_stream(futures_util::stream::unfold((), |()| async {
            tokio::time::sleep(Duration::from_millis(50)).await;
            Some((Ok::<_, Infallible>("tick"), ()))
        }))
    });
    let routes = Router::new().route("/stream", endless);
    let app = app("com.example.stream", dir.path(), builder().routes(routes));
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());

    let mut conn = Conn::open(port);
    assert!(conn.begin("/stream", &token).starts_with("HTTP/1.1 200"));
    block_on(server(app.handle()).rotate_token()).unwrap();
    assert!(conn.ends(), "the stream outlived a rotate");

    let mut conn = Conn::open(port);
    let fresh = entry(dir.path()).token;
    assert!(conn.begin("/stream", &fresh).starts_with("HTTP/1.1 200"));
    enable(app.handle(), false);
    assert!(conn.ends(), "the stream outlived a switch-off");
}

#[test]
fn a_tag_that_cannot_be_written_leaves_the_old_token() {
    let dir = tempdir().unwrap();
    let app = app("com.example.tag", dir.path(), builder());
    enable(app.handle(), true);
    let token = entry(dir.path()).token;
    let tag = client_file(dir.path()).with_file_name("CACHEDIR.TAG");
    std::fs::remove_file(&tag).unwrap();
    std::fs::create_dir(&tag).unwrap();

    assert!(block_on(server(app.handle()).rotate_token()).is_err());
    assert_eq!(entry(dir.path()).token, token);
}

#[test]
fn a_start_that_moves_port_adopts_nothing() {
    let dir = tempdir().unwrap();
    let first = app("com.example.moved", dir.path(), builder());
    enable(first.handle(), true);
    let derived = entry(dir.path()).port;
    enable(first.handle(), false);
    std::fs::remove_file(client_file(dir.path())).unwrap();
    let _taken = TcpListener::bind((Ipv4Addr::LOCALHOST, derived)).unwrap();

    let plugin = builder().adopt_token(|| Some("issued-earlier".to_string()));
    let second = app("com.example.moved", dir.path(), plugin);
    enable(second.handle(), true);
    assert!(entry(dir.path()).token.starts_with("sk-test-"));
}

#[test]
fn a_rotate_tells_a_running_tool() {
    let dir = tempdir().unwrap();
    let app = app("com.example.running", dir.path(), builder());
    let tool = Arc::clone(&app.state::<Arc<Slow>>());
    enable(app.handle(), true);
    let Entry { port, token, .. } = entry(dir.path());
    let call = std::thread::spawn(move || call_slow(port, &token));
    wait_for("the call", || tool.entered.load(Ordering::SeqCst));

    block_on(server(app.handle()).rotate_token()).unwrap();
    call.join().unwrap();
    wait_for("the tool to be told", || tool.told.load(Ordering::SeqCst));
}

#[test]
fn a_taken_port_is_passed_over_unless_it_was_chosen() {
    let (first, second) = (tempdir().unwrap(), tempdir().unwrap());
    let one = app("com.example.one", first.path(), builder());
    let two = app("com.example.two", second.path(), builder());
    enable(one.handle(), true);
    enable(two.handle(), true);
    let derived = entry(first.path()).port;
    assert_ne!(derived, entry(second.path()).port);

    let token = entry(first.path()).token;
    enable(one.handle(), false);
    let _taken = TcpListener::bind((Ipv4Addr::LOCALHOST, derived)).unwrap();
    enable(one.handle(), true);
    let moved = entry(first.path()).port;
    assert_ne!(moved, derived);
    // Whoever holds the derived port may have been sent the old one.
    assert_ne!(entry(first.path()).token, token);
    assert_eq!(
        server(one.handle()).status().url.unwrap(),
        format!("http://127.0.0.1:{moved}/mcp")
    );

    let dir = tempdir().unwrap();
    let fixed = app("com.example.fixed", dir.path(), builder().port(derived));
    assert!(block_on(server(fixed.handle()).set_enabled(true)).is_err());
    let status = server(fixed.handle()).status();
    assert!(!status.enabled && !status.running);
    assert!(status.error.unwrap().contains(&derived.to_string()));
    assert!(!client_file(dir.path()).exists());
}

#[test]
fn an_enabled_server_starts_on_ready_with_the_same_token() {
    let dir = tempdir().unwrap();
    let first = app("com.example.persist", dir.path(), builder());
    enable(first.handle(), true);
    let before = entry(dir.path());
    // As after a restart: the port free and the setting on.
    enable(first.handle(), false);
    std::fs::write(dir.path().join("mcp-server.json"), r#"{"enabled":true}"#).unwrap();

    let second = running_app("com.example.persist", dir.path());
    wait_for("the start on Ready", || server(&second).status().running);
    let after = entry(dir.path());
    assert_eq!(after.token, before.token);
    assert_eq!(after.port, before.port);
}

#[test]
fn a_token_the_app_issued_is_adopted_once() {
    let dir = tempdir().unwrap();
    let asked = Arc::new(AtomicUsize::new(0));
    let count = Arc::clone(&asked);
    let plugin = builder().adopt_token(move || {
        count.fetch_add(1, Ordering::SeqCst);
        Some("issued-earlier".to_string())
    });
    let app = app("com.example.adopt", dir.path(), plugin);
    enable(app.handle(), true);
    assert_eq!(entry(dir.path()).token, "issued-earlier");

    block_on(server(app.handle()).rotate_token()).unwrap();
    enable(app.handle(), false);
    enable(app.handle(), true);
    assert_ne!(entry(dir.path()).token, "issued-earlier");

    // A file that does not parse yields a new token, never the old one back.
    enable(app.handle(), false);
    std::fs::write(client_file(dir.path()), "not json").unwrap();
    enable(app.handle(), true);
    assert!(entry(dir.path()).token.starts_with("sk-test-"));
    assert_eq!(asked.load(Ordering::SeqCst), 1);
}

#[test]
fn a_token_no_header_can_carry_is_not_adopted() {
    for (n, unusable) in ["", "two words", "line\nbreak"].into_iter().enumerate() {
        let dir = tempdir().unwrap();
        let plugin = builder().adopt_token(move || Some(unusable.to_string()));
        let app = app(&format!("com.example.unusable{n}"), dir.path(), plugin);
        enable(app.handle(), true);
        assert!(entry(dir.path()).token.starts_with("sk-test-"));
    }
}

#[cfg(unix)]
#[test]
fn the_client_file_is_the_owners_alone_and_marked_as_cache() {
    use std::os::unix::fs::PermissionsExt;

    let dir = tempdir().unwrap();
    let app = app("com.example.mode", dir.path(), builder());
    enable(app.handle(), true);
    let file = client_file(dir.path());
    let mode = |path: &std::path::Path| path.metadata().unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&file), 0o600);
    assert_eq!(mode(file.parent().unwrap()), 0o700);
    let tag = std::fs::read_to_string(file.with_file_name("CACHEDIR.TAG")).unwrap();
    assert!(tag.starts_with("Signature: 8a477f597d28d172789f06886806bc55\n"));
}

//! The checks every request passes before anything else sees it.

use std::sync::{Arc, PoisonError, RwLock};

use axum::extract::{Request, State};
use axum::http::uri::Authority;
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use subtle::ConstantTimeEq;
use tokio_util::sync::CancellationToken;

/// The token one running server accepts; none once it is switched off, which
/// also refuses connections still open to it.
pub(crate) struct Live {
    token: RwLock<Option<String>>,
    /// Cancelled once a switch-off has given requests their time to finish.
    pub closed: CancellationToken,
}

impl Live {
    pub fn new(token: String) -> Self {
        Self {
            token: RwLock::new(Some(token)),
            closed: CancellationToken::new(),
        }
    }

    pub fn set(&self, token: Option<String>) {
        *self.token.write().unwrap_or_else(PoisonError::into_inner) = token;
    }

    pub fn get(&self) -> Option<String> {
        self.token
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn accepts(&self, headers: &HeaderMap) -> bool {
        let Some(value) = headers.get(header::AUTHORIZATION) else {
            return false;
        };
        let Some((scheme, given)) = value.as_bytes().split_at_checked(7) else {
            return false;
        };
        let token = self.token.read().unwrap_or_else(PoisonError::into_inner);
        scheme.eq_ignore_ascii_case(b"bearer ")
            && token
                .as_ref()
                .is_some_and(|t| !t.is_empty() && bool::from(t.as_bytes().ct_eq(given)))
    }
}

fn loopback_host(headers: &HeaderMap) -> bool {
    let mut hosts = headers.get_all(header::HOST).iter();
    let (Some(host), None) = (hosts.next(), hosts.next()) else {
        return false;
    };
    host.to_str()
        .ok()
        .filter(|h| !h.contains('@'))
        .and_then(|h| h.parse::<Authority>().ok())
        .is_some_and(|a| {
            ["localhost", "127.0.0.1", "[::1]"]
                .iter()
                .any(|name| a.host().eq_ignore_ascii_case(name))
        })
}

pub(crate) async fn check(
    State(live): State<Arc<Live>>,
    mut request: Request,
    next: Next,
) -> Response {
    let headers = request.headers();
    if headers.contains_key(header::ORIGIN) {
        return refuse(
            StatusCode::FORBIDDEN,
            "origin_refused",
            "Requests from a browser origin are refused",
        );
    }
    if !loopback_host(headers) {
        return refuse(
            StatusCode::FORBIDDEN,
            "host_refused",
            "The Host header must name a loopback address",
        );
    }
    if !live.accepts(headers) {
        return unauthorized();
    }
    // Nothing behind the gate needs the token, and tools can read the request.
    request.headers_mut().remove(header::AUTHORIZATION);
    // Connections outlive the listener, so a request still running is dropped here.
    tokio::select! {
        response = next.run(request) => response,
        () = live.closed.cancelled() => unauthorized(),
    }
}

fn unauthorized() -> Response {
    let mut response = refuse(
        StatusCode::UNAUTHORIZED,
        "unauthorized",
        "A valid bearer token is required",
    );
    response.headers_mut().insert(
        header::WWW_AUTHENTICATE,
        header::HeaderValue::from_static("Bearer"),
    );
    response
}

fn refuse(status: StatusCode, code: &str, message: &str) -> Response {
    tracing::warn!(reason = code, "MCP server refused a request");
    (
        status,
        [(header::CONTENT_TYPE, "application/json")],
        serde_json::json!({ "error": code, "message": message }).to_string(),
    )
        .into_response()
}

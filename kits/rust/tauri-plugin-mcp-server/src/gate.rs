//! The checks every request passes before anything else sees it.

use std::sync::{Arc, PoisonError, RwLock};

use axum::body::{Body, HttpBody};
use axum::extract::{Request, State};
use axum::http::uri::Authority;
use axum::http::{HeaderMap, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use futures_util::StreamExt;
use subtle::ConstantTimeEq;
use tokio_util::sync::CancellationToken;

/// The token one running server accepts; none once it is switched off, which
/// also refuses connections still open to it.
pub(crate) struct Live(RwLock<Option<Accepted>>);

struct Accepted {
    token: String,
    /// Ends whatever this token let in.
    revoked: CancellationToken,
}

impl Accepted {
    fn new(token: String) -> Self {
        Self {
            token,
            revoked: CancellationToken::new(),
        }
    }
}

impl Live {
    pub fn new(token: String) -> Self {
        Self(RwLock::new(Some(Accepted::new(token))))
    }

    /// Accept `token` instead, ending what the old one let in.
    pub fn replace(&self, token: String) {
        let old = self
            .0
            .write()
            .unwrap_or_else(PoisonError::into_inner)
            .replace(Accepted::new(token));
        if let Some(old) = old {
            old.revoked.cancel();
        }
    }

    /// Accept nothing more. What was let in runs until the returned token is
    /// cancelled.
    pub fn withdraw(&self) -> Option<CancellationToken> {
        let old = self
            .0
            .write()
            .unwrap_or_else(PoisonError::into_inner)
            .take();
        old.map(|old| old.revoked)
    }

    pub fn get(&self) -> Option<String> {
        let accepted = self.0.read().unwrap_or_else(PoisonError::into_inner);
        accepted.as_ref().map(|a| a.token.clone())
    }

    /// The revocation of the token the request carries, if it is accepted.
    fn admit(&self, headers: &HeaderMap) -> Option<CancellationToken> {
        let value = headers.get(header::AUTHORIZATION)?;
        let (scheme, given) = value.as_bytes().split_at_checked(7)?;
        let accepted = self.0.read().unwrap_or_else(PoisonError::into_inner);
        let accepted = accepted.as_ref()?;
        (scheme.eq_ignore_ascii_case(b"bearer ")
            && !accepted.token.is_empty()
            && bool::from(accepted.token.as_bytes().ct_eq(given)))
        .then(|| accepted.revoked.clone())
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
    let Some(revoked) = live.admit(headers) else {
        return unauthorized();
    };
    // Nothing behind the gate needs the token, and tools can read the request.
    request.headers_mut().remove(header::AUTHORIZATION);
    // Revocation is looked at first, so a request still sending its body when
    // it comes goes no further.
    let response = tokio::select! {
        biased;
        () = revoked.cancelled() => return unauthorized(),
        response = next.run(request) => response,
    };
    until(revoked, response)
}

/// A body of unknown length may never end, so it ends with its token.
fn until(revoked: CancellationToken, response: Response) -> Response {
    if response.body().size_hint().exact().is_some() {
        return response;
    }
    response.map(|body| {
        Body::from_stream(
            body.into_data_stream()
                .take_until(revoked.cancelled_owned()),
        )
    })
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

//! What is on disk: the setting, and the client file that holds the token.

use std::io;
use std::path::Path;

use desktop_shell::secrets::write_private;

use crate::Error;

const CACHEDIR_TAG: &str = "Signature: 8a477f597d28d172789f06886806bc55\n";
const ALPHABET: &[u8; 62] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

pub(crate) enum Stored {
    Token(String),
    Missing,
    Corrupt,
}

fn file_error(path: &Path) -> impl FnOnce(io::Error) -> Error {
    let path = path.to_path_buf();
    move |source| Error::File { path, source }
}

/// Whether a header can carry it as a bearer token.
pub(crate) fn usable(token: &str) -> bool {
    !token.is_empty() && token.bytes().all(|b| b.is_ascii_graphic())
}

pub(crate) fn load_token(path: &Path) -> Result<Stored, Error> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Stored::Missing),
        Err(e) => return Err(file_error(path)(e)),
    };
    let token = serde_json::from_slice::<serde_json::Value>(&bytes)
        .ok()
        .and_then(|entry| {
            let value = entry.pointer("/headers/Authorization")?.as_str()?;
            value.strip_prefix("Bearer ").map(str::to_string)
        })
        .filter(|token| usable(token));
    Ok(token.map_or(Stored::Corrupt, Stored::Token))
}

pub(crate) fn mint(package: &str) -> Result<String, Error> {
    let slug: String = package
        .chars()
        .map(|c| match c {
            c if c.is_ascii_alphanumeric() => c.to_ascii_lowercase(),
            _ => '-',
        })
        .collect();
    let mut token = format!("sk-{slug}-");
    let mut wanted = 40;
    while wanted > 0 {
        let mut bytes = [0u8; 64];
        getrandom::fill(&mut bytes).map_err(|_| Error::Random)?;
        // 248 is the largest multiple of 62 a byte holds: above it would bias.
        for byte in bytes.into_iter().filter(|b| *b < 248).take(wanted) {
            token.push(char::from(ALPHABET[usize::from(byte % 62)]));
            wanted -= 1;
        }
    }
    Ok(token)
}

/// Writes an MCP client's entry for this server, and a tag so backups skip it.
pub(crate) fn write_client(path: &Path, port: u16, token: &str) -> Result<(), Error> {
    let entry = serde_json::json!({
        "type": "http",
        "url": url(port),
        "headers": { "Authorization": format!("Bearer {token}") },
    });
    // The tag first: once the client file holds a token, nothing is left to fail.
    let tag = path.with_file_name("CACHEDIR.TAG");
    write_private(&tag, CACHEDIR_TAG.as_bytes()).map_err(file_error(&tag))?;
    write_private(path, entry.to_string().as_bytes()).map_err(file_error(path))
}

pub(crate) fn url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/mcp")
}

#[derive(serde::Serialize, serde::Deserialize)]
struct Settings {
    enabled: bool,
}

pub(crate) fn enabled(path: &Path) -> bool {
    let read = std::fs::read(path)
        .and_then(|bytes| serde_json::from_slice::<Settings>(&bytes).map_err(io::Error::from));
    match read {
        Ok(settings) => settings.enabled,
        Err(e) => {
            if e.kind() != io::ErrorKind::NotFound {
                tracing::warn!(error = %e, path = %path.display(), "MCP server setting unreadable; off");
            }
            false
        }
    }
}

pub(crate) fn save_enabled(path: &Path, enabled: bool) -> Result<(), Error> {
    let json = serde_json::json!(Settings { enabled }).to_string();
    write_private(path, json.as_bytes()).map_err(file_error(path))
}

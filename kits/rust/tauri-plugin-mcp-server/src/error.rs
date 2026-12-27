use std::io;
use std::path::PathBuf;

use rmcp::handler::server::tool::IntoCallToolResult;
use rmcp::model::{CallToolResponse, CallToolResult, ContentBlock};
use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("the app's directories are unavailable: {0}")]
    Directory(#[from] tauri::Error),
    #[error("could not listen on 127.0.0.1:{port}: {source}")]
    Listen { port: u16, source: io::Error },
    #[error("could not access {}: {source}", path.display())]
    File { path: PathBuf, source: io::Error },
    #[error("the system's random source failed")]
    Random,
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

/// A tool's failure, which the model receives as an `isError` result reading
/// `{"error":"<code>","message":"<message>"}`. Both reach the caller, so put
/// only text meant for it in them: no paths, secrets or internal errors.
#[derive(Debug, Clone, Serialize)]
pub struct ToolError {
    #[serde(rename = "error")]
    code: String,
    message: String,
}

impl ToolError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }
}

impl IntoCallToolResult for ToolError {
    fn into_call_tool_result(self) -> Result<CallToolResponse, rmcp::ErrorData> {
        let text = serde_json::to_string(&self)
            .map_err(|e| rmcp::ErrorData::internal_error(e.to_string(), None))?;
        Ok(CallToolResult::error(vec![ContentBlock::text(text)]).into())
    }
}

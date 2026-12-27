//! The settings pane's commands. A failed change is logged and reported in
//! `status.error`, so each still answers with the status.

use tauri::{AppHandle, Manager, Runtime};

use crate::{Error, McpServer, Status};

#[tauri::command]
pub(crate) async fn status<R: Runtime>(app: AppHandle<R>) -> Result<Status, Error> {
    Ok(app.state::<McpServer<R>>().status())
}

#[tauri::command]
pub(crate) async fn set_enabled<R: Runtime>(
    app: AppHandle<R>,
    enabled: bool,
) -> Result<Status, Error> {
    let server = app.state::<McpServer<R>>();
    let _ = server.set_enabled(enabled).await;
    Ok(server.status())
}

#[tauri::command]
pub(crate) async fn rotate_token<R: Runtime>(app: AppHandle<R>) -> Result<Status, Error> {
    let server = app.state::<McpServer<R>>();
    let _ = server.rotate_token().await;
    Ok(server.status())
}

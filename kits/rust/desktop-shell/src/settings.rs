//! The app's one settings window, showing the front end's `/settings` page.
//! The menus' "Settings…" opens it; closing it hides it.
//!
//! ```ignore
//! desktop_shell::settings::open(app.handle(), Some("words")); // settings#words
//! ```

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

use crate::{traffic_lights, window};

/// The settings window's label.
pub const LABEL: &str = "settings";

const SIZE: (f64, f64) = (680.0, 580.0);
const MIN: (u32, u32) = (680, 400);

/// Shows the settings window, building it the first time, on `tab` (the page's
/// hash) if given. Callable from any thread, an async command included.
pub fn open<R: Runtime>(app: &AppHandle<R>, tab: Option<&str>) {
    let handle = app.clone();
    let tab = tab.map(str::to_owned);
    let task = move || {
        if let Err(e) = open_now(&handle, tab.as_deref()) {
            tracing::error!("settings window failed to open: {e}");
        }
    };

    // A later turn: a plugin handler holds the plugin lock that building a window takes.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // Windows builds off the main thread: inside an event handler it deadlocks.
        #[cfg(windows)]
        {
            let _ = app;
            task();
        }
        #[cfg(not(windows))]
        if let Err(e) = app.run_on_main_thread(task) {
            tracing::error!("settings window failed to open: {e}");
        }
    });
}

fn open_now<R: Runtime>(app: &AppHandle<R>, tab: Option<&str>) -> tauri::Result<()> {
    if let Some(existing) = app.get_webview_window(LABEL) {
        if let Some(tab) = tab {
            existing.eval(hash_script(tab))?;
        }
        window::show(app, LABEL);
        return Ok(());
    }

    let shown = AtomicBool::new(false);
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(path(tab).into()))
        .title(format!("{} Settings", app.package_info().name))
        .inner_size(SIZE.0, SIZE.1)
        .min_inner_size(MIN.0.into(), MIN.1.into())
        // Apple dims both on a settings window.
        .minimizable(false)
        .maximizable(false)
        .visible(false)
        .on_page_load(move |loaded, payload| {
            if payload.event() == PageLoadEvent::Finished && !shown.swap(true, Ordering::Relaxed) {
                window::show(loaded.app_handle(), LABEL);
            }
        });
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    let built = builder.build()?;
    traffic_lights::setup(&built);
    window::setup(app, LABEL, false, MIN);
    Ok(())
}

fn path(tab: Option<&str>) -> String {
    match tab {
        Some(tab) => format!("settings#{tab}"),
        None => "settings".to_owned(),
    }
}

fn hash_script(tab: &str) -> String {
    format!("window.location.hash = {}", serde_json::Value::from(tab))
}

#[cfg(test)]
mod tests {
    use super::{hash_script, path};

    #[test]
    fn a_tab_is_the_fragment_of_the_settings_page() {
        let base = tauri::Url::parse("tauri://localhost").unwrap();
        let url = base.join(&path(Some("words"))).unwrap();
        assert_eq!((url.path(), url.fragment()), ("/settings", Some("words")));
        assert_eq!(base.join(&path(None)).unwrap().fragment(), None);
        let quoted = base.join(&path(Some(r#"a"b"#))).unwrap();
        assert_eq!(quoted.fragment(), Some("a%22b"));
    }

    #[test]
    fn a_tab_with_a_quote_stays_inside_its_string() {
        assert_eq!(hash_script(r#"a"b"#), r#"window.location.hash = "a\"b""#);
    }
}

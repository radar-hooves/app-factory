//! The Dock icon of an app that can live in the tray. macOS gives an app
//! without one no menu bar, so it is Regular while a titled window is open.
//! A no-op on every other platform.

use tauri::{AppHandle, Runtime};

/// Records the app's own "show in Dock" setting and applies it: Regular when
/// `in_dock`, or while a titled window is open or minimised; otherwise
/// Accessory. Until this is called the kit leaves the activation policy alone.
pub fn show<R: Runtime>(app: &AppHandle<R>, in_dock: bool) {
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;

        app.manage(State::default());
        let handle = app.clone();
        let applied = app.run_on_main_thread(move || {
            handle.state::<State>().lock().in_dock = Some(in_dock);
            apply(&handle, None);
        });
        if let Err(e) = applied {
            tracing::error!("dock setting not applied: {e}");
        }
    }

    #[cfg(not(target_os = "macos"))]
    let _ = (app, in_dock);
}

pub(crate) fn on_event<R: Runtime>(app: &AppHandle<R>, event: &tauri::RunEvent) {
    if let tauri::RunEvent::WindowEvent { label, event, .. } = event {
        match event {
            tauri::WindowEvent::Focused(_) => refresh(app, None),
            tauri::WindowEvent::Destroyed => refresh(app, Some(label.clone())),
            _ => {}
        }
    }
}

/// Re-evaluates on a later turn of the event loop: AppKit takes the key window
/// away before it reports the app as hidden.
pub(crate) fn refresh<R: Runtime>(app: &AppHandle<R>, destroyed: Option<String>) {
    #[cfg(target_os = "macos")]
    {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let handle = app.clone();
            let applied = app.run_on_main_thread(move || apply(&handle, destroyed.as_deref()));
            if let Err(e) = applied {
                tracing::error!("dock policy not applied: {e}");
            }
        });
    }

    #[cfg(not(target_os = "macos"))]
    let _ = (app, destroyed);
}

#[cfg(target_os = "macos")]
#[derive(Default)]
pub(crate) struct State(std::sync::Mutex<Policy>);

#[cfg(target_os = "macos")]
impl State {
    fn lock(&self) -> std::sync::MutexGuard<'_, Policy> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(target_os = "macos")]
#[derive(Default, Clone, Copy)]
struct Policy {
    in_dock: Option<bool>,
    regular: Option<bool>,
}

/// Main thread only. The lock is never held across a call into tauri.
#[cfg(target_os = "macos")]
fn apply<R: Runtime>(app: &AppHandle<R>, destroyed: Option<&str>) {
    use tauri::{ActivationPolicy, Manager};

    let Some(state) = app.try_state::<State>() else {
        return;
    };
    let policy = *state.lock();
    let Some(in_dock) = policy.in_dock else {
        return;
    };
    let any_open = app.webview_windows().iter().any(|(label, window)| {
        destroyed != Some(label.as_str())
            && window.is_decorated().unwrap_or(false)
            && (window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(false))
    });
    let Some(regular) = decide(in_dock, any_open, app_hidden(), policy.regular) else {
        return;
    };
    let wanted = if regular {
        ActivationPolicy::Regular
    } else {
        ActivationPolicy::Accessory
    };
    match app.set_activation_policy(wanted) {
        Ok(()) => state.lock().regular = Some(regular),
        Err(e) => tracing::error!("activation policy not set: {e}"),
    }
}

/// Whether the app is hidden (⌘H), when its windows all read as not visible.
#[cfg(target_os = "macos")]
fn app_hidden() -> bool {
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject};

    let Some(class) = AnyClass::get(c"NSApplication") else {
        return false;
    };
    unsafe {
        let app: *mut AnyObject = msg_send![class, sharedApplication];
        msg_send![app, isHidden]
    }
}

/// The policy to change to (`true` is Regular), or `None` to leave it.
#[cfg(any(target_os = "macos", test))]
fn decide(in_dock: bool, any_open: bool, hidden: bool, current: Option<bool>) -> Option<bool> {
    let regular = in_dock || any_open;
    if current == Some(regular) || (!regular && hidden) {
        return None;
    }
    Some(regular)
}

#[cfg(test)]
mod tests {
    use super::decide;

    #[test]
    fn the_dock_icon_follows_the_setting_and_the_open_windows() {
        assert_eq!(decide(false, false, false, None), Some(false));
        assert_eq!(decide(true, false, false, None), Some(true));
        assert_eq!(decide(false, true, false, Some(false)), Some(true));
        assert_eq!(decide(false, false, false, Some(true)), Some(false));
        assert_eq!(decide(true, false, false, Some(true)), None);
    }

    #[test]
    fn a_hidden_app_never_drops_its_dock_icon() {
        assert_eq!(decide(false, false, true, Some(true)), None);
        assert_eq!(decide(true, false, true, Some(false)), Some(true));
    }
}

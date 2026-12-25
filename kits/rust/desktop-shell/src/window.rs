//! The main window, managed once: one running instance, a window that hides
//! instead of closing, comes back from the Dock or a second launch, can start
//! minimised, and is never restored onto a display that is gone.
//!
//! ```ignore
//! let builder = desktop_shell::window::plugins(tauri::Builder::default(), "main");
//! builder
//!     .setup(|app| {
//!         desktop_shell::window::setup(app.handle(), "main", start_minimised, (520, 400));
//!         Ok(())
//!     })
//!     .build(tauri::generate_context!())?
//!     .run(|app, event| desktop_shell::window::on_run_event(app, "main", &event));
//! ```
//!
//! Position and size are the official `tauri-plugin-window-state`'s: this
//! module registers it, never a second owner. It excludes `VISIBLE`, so a
//! window hidden on close is not restored hidden over `start_minimised`.

use std::sync::Mutex;

use serde_json::Value;
use tauri::plugin::TauriPlugin;
use tauri::{
    AppHandle, Builder, Manager, PhysicalPosition, PhysicalSize, RunEvent, Runtime, WebviewWindow,
    WindowEvent,
};
use tauri_plugin_window_state::{DEFAULT_FILENAME, StateFlags};

use crate::{dock, menus, settings};

/// Registers single-instance (a second launch shows and focuses `label`'s
/// window, then exits), window-state (everything but visibility, for every
/// window) and the kit's own menu items and Dock icon. Register it first:
/// single-instance must run before anything else starts.
pub fn plugins<R: Runtime>(builder: Builder<R>, label: &'static str) -> Builder<R> {
    plugins_with(builder, move |app| show(app, label), |_| true)
}

/// [`plugins`], with the window a second launch raises chosen by `raise`, and
/// window-state saving and restoring only the windows `tracked` accepts by
/// label (an app with auxiliary windows tracks its managed one alone). The
/// settings window is always tracked.
pub fn plugins_with<R: Runtime>(
    builder: Builder<R>,
    raise: impl Fn(&AppHandle<R>) + Send + Sync + 'static,
    tracked: impl Fn(&str) -> bool + Send + Sync + 'static,
) -> Builder<R> {
    builder
        .plugin(tauri_plugin_single_instance::init(
            move |app, _argv, _cwd| raise(app),
        ))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all().difference(StateFlags::VISIBLE))
                .with_filter(and_settings(tracked))
                .build(),
        )
        .plugin(shell())
}

fn and_settings(
    tracked: impl Fn(&str) -> bool + Send + Sync + 'static,
) -> impl Fn(&str) -> bool + Send + Sync + 'static {
    move |label| label == settings::LABEL || tracked(label)
}

/// The one handler of the kit's menu items (tauri hands every listener every
/// menu's events, the tray's included), and the Dock icon's window events.
fn shell<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("desktop-shell")
        .setup(|app, _| {
            app.on_menu_event(|app, event| match event.id().as_ref() {
                menus::SETTINGS_ID => settings::open(app, None),
                menus::QUIT_ID => app.exit(0),
                _ => {}
            });
            Ok(())
        })
        .on_event(dock::on_event)
        .build()
}

/// From the app's `setup`, once the window-state plugin has restored the
/// window: puts it back on a display that exists (shrunk to fit, never below
/// `min`), makes closing it hide it, and hides it for a minimised start. A
/// missing window is a no-op. With no display listed (all asleep), where the
/// plugin skips the position, the saved frame is applied at once and again at
/// the first window event that lists one.
pub fn setup<R: Runtime>(
    app: &AppHandle<R>,
    label: &'static str,
    start_minimised: bool,
    min: (u32, u32),
) {
    setup_with(app, label, start_minimised, min, |_| true);
}

/// [`setup`], with each close request put to `hide_on_close`: `true` hides the
/// window, `false` lets the close proceed.
pub fn setup_with<R: Runtime>(
    app: &AppHandle<R>,
    label: &'static str,
    start_minimised: bool,
    min: (u32, u32),
    hide_on_close: impl Fn(&WebviewWindow<R>) -> bool + Send + 'static,
) {
    let Some(window) = app.get_webview_window(label) else {
        return;
    };
    let saved = displays(&window)
        .filter(Vec::is_empty)
        .and_then(|_| saved_frame(app, label));
    fit_to_displays(&window, saved, min);
    let pending = Mutex::new(saved);
    let closing = window.clone();
    window.on_window_event(move |event| {
        place_pending(&closing, &pending, min);
        if let WindowEvent::CloseRequested { api, .. } = event
            && hide_on_close(&closing)
        {
            api.prevent_close();
            let _ = closing.hide();
            dock::refresh(closing.app_handle(), None);
        }
    });
    if start_minimised {
        let _ = window.hide();
        dock::refresh(app, None);
    }
}

/// Shows, unminimises and focuses the window; the tray's "Show" and a second
/// launch call it.
pub fn show<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// From `App::run`'s callback: a Dock click with no visible window brings the
/// window back (AppKit does not, for a window that was hidden).
pub fn on_run_event<R: Runtime>(app: &AppHandle<R>, label: &str, event: &RunEvent) {
    on_run_event_with(app, event, |app| show(app, label));
}

/// [`on_run_event`], raising whatever `raise` chooses.
pub fn on_run_event_with<R: Runtime>(
    app: &AppHandle<R>,
    event: &RunEvent,
    raise: impl Fn(&AppHandle<R>),
) {
    #[cfg(target_os = "macos")]
    if let RunEvent::Reopen {
        has_visible_windows: false,
        ..
    } = event
    {
        raise(app);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, event, raise);
}

fn displays<R: Runtime>(window: &WebviewWindow<R>) -> Option<Vec<Rect>> {
    let monitors = window.available_monitors().ok()?;
    Some(
        monitors
            .iter()
            .map(|m| {
                Rect::new(
                    m.position().x,
                    m.position().y,
                    m.size().width,
                    m.size().height,
                )
            })
            .collect(),
    )
}

/// This window's frame as the window-state plugin last saved it.
fn saved_frame<R: Runtime>(app: &AppHandle<R>, label: &str) -> Option<Rect> {
    let path = app.path().app_config_dir().ok()?.join(DEFAULT_FILENAME);
    parse_saved_frame(&std::fs::read(path).ok()?, label)
}

/// A maximised window's own position is in `prev_x`/`prev_y`, as the plugin
/// reads it.
fn parse_saved_frame(file: &[u8], label: &str) -> Option<Rect> {
    let states: Value = serde_json::from_slice(file).ok()?;
    let state = states.get(label)?;
    let (x, y) = if state.get("maximized").and_then(Value::as_bool) == Some(true) {
        ("prev_x", "prev_y")
    } else {
        ("x", "y")
    };
    let origin = |key: &str| i32::try_from(state.get(key)?.as_i64()?).ok();
    let extent = |key: &str| {
        u32::try_from(state.get(key)?.as_u64()?)
            .ok()
            .filter(|&n| n > 0)
    };
    Some(Rect::new(
        origin(x)?,
        origin(y)?,
        extent("width")?,
        extent("height")?,
    ))
}

/// Places the `pending` frame, once, when a display is first listed.
fn place_pending<R: Runtime>(
    window: &WebviewWindow<R>,
    pending: &Mutex<Option<Rect>>,
    min: (u32, u32),
) {
    let waiting = pending.lock().is_ok_and(|p| p.is_some());
    if !waiting || displays(window).is_none_or(|d| d.is_empty()) {
        return;
    }
    // Taken before placing: the events placing raises find nothing pending.
    let saved = pending.lock().ok().and_then(|mut p| p.take());
    if saved.is_some() {
        fit_to_displays(window, saved, min);
    }
}

/// Puts the window where [`placement`] says. A maximised or fullscreen window
/// with a `saved` frame is left as it is.
fn fit_to_displays<R: Runtime>(window: &WebviewWindow<R>, saved: Option<Rect>, min: (u32, u32)) {
    if saved.is_some()
        && (window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false))
    {
        return;
    }
    let (Some(monitors), Ok(position), Ok(size)) = (
        displays(window),
        window.outer_position(),
        window.inner_size(),
    ) else {
        return;
    };
    let current = Rect::new(position.x, position.y, size.width, size.height);
    let target = placement(saved, current, &monitors, min);
    if target != current {
        tracing::info!("window {:?} moved to {:?}", current, target);
        let _ = window.set_size(PhysicalSize::new(target.width(), target.height()));
        let _ = window.set_position(PhysicalPosition::new(target.left as i32, target.top as i32));
    }
}

/// Where the window belongs: the `saved` frame, else the `current` one, fitted
/// to `monitors`.
fn placement(saved: Option<Rect>, current: Rect, monitors: &[Rect], min: (u32, u32)) -> Rect {
    fit(saved.unwrap_or(current), monitors, min)
}

/// A rectangle in physical pixels, `i64` so an `i32` origin plus a `u32` extent
/// cannot overflow.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Rect {
    left: i64,
    top: i64,
    right: i64,
    bottom: i64,
}

impl Rect {
    fn new(x: i32, y: i32, width: u32, height: u32) -> Self {
        Rect {
            left: x.into(),
            top: y.into(),
            right: i64::from(x) + i64::from(width),
            bottom: i64::from(y) + i64::from(height),
        }
    }

    fn width(&self) -> u32 {
        (self.right - self.left) as u32
    }

    fn height(&self) -> u32 {
        (self.bottom - self.top) as u32
    }

    fn overlap(&self, o: &Rect) -> Option<Rect> {
        let r = Rect {
            left: self.left.max(o.left),
            top: self.top.max(o.top),
            right: self.right.min(o.right),
            bottom: self.bottom.min(o.bottom),
        };
        (r.left < r.right && r.top < r.bottom).then_some(r)
    }

    fn area(&self) -> i64 {
        (self.right - self.left) * (self.bottom - self.top)
    }

    /// What of `self` is left once `o` is taken away: up to four rectangles.
    fn minus(&self, o: &Rect) -> Vec<Rect> {
        let Some(i) = self.overlap(o) else {
            return vec![*self];
        };
        [
            Rect {
                bottom: i.top,
                ..*self
            },
            Rect {
                top: i.bottom,
                ..*self
            },
            Rect {
                right: i.left,
                top: i.top,
                bottom: i.bottom,
                ..*self
            },
            Rect {
                left: i.right,
                top: i.top,
                bottom: i.bottom,
                ..*self
            },
        ]
        .into_iter()
        .filter(|r| r.left < r.right && r.top < r.bottom)
        .collect()
    }
}

/// `frame` unchanged when it lies wholly within the union of `monitors` (a
/// window straddling two is fine). Otherwise it is shrunk to the monitor it
/// overlaps most (the first, the primary, if none) and pulled inside it.
/// `tauri-plugin-window-state` skips the position of a window whose display is
/// gone but still applies its saved size, so an origin on screen proves
/// nothing: the whole frame is checked.
fn fit(frame: Rect, monitors: &[Rect], min: (u32, u32)) -> Rect {
    let Some(primary) = monitors.first() else {
        return frame;
    };
    let uncovered = monitors.iter().fold(vec![frame], |left, m| {
        left.iter().flat_map(|r| r.minus(m)).collect()
    });
    if uncovered.is_empty() {
        return frame;
    }
    let target = monitors
        .iter()
        .filter_map(|m| Some((m, frame.overlap(m)?.area())))
        .max_by_key(|&(_, area)| area)
        .map_or(primary, |(m, _)| m);
    let width = frame
        .width()
        .clamp(min.0.min(target.width()), target.width());
    let height = frame
        .height()
        .clamp(min.1.min(target.height()), target.height());
    let left = frame
        .left
        .clamp(target.left, target.right - i64::from(width));
    let top = frame
        .top
        .clamp(target.top, target.bottom - i64::from(height));
    Rect::new(left as i32, top as i32, width, height)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: (u32, u32) = (520, 400);

    fn r(x: i32, y: i32, w: u32, h: u32) -> Rect {
        Rect::new(x, y, w, h)
    }

    #[test]
    fn a_frame_on_a_display_is_left_alone() {
        let saved = r(100, 100, 1920, 1080);
        assert_eq!(fit(saved, &[r(0, 0, 2560, 1440)], MIN), saved);
    }

    #[test]
    fn a_frame_straddling_two_displays_is_left_alone() {
        let saved = r(1800, 100, 800, 600);
        let displays = [r(0, 0, 1920, 1080), r(1920, 0, 1920, 1080)];
        assert_eq!(fit(saved, &displays, MIN), saved);
    }

    #[test]
    fn a_frame_hanging_off_its_display_is_pulled_on() {
        assert_eq!(
            fit(r(-50, -50, 800, 600), &[r(0, 0, 1920, 1080)], MIN),
            r(0, 0, 800, 600)
        );
    }

    #[test]
    fn a_frame_saved_for_a_gone_display_lands_on_the_one_left() {
        let fitted = fit(r(3000, 200, 3840, 2160), &[r(0, 0, 1366, 768)], MIN);
        assert_eq!(fitted, r(0, 0, 1366, 768));
    }

    #[test]
    fn an_oversized_size_with_an_origin_on_screen_is_still_fitted() {
        // What the window-state plugin leaves when the saved display is gone.
        assert_eq!(
            fit(r(50, 50, 3840, 2160), &[r(0, 0, 1366, 768)], MIN),
            r(0, 0, 1366, 768)
        );
    }

    #[test]
    fn no_displays_leaves_the_frame_alone() {
        let saved = r(10, 10, 800, 600);
        assert_eq!(fit(saved, &[], MIN), saved);
    }

    /// A laptop panel and an external display to its right.
    fn both() -> [Rect; 2] {
        [r(0, 0, 1920, 1080), r(1920, 0, 2560, 1440)]
    }

    #[test]
    fn with_no_display_listed_the_saved_frame_is_kept() {
        let saved = r(2200, 200, 1200, 800);
        assert_eq!(placement(Some(saved), r(0, 0, 1200, 800), &[], MIN), saved);
    }

    #[test]
    fn a_display_that_wakes_gets_its_window_back() {
        let saved = r(2200, 200, 1200, 800);
        assert_eq!(
            placement(Some(saved), r(0, 0, 1200, 800), &both(), MIN),
            saved
        );
    }

    #[test]
    fn a_saved_display_gone_on_waking_gives_way_to_the_one_listed() {
        let saved = r(2200, 200, 1200, 800);
        assert_eq!(
            placement(Some(saved), r(100, 100, 1200, 800), &both()[..1], MIN),
            r(720, 200, 1200, 800)
        );
    }

    #[test]
    fn an_awake_start_keeps_the_restored_frame() {
        let current = r(100, 100, 1200, 800);
        assert_eq!(placement(None, current, &both(), MIN), current);
    }

    const SAVED: &[u8] = br#"{
        "main": {"x": -1200, "y": 40, "width": 900, "height": 700,
                 "prev_x": 5, "prev_y": 6, "maximized": false},
        "big": {"x": 0, "y": 0, "width": 900, "height": 700,
                "prev_x": 30, "prev_y": 40, "maximized": true},
        "new": {"x": 0, "y": 0, "width": 0, "height": 0,
                "prev_x": 0, "prev_y": 0, "maximized": false}
    }"#;

    #[test]
    fn a_saved_frame_is_read_by_label() {
        assert_eq!(
            parse_saved_frame(SAVED, "main"),
            Some(r(-1200, 40, 900, 700))
        );
    }

    #[test]
    fn a_maximised_window_is_saved_at_its_previous_position() {
        assert_eq!(parse_saved_frame(SAVED, "big"), Some(r(30, 40, 900, 700)));
    }

    #[test]
    fn a_missing_empty_or_unreadable_entry_saves_nothing() {
        assert_eq!(parse_saved_frame(SAVED, "other"), None);
        assert_eq!(parse_saved_frame(SAVED, "new"), None);
        assert_eq!(parse_saved_frame(b"not json", "main"), None);
        assert_eq!(parse_saved_frame(br#"{"main": {"x": "1"}}"#, "main"), None);
    }

    #[test]
    fn a_closed_window_is_kept_for_the_tray_and_a_second_launch_to_show() {
        let app = tauri::test::mock_builder()
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        setup(app.handle(), "main", false, MIN);
        window.close().unwrap();
        assert!(app.get_webview_window("main").is_some());
    }

    #[test]
    fn setup_with_registers_a_close_decision_and_keeps_the_window() {
        // The mock runtime never delivers CloseRequested, so only registration
        // is checked here; the decision itself is one `if` on the callback.
        let app = tauri::test::mock_builder()
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        setup_with(app.handle(), "main", false, MIN, |_| false);
        assert!(app.get_webview_window("main").is_some());
    }

    #[test]
    fn the_settings_window_is_tracked_whatever_the_app_tracks() {
        let tracked = and_settings(|label| label == "main");
        assert!(tracked("main"));
        assert!(tracked("settings"));
        assert!(!tracked("overlay"));
    }

    // On Linux, single-instance claims a D-Bus name built from the app
    // identifier, which the mock context's is not, so the build fails there.
    #[cfg(not(target_os = "linux"))]
    #[test]
    fn plugins_with_registers_on_a_builder() {
        let builder = plugins_with(tauri::test::mock_builder(), |_| {}, |l| l == "main");
        builder
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
    }
}

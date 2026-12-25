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

use std::collections::HashMap;
use std::error::Error;
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde_json::Value;
use tauri::plugin::TauriPlugin;
use tauri::{
    AppHandle, Builder, Manager, PhysicalPosition, PhysicalSize, RunEvent, Runtime, WebviewWindow,
    WindowEvent,
};
use tauri_plugin_window_state::{DEFAULT_FILENAME, StateFlags};

use crate::{dock, menus, settings};

const STATE_FLAGS: StateFlags = StateFlags::all().difference(StateFlags::VISIBLE);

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
                .with_state_flags(STATE_FLAGS)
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
/// menu's events, the tray's included), the Dock icon's window events, and the
/// exit write-back, which runs after window-state's save when registered after it.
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
        .on_event(|app, event| {
            dock::on_event(app, event);
            keep_remembered(app, event);
        })
        .build()
}

/// From the app's `setup`, once the window-state plugin has restored the
/// window: puts it back on a display that exists (shrunk to fit, never below
/// `min`), makes closing it hide it, and hides it for a minimised start. A
/// missing window is a no-op. With no display listed (all asleep), where the
/// plugin skips the position, the saved frame is applied and stays remembered,
/// placed again as displays change and kept in the state file at exit, until
/// the user moves or resizes the window.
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
    app.manage(Pending::default());
    let pending = app.state::<Pending>();
    let saved = window
        .displays()
        .filter(Vec::is_empty)
        .and_then(|_| saved_entry(app, label));
    start(&window, &pending, label, saved, min);
    let watched = window.clone();
    window.on_window_event(move |event| {
        let pending = watched.state::<Pending>();
        on_event(&watched, &pending, label, event, min, &hide_on_close);
    });
    if start_minimised {
        window.conceal();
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

/// What placing a window needs of it.
trait Placeable {
    fn displays(&self) -> Option<Vec<Rect>>;
    fn frame(&self) -> Option<Rect>;
    /// Maximised or fullscreen.
    fn filled(&self) -> bool;
    fn place(&self, target: Rect);
    fn conceal(&self);
}

impl<R: Runtime> Placeable for WebviewWindow<R> {
    fn displays(&self) -> Option<Vec<Rect>> {
        let monitors = self.available_monitors().ok()?;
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

    fn frame(&self) -> Option<Rect> {
        let position = self.outer_position().ok()?;
        let size = self.inner_size().ok()?;
        Some(Rect::new(position.x, position.y, size.width, size.height))
    }

    fn filled(&self) -> bool {
        self.is_maximized().unwrap_or(false) || self.is_fullscreen().unwrap_or(false)
    }

    fn place(&self, target: Rect) {
        let Some(current) = self.frame().filter(|&current| current != target) else {
            return;
        };
        tracing::info!("window {:?} moved to {:?}", current, target);
        let _ = self.set_size(PhysicalSize::new(target.width(), target.height()));
        let _ = self.set_position(PhysicalPosition::new(target.left as i32, target.top as i32));
    }

    fn conceal(&self) {
        let _ = self.hide();
        dock::refresh(self.app_handle(), None);
    }
}

/// The windows still waiting for their display, by label.
#[derive(Default)]
struct Pending(Mutex<HashMap<String, Waiting>>);

impl Pending {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Waiting>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[derive(Clone)]
struct Waiting {
    /// The state file's whole entry, as read at setup.
    entry: Value,
    frame: Rect,
    placed: Option<Placed>,
}

#[derive(Clone)]
struct Placed {
    displays: Vec<Rect>,
    target: Rect,
    /// The frame read back; `None` while placing.
    landed: Option<Rect>,
}

/// Fits an awake start's window to the displays. With none listed, applies the
/// `saved` frame and leaves it pending.
fn start(
    window: &impl Placeable,
    pending: &Pending,
    label: &str,
    saved: Option<Waiting>,
    min: (u32, u32),
) {
    let Some(displays) = window.displays() else {
        return;
    };
    if let Some(waiting) = saved.filter(|_| displays.is_empty()) {
        let frame = waiting.frame;
        pending.lock().insert(label.into(), waiting);
        if !window.filled() {
            window.place(frame);
        }
    } else if let Some(current) = window.frame() {
        window.place(fit(current, &displays, min));
    }
}

/// Every event of a managed window.
fn on_event<W: Placeable>(
    window: &W,
    pending: &Pending,
    label: &str,
    event: &WindowEvent,
    min: (u32, u32),
    hide_on_close: impl Fn(&W) -> bool,
) {
    place_pending(window, pending, label, event, min);
    if let WindowEvent::CloseRequested { api, .. } = event
        && hide_on_close(window)
    {
        api.prevent_close();
        window.conceal();
    }
}

/// Places a pending window each time the display list or its scale factor
/// changes, until the user moves or resizes it. A frame that fits proves
/// nothing: positions are relative to the main display, in each screen's own
/// scale.
fn place_pending(
    window: &impl Placeable,
    pending: &Pending,
    label: &str,
    event: &WindowEvent,
    min: (u32, u32),
) {
    let waiting = pending.lock().get(label).cloned();
    let Some(waiting) = waiting else {
        return;
    };
    let Some(displays) = window.displays().filter(|d| !d.is_empty()) else {
        return;
    };
    if !matches!(event, WindowEvent::ScaleFactorChanged { .. })
        && let Some(placed) = waiting.placed.filter(|p| p.displays == displays)
    {
        let moved = matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_))
            && placed.landed.is_some_and(|landed| {
                window
                    .frame()
                    .is_some_and(|now| now != placed.target && now != landed)
            });
        if moved {
            pending.lock().remove(label);
        }
        return;
    }
    let target = fit(waiting.frame, &displays, min);
    // Recorded before placing: the events placing raises must not place again.
    if let Some(waiting) = pending.lock().get_mut(label) {
        waiting.placed = Some(Placed {
            displays,
            target,
            landed: None,
        });
    }
    if !window.filled() {
        window.place(target);
        // Converted at the factor the window had: again, from where it landed.
        if window.frame() != Some(target) {
            window.place(target);
        }
    }
    let landed = window.frame();
    if let Some(placed) = pending
        .lock()
        .get_mut(label)
        .and_then(|w| w.placed.as_mut())
    {
        placed.landed = landed;
    }
}

/// At exit, puts each pending window's saved entry back over what window-state
/// has just written.
fn keep_remembered<R: Runtime>(app: &AppHandle<R>, event: &RunEvent) {
    if !matches!(event, RunEvent::Exit) {
        return;
    }
    let Some(pending) = app.try_state::<Pending>() else {
        return;
    };
    let entries: Vec<(String, Value)> = pending
        .lock()
        .iter()
        .map(|(label, waiting)| (label.clone(), waiting.entry.clone()))
        .collect();
    if entries.is_empty() {
        return;
    }
    if let Err(e) = write_entries(app, entries) {
        tracing::error!("saved window state not kept: {e}");
    }
}

fn write_entries<R: Runtime>(
    app: &AppHandle<R>,
    entries: Vec<(String, Value)>,
) -> Result<(), Box<dyn Error>> {
    let path = app.path().app_config_dir()?.join(DEFAULT_FILENAME);
    let mut states: serde_json::Map<String, Value> =
        serde_json::from_slice(&std::fs::read(&path)?)?;
    states.extend(entries);
    std::fs::write(path, serde_json::to_vec_pretty(&states)?)?;
    Ok(())
}

/// This window's entry as the window-state plugin last saved it.
fn saved_entry<R: Runtime>(app: &AppHandle<R>, label: &str) -> Option<Waiting> {
    let path = app.path().app_config_dir().ok()?.join(DEFAULT_FILENAME);
    parse_saved_entry(&std::fs::read(path).ok()?, label)
}

/// A maximised window's own position is in `prev_x`/`prev_y`, as the plugin
/// reads it.
fn parse_saved_entry(file: &[u8], label: &str) -> Option<Waiting> {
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
    Some(Waiting {
        frame: Rect::new(origin(x)?, origin(y)?, extent("width")?, extent("height")?),
        entry: state.clone(),
        placed: None,
    })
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
    use std::cell::{Cell, RefCell};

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

    /// A display: its physical rectangle and scale factor.
    type Screen = (Rect, i64);

    fn scaled(r: Rect, times: i64, over: i64) -> Rect {
        let s = |n: i64| n * times / over;
        Rect {
            left: s(r.left),
            top: s(r.top),
            right: s(r.right),
            bottom: s(r.bottom),
        }
    }

    fn at_1x(displays: &[Rect]) -> Vec<Screen> {
        displays.iter().map(|&d| (d, 1)).collect()
    }

    /// A window on a desk whose displays the test sets, converting as tao does
    /// on macOS: a placement at the window's factor, then read at the factor of
    /// the display it lands on. `top` is the least `y` the OS allows.
    struct Fake {
        displays: RefCell<Vec<Screen>>,
        /// In logical pixels.
        logical: Cell<Rect>,
        scale: Cell<i64>,
        filled: Cell<bool>,
        top: i64,
    }

    impl Fake {
        fn new(frame: Rect, top: i64) -> Self {
            Fake {
                displays: RefCell::default(),
                logical: Cell::new(frame),
                scale: Cell::new(1),
                filled: Cell::new(false),
                top,
            }
        }

        fn land(&self) {
            let at = self.logical.get();
            let under = self.displays.borrow().iter().find_map(|&(d, factor)| {
                let d = scaled(d, 1, factor);
                (d.left <= at.left && at.left < d.right && d.top <= at.top && at.top < d.bottom)
                    .then_some(factor)
            });
            if let Some(factor) = under {
                self.scale.set(factor);
            }
        }
    }

    impl Placeable for Fake {
        fn displays(&self) -> Option<Vec<Rect>> {
            Some(self.displays.borrow().iter().map(|&(d, _)| d).collect())
        }
        fn frame(&self) -> Option<Rect> {
            Some(scaled(self.logical.get(), self.scale.get(), 1))
        }
        fn filled(&self) -> bool {
            self.filled.get()
        }
        fn place(&self, target: Rect) {
            let to = scaled(target, 1, self.scale.get());
            let drop = (self.top - to.top).max(0);
            self.logical.set(Rect {
                top: to.top + drop,
                bottom: to.bottom + drop,
                ..to
            });
            self.land();
        }
        fn conceal(&self) {}
    }

    /// Saved on a 1x external that is the main display.
    const STATES: &str = r#"{
        "main": {"x": 100, "y": 100, "width": 1200, "height": 800,
                 "prev_x": 7, "prev_y": 8, "maximized": false,
                 "visible": true, "decorated": true, "fullscreen": false},
        "other": {"x": 11, "y": 12, "width": 900, "height": 700,
                  "prev_x": 0, "prev_y": 0, "maximized": false,
                  "visible": true, "decorated": true, "fullscreen": false}
    }"#;

    /// Saved on an external to the right of the panel.
    const BESIDE: &str = r#"{"main": {"x": 2200, "y": 200, "width": 1200, "height": 800}}"#;

    /// A window started with every display asleep over the state `file`.
    fn asleep_in(pending: &Pending, file: &str, top: i64) -> Fake {
        let window = Fake::new(r(0, 0, 800, 600), top);
        let saved = parse_saved_entry(file.as_bytes(), "main");
        start(&window, pending, "main", saved, MIN);
        window
    }

    fn asleep(file: &str, top: i64) -> (Fake, Pending) {
        let pending = Pending::default();
        (asleep_in(&pending, file, top), pending)
    }

    fn raise(window: &Fake, pending: &Pending, event: WindowEvent) {
        on_event(window, pending, "main", &event, MIN, |_| true);
    }

    fn moved() -> WindowEvent {
        WindowEvent::Moved(PhysicalPosition::new(0, 0))
    }

    fn resized() -> WindowEvent {
        WindowEvent::Resized(PhysicalSize::new(0, 0))
    }

    fn wake(window: &Fake, pending: &Pending, displays: &[Screen]) {
        window.displays.replace(displays.to_vec());
        window.land();
        raise(window, pending, WindowEvent::Focused(true));
    }

    fn waits(pending: &Pending) -> bool {
        pending.lock().contains_key("main")
    }

    /// The panel wakes first, alone, so the frame saved on the external lies
    /// inside it; then the external wakes as main, the window still on the panel.
    fn panel_then_main_external(window: &Fake, pending: &Pending) {
        let saved = r(100, 100, 1200, 800);
        wake(window, pending, &[(r(0, 0, 3024, 1964), 2)]);
        assert_eq!(window.frame(), Some(saved));
        raise(window, pending, moved());
        raise(window, pending, resized());
        assert!(waits(pending));

        window.logical.set(r(2610, 50, 600, 400));
        let external = (r(0, 0, 2560, 1440), 1);
        wake(window, pending, &[external, (r(5120, 0, 3024, 1964), 2)]);
        assert_eq!(window.frame(), Some(saved));
        raise(window, pending, moved());
        raise(window, pending, resized());
        assert!(waits(pending));
    }

    #[test]
    fn a_frame_that_fits_the_panel_is_still_remembered_for_the_main_external() {
        let (window, pending) = asleep(STATES, 0);
        panel_then_main_external(&window, &pending);
    }

    #[test]
    fn the_panel_waking_before_the_external_does_not_lose_the_external() {
        let saved = r(2200, 200, 1200, 800);
        let (window, pending) = asleep(BESIDE, 0);
        assert_eq!(window.frame(), Some(saved));
        raise(&window, &pending, WindowEvent::Focused(true));
        assert!(waits(&pending));

        wake(&window, &pending, &at_1x(&both()[..1]));
        assert_eq!(window.frame(), Some(r(720, 200, 1200, 800)));
        raise(&window, &pending, moved());
        raise(&window, &pending, resized());
        assert!(waits(&pending));

        window.displays.replace(at_1x(&both()));
        raise(&window, &pending, moved());
        assert_eq!(window.frame(), Some(saved));
        assert!(waits(&pending));
    }

    #[test]
    fn a_frame_the_os_adjusts_is_not_taken_for_the_users_move() {
        let (window, pending) = asleep(BESIDE, 300);
        wake(&window, &pending, &at_1x(&both()[..1]));
        assert_eq!(window.frame(), Some(r(720, 300, 1200, 800)));
        raise(&window, &pending, moved());
        assert!(waits(&pending));
    }

    #[test]
    fn a_window_the_user_moves_while_it_waits_stays_where_they_put_it() {
        for event in [moved(), resized()] {
            let (window, pending) = asleep(BESIDE, 0);
            wake(&window, &pending, &at_1x(&both()[..1]));
            let put = r(40, 40, 900, 700);
            window.logical.set(put);
            raise(&window, &pending, WindowEvent::Focused(true));
            assert!(waits(&pending));
            raise(&window, &pending, event);
            assert!(!waits(&pending));
            wake(&window, &pending, &at_1x(&both()));
            assert_eq!(window.frame(), Some(put));
        }
    }

    #[test]
    fn a_maximised_window_is_not_placed_and_restoring_it_ends_the_wait() {
        let (window, pending) = asleep(BESIDE, 0);
        window.filled.set(true);
        let full = r(0, 0, 1920, 1080);
        window.logical.set(full);
        wake(&window, &pending, &at_1x(&both()));
        raise(&window, &pending, resized());
        assert_eq!(window.frame(), Some(full));
        assert!(waits(&pending));

        window.filled.set(false);
        window.logical.set(r(10, 10, 900, 700));
        raise(&window, &pending, resized());
        assert!(!waits(&pending));
    }

    #[test]
    fn maximising_a_placed_window_ends_the_wait() {
        let (window, pending) = asleep(BESIDE, 0);
        wake(&window, &pending, &at_1x(&both()));
        window.filled.set(true);
        window.logical.set(r(1920, 0, 2560, 1440));
        raise(&window, &pending, resized());
        assert!(!waits(&pending));
    }

    #[test]
    fn an_awake_start_fits_the_restored_frame_and_waits_for_nothing() {
        let window = Fake::new(r(100, 100, 1200, 800), 0);
        window.displays.replace(at_1x(&both()));
        let pending = Pending::default();
        start(&window, &pending, "main", None, MIN);
        assert_eq!(window.frame(), Some(r(100, 100, 1200, 800)));
        window.logical.set(r(-50, -50, 800, 600));
        start(&window, &pending, "main", None, MIN);
        assert_eq!(window.frame(), Some(r(0, 0, 800, 600)));
        assert!(!waits(&pending));
    }

    /// Starts an app over [`STATES`] with the real window-state plugin, runs
    /// `meanwhile`, closes its window, and returns the file left at exit.
    fn after_exit(meanwhile: impl FnOnce(&AppHandle<tauri::test::MockRuntime>)) -> Value {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(DEFAULT_FILENAME), STATES).unwrap();
        let mut context = tauri::test::mock_context(tauri::test::noop_assets());
        context.config_mut().identifier = dir.path().to_str().unwrap().into();
        let app = tauri::test::mock_builder()
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .with_state_flags(STATE_FLAGS)
                    .build(),
            )
            .plugin(shell())
            .build(context)
            .unwrap();
        // Before anything can write: the config directory is the temporary one.
        assert_eq!(app.path().app_config_dir().unwrap(), dir.path());
        tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        setup(app.handle(), "main", false, MIN);
        meanwhile(app.handle());
        app.run(|app, event| {
            if let RunEvent::Ready = event {
                app.get_webview_window("main").unwrap().close().unwrap();
            }
        });
        serde_json::from_slice(&std::fs::read(dir.path().join(DEFAULT_FILENAME)).unwrap()).unwrap()
    }

    #[test]
    fn exit_keeps_the_entry_of_a_window_the_user_never_moved() {
        let before: Value = serde_json::from_str(STATES).unwrap();
        let after = after_exit(|app| {
            let pending = app.state::<Pending>();
            let window = asleep_in(&pending, STATES, 0);
            panel_then_main_external(&window, &pending);
        });
        assert_eq!(after, before);
    }

    #[test]
    fn exit_saves_a_window_the_user_moved_as_window_state_does() {
        let after = after_exit(|app| {
            let pending = app.state::<Pending>();
            let window = asleep_in(&pending, STATES, 0);
            panel_then_main_external(&window, &pending);
            window.logical.set(r(40, 40, 900, 700));
            raise(&window, &pending, moved());
        });
        assert_eq!(after["main"]["x"], 0);
        assert_eq!(after["main"]["y"], 0);
    }

    const SAVED: &[u8] = br#"{
        "main": {"x": -1200, "y": 40, "width": 900, "height": 700,
                 "prev_x": 5, "prev_y": 6, "maximized": false},
        "big": {"x": 0, "y": 0, "width": 900, "height": 700,
                "prev_x": 30, "prev_y": 40, "maximized": true},
        "new": {"x": 0, "y": 0, "width": 0, "height": 0,
                "prev_x": 0, "prev_y": 0, "maximized": false}
    }"#;

    fn saved_frame(label: &str) -> Option<Rect> {
        parse_saved_entry(SAVED, label).map(|w| w.frame)
    }

    #[test]
    fn a_saved_frame_is_read_by_label() {
        assert_eq!(saved_frame("main"), Some(r(-1200, 40, 900, 700)));
    }

    #[test]
    fn a_maximised_window_is_saved_at_its_previous_position() {
        assert_eq!(saved_frame("big"), Some(r(30, 40, 900, 700)));
    }

    #[test]
    fn a_missing_empty_or_unreadable_entry_saves_nothing() {
        assert_eq!(saved_frame("other"), None);
        assert_eq!(saved_frame("new"), None);
        assert!(parse_saved_entry(b"not json", "main").is_none());
        assert!(parse_saved_entry(br#"{"main": {"x": "1"}}"#, "main").is_none());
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

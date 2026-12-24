//! A small Mac app around `desktop-shell`. Each of its own menu items prints
//! `menu: <id>`, and quitting prints `exit`, for a driver to assert; on macOS
//! the line `tray` on stdin opens the tray's menu.

use desktop_shell::{dock, guard_tray, menus, settings, traffic_lights, window};
use tauri::menu::{CheckMenuItem, IsMenuItem, MenuEvent, MenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent, Wry};

const MIN: (u32, u32) = (520, 400);
const TRAY: &str = "tray";

fn item(app: &AppHandle, id: &str, text: &str, key: Option<&str>) -> tauri::Result<MenuItem<Wry>> {
    MenuItem::with_id(app, id, text, true, key)
}

fn menu_bar(app: &AppHandle) -> tauri::Result<()> {
    let open = item(app, "open-notes", "Open Notes…", Some("CmdOrCtrl+O"))?;
    let details = CheckMenuItem::with_id(
        app,
        "show-details",
        "Show Details",
        true,
        false,
        None::<&str>,
    )?;
    let play = item(app, "play", "Play", None)?;
    let controls = Submenu::with_items(app, "Controls", true, &[&play])?;
    let website = item(app, "website", "Mac Example Website", None)?;
    menus::bar(
        app,
        &menus::Bar {
            file: &[&open],
            view: &[&details],
            menus: &[&controls],
            help: &[&website],
            ..Default::default()
        },
    )
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let status = MenuItem::with_id(app, "status", "Ready", false, None::<&str>)?;
    let start = item(app, "start", "Start", None)?;
    let words = item(app, "words-tab", "Words Tab", None)?;
    let main = item(app, "show-main", "Mac Example", None)?;
    let notes = item(app, "show-notes", "Notes", None)?;
    let own: [&dyn IsMenuItem<Wry>; 3] = [&status, &start, &words];
    let menu = menus::tray(app, &own, &[&main, &notes])?;
    let builder = TrayIconBuilder::with_id(TRAY).menu(&menu);
    match app.default_window_icon() {
        Some(icon) => builder.icon(icon.clone()),
        None => builder,
    }
    .build(app)?;
    Ok(())
}

/// The driver's way in: the menu otherwise opens only on a real mouse-down.
#[cfg(target_os = "macos")]
fn tray_on_stdin(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        for line in std::io::stdin().lines().map_while(Result::ok) {
            if line == "tray"
                && let Some(tray) = app.tray_by_id(TRAY)
                // Returns once the menu closes.
                && let Err(e) = tray.with_inner_tray_icon(|t| t.show_menu())
            {
                eprintln!("tray menu not shown: {e}");
            }
        }
    });
}

fn on_menu(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    match id {
        "open-notes" | "show-notes" => window::show(app, "notes"),
        "show-main" => window::show(app, "main"),
        "words-tab" => settings::open(app, Some("words")),
        "show-details" | "play" | "website" | "start" => {}
        // The kit's own.
        _ => return,
    }
    println!("menu: {id}");
}

fn main() -> tauri::Result<()> {
    window::plugins(tauri::Builder::default(), "main")
        .on_menu_event(on_menu)
        .setup(|app| {
            let app = app.handle();
            if let Some(window) = app.get_webview_window("main") {
                traffic_lights::setup(&window);
            }
            window::setup(app, "main", false, MIN);
            window::setup(app, "notes", false, MIN);
            menu_bar(app)?;
            guard_tray(|| tray(app));
            #[cfg(target_os = "macos")]
            tray_on_stdin(app);
            dock::show(
                app,
                std::env::var_os("MAC_EXAMPLE_DOCK").is_none_or(|v| v != "0"),
            );
            Ok(())
        })
        .build(tauri::generate_context!())?
        .run(|app, event| {
            window::on_run_event(app, "main", &event);
            if let RunEvent::Exit = event {
                println!("exit");
            }
        });
    Ok(())
}

//! The macOS menu bar and the tray menu every household app has, with the
//! app's own items slotted in. The app handles its own items in its
//! `on_menu_event`; the kit handles "Settings…" and the tray's "Quit", once
//! [`window::plugins`](crate::window::plugins) is registered.
//!
//! ```ignore
//! let open = MenuItem::with_id(app, "open", "Open…", true, Some("CmdOrCtrl+O"))?;
//! menus::bar(app.handle(), &menus::Bar { file: &[&open], ..Default::default() })?;
//! let menu = menus::tray(app, &[&start], &[&main])?;
//! TrayIconBuilder::new().menu(&menu).build(app)?;
//! ```

use tauri::menu::{IsMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem};
use tauri::{AppHandle, Manager, Runtime};

pub(crate) const SETTINGS_ID: &str = "desktop-shell.settings";
pub(crate) const QUIT_ID: &str = "desktop-shell.quit";

/// The app's own items in the menu bar.
pub struct Bar<'a, R: Runtime> {
    /// Above "Close Window" in File.
    pub file: &'a [&'a dyn IsMenuItem<R>],
    /// Below "Select All" in Edit.
    pub edit: &'a [&'a dyn IsMenuItem<R>],
    /// Above "Enter Full Screen" in View.
    pub view: &'a [&'a dyn IsMenuItem<R>],
    /// Whole submenus, between View and Window.
    pub menus: &'a [&'a dyn IsMenuItem<R>],
    /// The Help menu.
    pub help: &'a [&'a dyn IsMenuItem<R>],
}

impl<R: Runtime> Default for Bar<'_, R> {
    fn default() -> Self {
        Bar {
            file: &[],
            edit: &[],
            view: &[],
            menus: &[],
            help: &[],
        }
    }
}

/// Sets the macOS menu bar. A no-op elsewhere, where a window gets no menu bar.
pub fn bar<R: Runtime>(app: &AppHandle<R>, own: &Bar<'_, R>) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    app.set_menu(mac_bar(app, own)?)?;

    #[cfg(not(target_os = "macos"))]
    let _ = (app, own.file, own.edit, own.view, own.menus, own.help);

    Ok(())
}

/// The tray menu: the app's `own` items, its `windows`, "Settings…" and "Quit".
pub fn tray<R: Runtime, M: Manager<R>>(
    app: &M,
    own: &[&dyn IsMenuItem<R>],
    windows: &[&dyn IsMenuItem<R>],
) -> tauri::Result<Menu<R>> {
    let settings = settings_item(app)?;
    let quit = MenuItem::with_id(
        app,
        QUIT_ID,
        format!("Quit {}", app_name(app)),
        true,
        Some("CmdOrCtrl+Q"),
    )?;
    let items = grouped(app, &[own, windows, &[&settings], &[&quit]])?;
    Menu::with_items(app, &refs(&items))
}

#[cfg(target_os = "macos")]
fn mac_bar<R: Runtime>(app: &AppHandle<R>, own: &Bar<'_, R>) -> tauri::Result<Menu<R>> {
    use tauri::menu::{AboutMetadata, HELP_SUBMENU_ID, Submenu, WINDOW_SUBMENU_ID};

    let name = app_name(app);
    let config = app.config();
    let about = AboutMetadata {
        name: Some(app.package_info().name.clone()),
        version: Some(app.package_info().version.to_string()),
        copyright: config.bundle.copyright.clone(),
        authors: config.bundle.publisher.clone().map(|p| vec![p]),
        ..Default::default()
    };

    let application = grouped(
        app,
        &[
            &[&PredefinedMenuItem::about(
                app,
                Some(&format!("About {name}")),
                Some(about),
            )?],
            &[&settings_item(app)?],
            &[&PredefinedMenuItem::services(app, None)?],
            &[
                &PredefinedMenuItem::hide(app, Some(&format!("Hide {name}")))?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::show_all(app, None)?,
            ],
            &[&PredefinedMenuItem::quit(
                app,
                Some(&format!("Quit {name}")),
            )?],
        ],
    )?;
    let file = grouped(
        app,
        &[own.file, &[&PredefinedMenuItem::close_window(app, None)?]],
    )?;
    let edit = grouped(
        app,
        &[
            &[
                &PredefinedMenuItem::undo(app, None)?,
                &PredefinedMenuItem::redo(app, None)?,
            ],
            &[
                &PredefinedMenuItem::cut(app, None)?,
                &PredefinedMenuItem::copy(app, None)?,
                &PredefinedMenuItem::paste(app, None)?,
                &PredefinedMenuItem::select_all(app, None)?,
            ],
            own.edit,
        ],
    )?;
    let view = grouped(
        app,
        &[
            own.view,
            &[&PredefinedMenuItem::fullscreen(
                app,
                Some("Enter Full Screen"),
            )?],
        ],
    )?;
    let window = grouped(
        app,
        &[
            &[
                &PredefinedMenuItem::minimize(app, Some("Minimise"))?,
                &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
            ],
            &[&PredefinedMenuItem::bring_all_to_front(app, None)?],
        ],
    )?;

    let application = Submenu::with_items(app, &name, true, &refs(&application))?;
    let file = Submenu::with_items(app, "File", true, &refs(&file))?;
    let edit = Submenu::with_items(app, "Edit", true, &refs(&edit))?;
    let view = Submenu::with_items(app, "View", true, &refs(&view))?;
    let window =
        Submenu::with_id_and_items(app, WINDOW_SUBMENU_ID, "Window", true, &refs(&window))?;
    let help = Submenu::with_id_and_items(app, HELP_SUBMENU_ID, "Help", true, own.help)?;

    let mut top: Vec<&dyn IsMenuItem<R>> = vec![&application, &file, &edit, &view];
    top.extend_from_slice(own.menus);
    top.extend([&window as &dyn IsMenuItem<R>, &help]);
    Menu::with_items(app, &top)
}

/// The package name as menu text, where a lone `&` would be a mnemonic.
fn app_name<R: Runtime, M: Manager<R>>(app: &M) -> String {
    app.package_info().name.replace('&', "&&")
}

fn settings_item<R: Runtime, M: Manager<R>>(app: &M) -> tauri::Result<MenuItem<R>> {
    MenuItem::with_id(app, SETTINGS_ID, "Settings…", true, Some("CmdOrCtrl+,"))
}

/// The non-empty groups with a separator between each.
fn grouped<R: Runtime, M: Manager<R>>(
    app: &M,
    groups: &[&[&dyn IsMenuItem<R>]],
) -> tauri::Result<Vec<MenuItemKind<R>>> {
    let mut items = Vec::new();
    for group in groups.iter().filter(|g| !g.is_empty()) {
        if !items.is_empty() {
            items.push(PredefinedMenuItem::separator(app)?.kind());
        }
        items.extend(group.iter().map(|item| item.kind()));
    }
    Ok(items)
}

fn refs<R: Runtime>(items: &[MenuItemKind<R>]) -> Vec<&dyn IsMenuItem<R>> {
    items.iter().map(|i| i as &dyn IsMenuItem<R>).collect()
}

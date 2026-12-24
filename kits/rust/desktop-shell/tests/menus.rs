//! The real menus, built on the main thread as AppKit requires (no harness).
//! `plugins_with` stays out: a second instance of it exits the process.

#[cfg(target_os = "macos")]
fn main() {
    mac::run();
}

#[cfg(not(target_os = "macos"))]
fn main() {
    println!("menus: skipped, macOS only");
}

#[cfg(target_os = "macos")]
mod mac {
    use desktop_shell::menus::{Bar, bar, tray};
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2_foundation::NSString;
    use tauri::menu::{MenuItem, MenuItemKind, Submenu};
    use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};

    type Item = MenuItemKind<MockRuntime>;

    const SHIFT: usize = 1 << 17;
    const OPTION: usize = 1 << 19;
    const COMMAND: usize = 1 << 20;

    /// A separator reads as "-".
    fn title(item: &Item) -> String {
        let text = match item {
            MenuItemKind::MenuItem(i) => i.text(),
            MenuItemKind::Submenu(i) => i.text(),
            MenuItemKind::Predefined(i) => i.text(),
            MenuItemKind::Check(i) => i.text(),
            MenuItemKind::Icon(i) => i.text(),
        }
        .unwrap();
        if text.is_empty() { "-".into() } else { text }
    }

    fn titles(items: &[Item]) -> Vec<String> {
        items.iter().map(title).collect()
    }

    /// The bar as its menus' titles and each one's items.
    fn shape(app: &tauri::App<MockRuntime>) -> Vec<(String, Vec<String>)> {
        app.menu()
            .unwrap()
            .items()
            .unwrap()
            .iter()
            .map(|item| {
                let menu = item.as_submenu().unwrap();
                (title(item), titles(&menu.items().unwrap()))
            })
            .collect()
    }

    fn expected(menus: &[(&str, &[&str])]) -> Vec<(String, Vec<String>)> {
        menus
            .iter()
            .map(|(t, items)| (t.to_string(), items.iter().map(|i| i.to_string()).collect()))
            .collect()
    }

    /// Every item of NSApp's main menu that has a key equivalent.
    fn key_equivalents() -> Vec<(String, String, usize)> {
        unsafe fn walk(menu: *mut AnyObject, found: &mut Vec<(String, String, usize)>) {
            unsafe {
                let count: isize = msg_send![menu, numberOfItems];
                for index in 0..count {
                    let item: *mut AnyObject = msg_send![menu, itemAtIndex: index];
                    let title: *const NSString = msg_send![item, title];
                    let key: *const NSString = msg_send![item, keyEquivalent];
                    let mask: usize = msg_send![item, keyEquivalentModifierMask];
                    let key = (*key).to_string();
                    if !key.is_empty() {
                        found.push(((*title).to_string(), key, mask));
                    }
                    let submenu: *mut AnyObject = msg_send![item, submenu];
                    if !submenu.is_null() {
                        walk(submenu, found);
                    }
                }
            }
        }

        let class = AnyClass::get(c"NSApplication").unwrap();
        let mut found = Vec::new();
        unsafe {
            let app: *mut AnyObject = msg_send![class, sharedApplication];
            let menu: *mut AnyObject = msg_send![app, mainMenu];
            assert!(!menu.is_null(), "NSApp has no main menu");
            walk(menu, &mut found);
        }
        found
    }

    pub fn run() {
        let app = mock_builder().build(mock_context(noop_assets())).unwrap();
        let name = app.package_info().name.clone();
        let about = format!("About {name}");
        let hide = format!("Hide {name}");
        let quit = format!("Quit {name}");

        let application: &[&str] = &[
            &about,
            "-",
            "Settings…",
            "-",
            "Services",
            "-",
            &hide,
            "Hide Others",
            "Show All",
            "-",
            &quit,
        ];
        let edit: &[&str] = &["Undo", "Redo", "-", "Cut", "Copy", "Paste", "Select All"];
        let window: &[&str] = &["Minimise", "Zoom", "-", "Bring All to Front"];

        bar(app.handle(), &Bar::default()).unwrap();
        assert_eq!(
            shape(&app),
            expected(&[
                (&name, application),
                ("File", &["Close Window"]),
                ("Edit", edit),
                ("View", &["Enter Full Screen"]),
                ("Window", window),
                ("Help", &[]),
            ])
        );

        let item = |text: &str| MenuItem::new(&app, text, true, None::<&str>).unwrap();
        let (open, find, details, play, site) = (
            item("Open…"),
            item("Find"),
            item("Details"),
            item("Play"),
            item("Website"),
        );
        let controls = Submenu::with_items(&app, "Controls", true, &[&play]).unwrap();
        bar(
            app.handle(),
            &Bar {
                file: &[&open],
                edit: &[&find],
                view: &[&details],
                menus: &[&controls],
                help: &[&site],
            },
        )
        .unwrap();
        let edit_filled: Vec<&str> = edit.iter().copied().chain(["-", "Find"]).collect();
        assert_eq!(
            shape(&app),
            expected(&[
                (&name, application),
                ("File", &["Open…", "-", "Close Window"]),
                ("Edit", &edit_filled),
                ("View", &["Details", "-", "Enter Full Screen"]),
                ("Controls", &["Play"]),
                ("Window", window),
                ("Help", &["Website"]),
            ])
        );

        let keys = key_equivalents();
        for (title, key, mask) in [
            ("Settings…", ",", COMMAND),
            ("Close Window", "w", COMMAND),
            (quit.as_str(), "q", COMMAND),
            ("Undo", "z", COMMAND),
            ("Redo", "z", COMMAND | SHIFT),
            ("Cut", "x", COMMAND),
            ("Copy", "c", COMMAND),
            ("Paste", "v", COMMAND),
            ("Select All", "a", COMMAND),
            (hide.as_str(), "h", COMMAND),
            ("Hide Others", "h", COMMAND | OPTION),
            ("Minimise", "m", COMMAND),
        ] {
            assert!(
                keys.iter().any(|(t, k, m)| t == title
                    && k.eq_ignore_ascii_case(key)
                    // AppKit may spell Shift as a capital instead of a mask bit.
                    && (*m == mask || (mask & SHIFT != 0 && *m == mask & !SHIFT && k == "Z"))),
                "{title} {key} {mask:#x} not in {keys:?}"
            );
        }

        let start = item("Start");
        let main = item("Main");
        let settings_quit = ["Settings…", "-", quit.as_str()];
        for (own, windows, head) in [
            (vec![], vec![], vec![]),
            (vec![&start], vec![], vec!["Start", "-"]),
            (vec![], vec![&main], vec!["Main", "-"]),
            (vec![&start], vec![&main], vec!["Start", "-", "Main", "-"]),
        ] {
            let own: Vec<_> = own.into_iter().map(|i| i as _).collect();
            let windows: Vec<_> = windows.into_iter().map(|i| i as _).collect();
            let menu = tray(&app, &own, &windows).unwrap();
            let want: Vec<&str> = head.into_iter().chain(settings_quit).collect();
            assert_eq!(titles(&menu.items().unwrap()), want);
        }
        println!("menus: ok");
    }
}

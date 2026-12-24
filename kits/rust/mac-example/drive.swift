// Drives Mac Example through the accessibility API and reports each check.
//
//   swiftc -o drive drive.swift
//   ./drive "<path>/Mac Example.app" <shots dir or -> [section...]
//
// Sections: bar actions editing settings shots relaunch tray dock (default: all).
// Exit 0 passed, 1 a check failed, 2 usage, 3 a person touched the Mac.
// Needs Accessibility (and Screen Recording for shots) and an unlocked screen.
// Keys go only to the launched process, and only while its own window has focus.
// The tray opens by `tray` on the app's stdin: its menu answers only a real mouse-down.

import AppKit
import ApplicationServices

// MARK: - Reporting and waiting

var failures = 0
var passes = 0
var launched: [App] = []
let started = Date()
let hostedRunner = ProcessInfo.processInfo.environment["GITHUB_ACTIONS"] != nil

/// Events posted to a process do not count: only the hardware resets this.
func yieldToAPerson() {
    // A hosted runner has nobody at it, and its virtual input resets the clock.
    if hostedRunner { return }
    let any = CGEventType(rawValue: ~0) ?? .null
    if CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: any) + 1 < -started.timeIntervalSinceNow {
        print("STOP someone touched the Mac")
        finish(3)
    }
}

@discardableResult
func check(_ name: String, _ ok: Bool, _ observed: @autoclosure () -> String = "") -> Bool {
    if !ok { yieldToAPerson() }
    let seen = observed()
    print("\(ok ? "ok  " : "FAIL") \(name)\(seen.isEmpty ? "" : " [\(seen)]")")
    if ok { passes += 1 } else { failures += 1 }
    return ok
}

func pause(_ seconds: Double) {
    let end = Date(timeIntervalSinceNow: seconds)
    while Date() < end {
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.01))
        usleep(10_000)
    }
}

@discardableResult
func until(_ timeout: Double = 5, _ condition: () -> Bool) -> Bool {
    let end = Date(timeIntervalSinceNow: timeout)
    repeat {
        if condition() { return true }
        pause(0.04)
    } while Date() < end
    return condition()
}

// MARK: - Accessibility

struct El: Equatable {
    let ax: AXUIElement
    static func == (a: El, b: El) -> Bool { CFEqual(a.ax, b.ax) }

    func raw(_ name: String) -> CFTypeRef? {
        var value: CFTypeRef?
        return AXUIElementCopyAttributeValue(ax, name as CFString, &value) == .success ? value : nil
    }
    func el(_ name: String) -> El? {
        guard let v = raw(name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return El(ax: v as! AXUIElement)
    }
    func list(_ name: String) -> [El] { (raw(name) as? [AXUIElement] ?? []).map { El(ax: $0) } }
    func string(_ name: String) -> String { raw(name) as? String ?? "" }
    func flag(_ name: String) -> Bool { raw(name) as? Bool ?? false }

    var role: String { string(kAXRoleAttribute) }
    var title: String { string(kAXTitleAttribute) }
    var label: String { title.isEmpty ? string(kAXDescriptionAttribute) : title }
    var value: String { string(kAXValueAttribute) }
    var enabled: Bool { flag(kAXEnabledAttribute) }
    var focused: Bool { flag(kAXFocusedAttribute) }
    var children: [El] { list(kAXChildrenAttribute) }

    var frame: CGRect {
        var origin = CGPoint.zero
        var size = CGSize.zero
        if let p = raw(kAXPositionAttribute) { AXValueGetValue(p as! AXValue, .cgPoint, &origin) }
        if let s = raw(kAXSizeAttribute) { AXValueGetValue(s as! AXValue, .cgSize, &size) }
        return CGRect(origin: origin, size: size)
    }

    @discardableResult
    func perform(_ action: String = kAXPressAction) -> Bool {
        AXUIElementPerformAction(ax, action as CFString) == .success
    }
    func set(_ name: String, _ value: CFTypeRef) { AXUIElementSetAttributeValue(ax, name as CFString, value) }
    func focus() { set(kAXFocusedAttribute, kCFBooleanTrue) }
    func move(to frame: CGRect) {
        var origin = frame.origin
        var size = frame.size
        if let v = AXValueCreate(.cgSize, &size) { set(kAXSizeAttribute, v) }
        if let v = AXValueCreate(.cgPoint, &origin) { set(kAXPositionAttribute, v) }
    }

    /// Breadth first, self excluded.
    func all(_ matches: (El) -> Bool) -> [El] {
        var queue = children
        var next = 0
        while next < queue.count && next < 3000 {
            queue.append(contentsOf: queue[next].children)
            next += 1
        }
        return queue.filter(matches)
    }
    func first(_ matches: (El) -> Bool) -> El? { all(matches).first }
}

// MARK: - Arguments

let sectionNames = ["bar", "actions", "editing", "settings", "shots", "relaunch", "tray", "dock"]
let arguments = Array(CommandLine.arguments.dropFirst())
let wanted = arguments.count > 2 ? Array(arguments.dropFirst(2)) : sectionNames
guard arguments.count >= 2, wanted.allSatisfy(sectionNames.contains), let bundle = Bundle(path: arguments[0]),
      let binary = bundle.executableURL
else {
    print("usage: drive <Mac Example.app> <shots dir or -> [\(sectionNames.joined(separator: " | "))]...")
    exit(2)
}
let shots: URL? = arguments[1] == "-" ? nil : URL(fileURLWithPath: arguments[1], isDirectory: true)
if let shots { try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true) }

let appName = "Mac Example"
let settingsTitle = "\(appName) Settings"
let menuNames = [appName, "File", "Edit", "View", "Controls", "Window", "Help"]
let tabNames = ["General", "Shortcuts", "Words", "Advanced"]

// MARK: - Pasteboard, kept and put back

var savedPasteboard: [NSPasteboardItem]?

func savePasteboard() {
    savedPasteboard = (NSPasteboard.general.pasteboardItems ?? []).map { item in
        let copy = NSPasteboardItem()
        for type in item.types {
            if let data = item.data(forType: type) { copy.setData(data, forType: type) }
        }
        return copy
    }
}
func restorePasteboard() {
    guard let items = savedPasteboard else { return }
    savedPasteboard = nil
    NSPasteboard.general.clearContents()
    if !items.isEmpty { NSPasteboard.general.writeObjects(items) }
}
func setPasteboard(_ text: String) {
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(text, forType: .string)
}
func pasteboard() -> String { NSPasteboard.general.string(forType: .string) ?? "" }

// MARK: - The app under test

/// Front to back.
struct Shown {
    let id: CGWindowID
    let layer: Int
    let bounds: CGRect
}

final class App {
    let process = Process()
    private let lock = NSLock()
    private var output = ""
    private let input = Pipe()
    let ax: El

    init(_ binary: URL, dock: Bool) {
        process.executableURL = binary
        var environment = ProcessInfo.processInfo.environment
        environment["MAC_EXAMPLE_DOCK"] = dock ? "1" : "0"
        process.environment = environment
        let pipe = Pipe()
        process.standardInput = input
        process.standardOutput = pipe
        process.standardError = FileHandle.nullDevice
        do { try process.run() } catch {
            print("FAIL launch [\(error.localizedDescription)]")
            exit(1)
        }
        ax = El(ax: AXUIElementCreateApplication(process.processIdentifier))
        AXUIElementSetMessagingTimeout(ax.ax, 2)
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard let self, !data.isEmpty else {
                handle.readabilityHandler = nil
                return
            }
            self.lock.lock()
            self.output += String(decoding: data, as: UTF8.self)
            self.lock.unlock()
        }
        launched.append(self)
        let up = until(20) { window(appName) != nil && barItems.count > 2 && extra != nil }
        activate()
        if !check("launch (dock=\(dock ? 1 : 0)), frontmost", up && isFront,
                  "windows=\(windows.map(\.title)) front=\(frontmost())") { finish(1) }
    }

    var pid: pid_t { process.processIdentifier }
    var running: NSRunningApplication? { NSRunningApplication(processIdentifier: pid) }
    func count(_ line: String) -> Int {
        lock.lock()
        defer { lock.unlock() }
        return output.split(separator: "\n").filter { $0 == line }.count
    }
    func stop() {
        guard process.isRunning else { return }
        process.terminate()
        if !until(3, { !process.isRunning }) { kill(pid, SIGKILL) }
    }

    // Windows

    var windows: [El] { ax.list(kAXWindowsAttribute) }
    func window(_ title: String) -> El? { windows.first { $0.title == title } }
    var focused: El? { ax.el(kAXFocusedWindowAttribute) }
    var isFront: Bool { NSWorkspace.shared.frontmostApplication?.processIdentifier == pid }

    func activate() {
        yieldToAPerson()
        if !isFront { ax.set(kAXFrontmostAttribute, kCFBooleanTrue) }
        until { isFront }
    }
    @discardableResult
    func focus(_ title: String) -> Bool {
        activate()
        guard let w = window(title) else { return false }
        if focused != w {
            w.perform(kAXRaiseAction)
            w.set(kAXMainAttribute, kCFBooleanTrue)
        }
        return until { isFront && focused == w }
    }

    // Keys: to this process only, and only when `title` is its focused window.

    @discardableResult
    func key(_ code: CGKeyCode, _ flags: CGEventFlags = [], in title: String, text: String? = nil) -> Bool {
        yieldToAPerson()
        guard until(5, { isFront && focused?.title == title }) else {
            return check("key \(code) has a focused window to go to", false,
                         "front=\(isFront) focused=\(focused?.title ?? "none") wanted=\(title)")
        }
        for down in [true, false] {
            guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else { return false }
            event.flags = flags
            if let text {
                let units = Array(text.utf16)
                event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
            }
            event.postToPid(pid)
        }
        pause(0.03)
        return true
    }
    func command(_ code: CGKeyCode, in title: String) { key(code, .maskCommand, in: title) }
    func escape() { key(53, in: settingsTitle) }

    // Menus

    var barItems: [El] { ax.el(kAXMenuBarAttribute)?.children ?? [] }
    func menu(_ name: String) -> [El] { barItems.first { $0.title == name }?.children.first?.children ?? [] }
    func names(_ name: String) -> [String] { menu(name).map { $0.title.isEmpty ? "-" : $0.title } }
    func item(_ menuName: String, _ title: String) -> El? { menu(menuName).first { $0.title == title } }
    func press(_ menuName: String, _ title: String) {
        yieldToAPerson()
        guard let i = item(menuName, title) else {
            check("menu item \(menuName) > \(title) exists", false)
            return
        }
        i.perform()
    }

    var extra: El? { ax.el("AXExtrasMenuBar")?.children.first }
    var popups: [Shown] { onScreen.filter { $0.layer >= 100 && $0.bounds.height > 40 } }
    var trayMenu: El? { ((extra?.children ?? []) + ax.children).first { $0.role == kAXMenuRole } }
    // The app's main thread then sits in the menu's tracking loop until it closes.
    func openTray() -> [El] {
        activate()
        var items: [El] = []
        try? input.fileHandleForWriting.write(contentsOf: Data("tray\n".utf8))
        if !until(8, {
            items = trayMenu?.children ?? []
            return !items.isEmpty
        }) {
            func tree(_ e: El, _ depth: Int) -> String {
                let below = depth < 3 ? e.children.map { tree($0, depth + 1) } : []
                return "\(e.role) \(e.label.debugDescription) \(below.joined(separator: ", "))"
            }
            print("     extras: \(ax.el("AXExtrasMenuBar").map { tree($0, 0) } ?? "none")")
            print("     app children: \(ax.children.map(\.role))")
            print("     windows on screen: \(onScreen.map { "layer \($0.layer) \($0.bounds)" })")
        }
        return items
    }
    // Should this fail, ending the app (every exit path does) takes the menu with it.
    func closeTray() {
        trayMenu?.perform(kAXCancelAction)
        if !until(5, { popups.isEmpty }) {
            check("tray menu closes", false)
            stop()
        }
    }
    /// Presses once: a press that times out may still have landed.
    func tray(_ title: String) {
        guard let i = openTray().first(where: { $0.title == title }) else {
            closeTray()
            check("tray item \(title) exists", false)
            return
        }
        i.perform()
        if !until(5, { popups.isEmpty }) {
            check("tray menu closes after \(title)", false)
            closeTray()
        }
    }

    // The window server's view of this process

    var onScreen: [Shown] {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { ($0[kCGWindowOwnerPID as String] as? pid_t) == pid }.map { info in
            Shown(id: info[kCGWindowNumber as String] as? CGWindowID ?? 0,
                  layer: info[kCGWindowLayer as String] as? Int ?? 0,
                  bounds: (info[kCGWindowBounds as String] as? NSDictionary)
                      .flatMap { CGRect(dictionaryRepresentation: $0) } ?? .zero)
        }
    }
    /// Front-to-back position and id of the window with this title.
    func stacked(_ title: String) -> (index: Int, id: CGWindowID)? {
        guard let f = window(title)?.frame else { return nil }
        return stacked(at: f)
    }
    func stacked(at f: CGRect) -> (index: Int, id: CGWindowID)? {
        onScreen.enumerated().first { _, shown in
            abs(shown.bounds.minX - f.minX) < 2 && abs(shown.bounds.minY - f.minY) < 2
                && abs(shown.bounds.width - f.width) < 2 && abs(shown.bounds.height - f.height) < 2
        }.map { ($0.offset, $0.element.id) }
    }

    // Pictures: one window at a time, so nothing else on the screen is in them.

    func capture(_ extraArguments: [String], _ name: String) {
        guard let shots else { return }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        p.arguments = ["-x"] + extraArguments + [shots.appendingPathComponent("\(name).png").path]
        p.standardError = FileHandle.nullDevice
        try? p.run()
        p.waitUntilExit()
    }
    func shoot(_ window: El?, _ name: String) {
        guard shots != nil else { return }
        guard let window, let found = stacked(at: window.frame) else {
            check("picture \(name)", false, "no window on screen")
            return
        }
        capture(["-o", "-l", String(found.id)], name)
    }
    func shootMenu(_ opener: El?, _ name: String) {
        activate()
        opener?.perform()
        picture(menu: name)
        opener?.children.first?.perform(kAXCancelAction)
        if !until(1, { popups.isEmpty }) { opener?.perform(kAXCancelAction) }
        if !until(5, { popups.isEmpty }) { check("menu closed after \(name)", false) }
    }
    func picture(menu name: String) {
        if until(5, { !popups.isEmpty }), let menu = popups.first {
            pause(0.3)
            capture(["-o", "-l", String(menu.id)], name)
        } else {
            check("picture \(name)", false, "the menu did not open: \(onScreen.map { "layer \($0.layer) \($0.bounds)" })")
        }
    }

    // Web content

    func field(_ title: String, _ label: String) -> El? {
        var found: El?
        until(10) {
            found = window(title)?.first {
                ($0.role == kAXTextFieldRole || $0.role == kAXTextAreaRole) && $0.label == label
            }
            return found != nil
        }
        return found
    }

    // Settings

    func control(_ label: String, roles: [String] = [kAXRadioButtonRole]) -> El? {
        window(settingsTitle)?.first { roles.contains($0.role) && $0.label == label }
    }
    func tab(_ name: String) -> El? {
        window(settingsTitle)?.first { $0.role == "AXTabGroup" }?.children
            .first { $0.role == kAXRadioButtonRole && $0.label == name }
    }
    func selected(_ name: String) -> Bool { (tab(name)?.raw(kAXValueAttribute) as? Int) == 1 }
    func select(tab name: String) {
        until(10) { tab(name) != nil }
        tab(name)?.perform()
        if !until(5, { selected(name) }) { check("tab \(name) selects", false) }
    }
    var settingsOpen: Bool { window(settingsTitle) != nil }
    var settingsFrame: CGRect { window(settingsTitle)?.frame ?? .zero }
    /// Opens it by `how`; there must then be exactly one, focused and loaded.
    func opened(_ how: String, _ open: () -> Void) {
        open()
        let ready = until(10) { focused?.title == settingsTitle && tab("General") != nil }
        check("Settings \(how): one window, focused",
              ready && windows.filter { $0.title == settingsTitle }.count == 1,
              "windows=\(windows.map(\.title)) focused=\(focused?.title ?? "none")")
    }
    func closeSettings() {
        focus(settingsTitle)
        command(13, in: settingsTitle)
        check("⌘W hides Settings", until { !settingsOpen })
    }
    func closeMain() {
        focus(appName)
        command(13, in: appName)
        check("⌘W hides the main window", until { window(appName) == nil }, "\(windows.map(\.title))")
    }
}

func frontmost() -> String { NSWorkspace.shared.frontmostApplication?.localizedName ?? "none" }

// MARK: - Sections

func bar(_ app: App) {
    let titles = app.barItems.dropFirst().map(\.title)
    check("menu bar titles", titles == menuNames, "\(titles)")

    let ours: [String: [String]] = [
        appName: ["About \(appName)", "-", "Settings…", "-", "Services", "-", "Hide \(appName)", "Hide Others",
                  "Show All", "-", "Quit \(appName)"],
        "File": ["Open Notes…", "-", "Close Window"],
        "Edit": ["Undo", "Redo", "-", "Cut", "Copy", "Paste", "Select All"],
        "View": ["Show Details", "-", "Enter Full Screen"],
        "Controls": ["Play"],
        "Window": ["Minimise", "Zoom", "-", "Bring All to Front"],
        "Help": ["\(appName) Website"],
    ]
    // AppKit's ⌥ alternates. Elsewhere it may add what it likes.
    let allowed = [appName: ["Quit and Keep Windows"], "File": ["Close All"]]
    for menu in menuNames {
        var next = 0
        var added: [String] = []
        let want = ours[menu] ?? []
        for title in app.names(menu) {
            if next < want.count && title == want[next] { next += 1 } else if title != "-" { added.append(title) }
        }
        let ok = next == want.count && (allowed[menu].map { list in added.allSatisfy(list.contains) } ?? true)
        check("\(menu) menu", ok, "AppKit added \(added)")
    }

    // Modifiers as AX counts them: 0 is ⌘ alone, 1 adds ⇧, 2 adds ⌥.
    let shortcuts: [(String, String, String, Int)] = [
        (appName, "Settings…", ",", 0), (appName, "Quit \(appName)", "Q", 0), (appName, "Hide \(appName)", "H", 0),
        (appName, "Hide Others", "H", 2), ("File", "Open Notes…", "O", 0), ("File", "Close Window", "W", 0),
        ("Edit", "Undo", "Z", 0), ("Edit", "Redo", "Z", 1), ("Edit", "Cut", "X", 0), ("Edit", "Copy", "C", 0),
        ("Edit", "Paste", "V", 0), ("Edit", "Select All", "A", 0), ("Window", "Minimise", "M", 0),
    ]
    let wrong = shortcuts.compactMap { menu, title, char, modifiers -> String? in
        let i = app.item(menu, title)
        let have = i?.string("AXMenuItemCmdChar") ?? ""
        let mask = i?.raw("AXMenuItemCmdModifiers") as? Int ?? -1
        return have.uppercased() == char && mask == modifiers ? nil : "\(title): \(have) \(mask)"
    }
    check("\(shortcuts.count) shortcuts", wrong.isEmpty, wrong.joined(separator: ", "))
    let fullScreen = app.names("View").filter { $0.contains("Full Screen") }
    check("one full-screen item", fullScreen.count == 1, "\(fullScreen)")
}

func actions(_ app: App) {
    app.focus(appName)
    let before = app.windows
    app.press(appName, "About \(appName)")
    var about: El?
    until {
        about = app.windows.first { !before.contains($0) }
        return about != nil
    }
    let text = about?.all { $0.role == kAXStaticTextRole }.map(\.value) ?? []
    check("About shows name and version", text.contains(appName) && text.contains { $0.contains("0.0.0") }, "\(text)")
    pause(0.3)
    app.shoot(about, "about")
    about?.el(kAXCloseButtonAttribute)?.perform()
    check("About closes", until { app.windows.count == before.count }, "\(app.windows.map(\.title))")

    func own(_ menu: String, _ title: String, _ id: String) {
        app.press(menu, title)
        until { app.count("menu: \(id)") > 0 }
        pause(0.2)
        check("\(title) prints menu: \(id) once", app.count("menu: \(id)") == 1, "\(app.count("menu: \(id)")) lines")
    }

    check("Window menu lists only the main window",
          app.names("Window").contains(appName) && !app.names("Window").contains("Notes"), "\(app.names("Window"))")
    own("File", "Open Notes…", "open-notes")
    check("Notes opens and joins the Window menu",
          until { app.window("Notes") != nil && app.names("Window").contains("Notes") }, "\(app.names("Window"))")
    app.focus("Notes")
    app.press("File", "Close Window")
    check("Notes closes and leaves the Window menu",
          until { app.window("Notes") == nil && !app.names("Window").contains("Notes") }, "\(app.names("Window"))")

    app.focus(appName)
    own("View", "Show Details", "show-details")
    own("Controls", "Play", "play")
    own("Help", "\(appName) Website", "website")
    check("Services has a submenu", app.item(appName, "Services")?.children.first?.role == kAXMenuRole)
    // Pressing either would touch other apps.
    check("Hide Others enabled (not pressed)", app.item(appName, "Hide Others")?.enabled == true)
    check("Bring All to Front enabled", app.item("Window", "Bring All to Front")?.enabled == true)
    check("Enter Full Screen enabled (not pressed)", app.item("View", "Enter Full Screen")?.enabled == true)

    app.press(appName, "Hide \(appName)")
    check("Hide hides", until { app.running?.isHidden == true })
    app.running?.unhide()
    check("unhide brings it back", until { app.running?.isHidden == false && app.stacked(appName) != nil })

    app.focus(appName)
    app.press("Window", "Minimise")
    check("Minimise minimises", until { app.window(appName)?.flag(kAXMinimizedAttribute) == true })
    app.window(appName)?.set(kAXMinimizedAttribute, kCFBooleanFalse)
    check("unminimise", until { app.window(appName)?.flag(kAXMinimizedAttribute) == false && app.stacked(appName) != nil })
    pause(0.5)

    app.focus(appName)
    let unzoomed = app.window(appName)?.frame ?? .zero
    app.press("Window", "Zoom")
    check("Zoom changes the frame", until { app.window(appName)?.frame != unzoomed },
          "\(unzoomed) -> \(app.window(appName)?.frame ?? .zero)")
    pause(0.5)
    app.press("Window", "Zoom")
    check("Zoom again restores it", until { app.window(appName)?.frame == unzoomed },
          "\(app.window(appName)?.frame ?? .zero)")
}

/// Types into the field, then drives each editing command from the Edit menu.
func edit(_ app: App, _ window: String, _ label: String) {
    guard let field = app.field(window, label) else {
        check("\(label) found", false)
        return
    }
    app.focus(window)
    field.focus()
    guard until(5, { field.focused }) else {
        check("\(label) takes focus", false)
        return
    }
    func menu(_ title: String) {
        app.press("Edit", title)
        pause(0.15)
    }
    func expect(_ step: String, _ want: String) {
        until { field.value == want }
        check("\(label) \(step)", field.value == want, "value=\(field.value.debugDescription)")
    }
    func selectAll() {
        let all = field.value
        menu("Select All")
        until { field.string(kAXSelectedTextAttribute) == all }
    }

    selectAll()
    for c in "alpha" { app.key(0, in: window, text: String(c)) }
    expect("typed", "alpha")
    selectAll()
    check("\(label) Select All", field.string(kAXSelectedTextAttribute) == "alpha",
          "selected=\(field.string(kAXSelectedTextAttribute).debugDescription)")
    setPasteboard("drive-sentinel")
    menu("Copy")
    check("\(label) Copy", until { pasteboard() == "alpha" } && field.value == "alpha",
          "pasteboard=\(pasteboard().debugDescription)")
    setPasteboard("drive-sentinel")
    menu("Cut")
    expect("Cut empties", "")
    check("\(label) Cut fills the pasteboard", until { pasteboard() == "alpha" }, pasteboard().debugDescription)
    menu("Paste")
    expect("Paste", "alpha")
    menu("Undo")
    expect("Undo", "")
    menu("Redo")
    expect("Redo", "alpha")
}

func editing(_ app: App) {
    savePasteboard()
    setPasteboard("drive-sentinel")
    edit(app, appName, "Title")
    edit(app, appName, "Note")
    app.opened("by the tray's Words Tab") { app.tray("Words Tab") }
    edit(app, settingsTitle, "Signature")
    restorePasteboard()
}

func settings(_ app: App) {
    app.focus(appName)
    check("no Settings window before it is asked for", !app.settingsOpen)

    // The first frame the window server shows of it, to catch a blank flash.
    let known = Set(app.onScreen.map(\.id))
    app.opened("by ⌘,") {
        app.command(43, in: appName)
        var first: CGWindowID?
        let since = Date()
        while shots != nil && first == nil && -since.timeIntervalSinceNow < 5 {
            first = app.onScreen.first { $0.layer == 0 && !known.contains($0.id) }?.id
            usleep(2000)
        }
        if let first { app.capture(["-o", "-l", String(first)], "settings-first-frame") }
    }

    let openers: [(String, () -> Void)] = [
        ("⌘,", { app.command(43, in: appName) }),
        ("the app menu", { app.press(appName, "Settings…") }),
        ("the tray", { app.tray("Settings…") }),
    ]
    func under() -> Bool {
        guard let s = app.stacked(settingsTitle), let m = app.stacked(appName) else { return false }
        return s.index > m.index
    }
    for (how, open) in openers {
        app.focus(appName)
        check("Settings goes behind the main window", until { under() })
        app.opened("from behind by \(how)", open)
        check("Settings comes to the front by \(how)", until { !under() })
    }

    let tabs = tabNames.filter { app.tab($0) != nil }
    check("tabs are named tab buttons", tabs == tabNames, "\(tabs)")
    for (name, attribute) in [("minimise", kAXMinimizeButtonAttribute), ("zoom", kAXZoomButtonAttribute)] {
        let button = app.window(settingsTitle)?.el(attribute)
        check("Settings \(name) button disabled", button?.enabled == false, button == nil ? "no button" : "")
    }

    app.focus(settingsTitle)
    app.select(tab: "General")
    app.tab("General")?.focus()
    until { app.tab("General")?.focused == true }
    app.key(124, in: settingsTitle)
    check("right arrow moves to the next tab", until { app.selected("Shortcuts") })
    app.key(123, in: settingsTitle)
    check("left arrow moves back", until { app.selected("General") })

    app.closeSettings()
    app.opened("by Words Tab while hidden") { app.tray("Words Tab") }
    check("Words selected when opened while hidden", until { app.selected("Words") })
    app.select(tab: "General")
    app.opened("by Words Tab while visible") { app.tray("Words Tab") }
    check("Words selected when visible on another tab", until { app.selected("Words") })

    // Escape with the select open closes only the select.
    func option() -> El? {
        app.window(settingsTitle)?.first { $0.value == "British English" || $0.label == "British English" }
    }
    let language = app.control("Language", roles: [kAXPopUpButtonRole, kAXButtonRole, kAXComboBoxRole])
    app.focus(settingsTitle)
    // It opens on a pointer or a key, not on a bare click.
    language?.focus()
    until { language?.focused == true }
    app.key(49, in: settingsTitle)
    if check("the Language select opens on Space", until { option() != nil }, "role=\(language?.role ?? "not found")") {
        app.escape()
        check("Escape closes the select", until { option() == nil })
        pause(0.5)
        check("Escape on the open select leaves the window", app.settingsOpen)
    }

    let signature = app.field(settingsTitle, "Signature")
    signature?.focus()
    check("Signature takes focus", until { signature?.focused == true })
    app.escape()
    check("Escape from a text field hides Settings", until { !app.settingsOpen })
    app.opened("again by ⌘,") { app.command(43, in: appName) }
    app.escape()
    check("Escape from the body hides Settings", until { !app.settingsOpen })

    app.closeMain()
    pause(0.6)
    check("alive with every window closed", app.windows.isEmpty && app.process.isRunning, "\(app.windows.map(\.title))")
    app.opened("with every window closed") { app.tray("Settings…") }
}

func pictures(_ app: App) {
    guard shots != nil else {
        print("     shots skipped: no directory")
        return
    }
    app.opened("by ⌘,") { app.command(43, in: appName) }
    for mode in ["Light", "Dark"] {
        app.select(tab: "General")
        until { app.control(mode) != nil }
        check("Appearance \(mode) pressed", app.control(mode)?.perform() == true)
        pause(0.4)
        for name in tabNames {
            app.select(tab: name)
            pause(0.25)
            app.shoot(app.window(settingsTitle), "settings-\(name.lowercased())-\(mode.lowercased())")
        }
        app.shoot(app.window(appName), "main-\(mode.lowercased())")
    }
    app.select(tab: "General")
    app.control("System")?.perform()
    app.closeSettings()
    app.focus(appName)
    for (file, title) in [("app", appName), ("file", "File"), ("edit", "Edit"), ("window", "Window")] {
        app.shootMenu(app.barItems.first { $0.title == title }, "menu-\(file)")
    }
    _ = app.openTray()
    app.picture(menu: "menu-tray")
    app.closeTray()
}

/// The frame is kept across a close and a quit; a tab can be asked for first.
func relaunch(_ app: App) {
    app.opened("by ⌘,") { app.command(43, in: appName) }
    // Both fit a 1024x768 display.
    let first = CGRect(x: 60, y: 60, width: 760, height: 520)
    app.window(settingsTitle)?.move(to: first)
    check("Settings moves and resizes", until { app.settingsFrame == first }, "\(app.settingsFrame)")
    app.closeSettings()
    app.opened("reopened") { app.tray("Settings…") }
    check("same frame after close and reopen", until { app.settingsFrame == first }, "\(app.settingsFrame)")
    let second = CGRect(x: 120, y: 90, width: 720, height: 480)
    app.window(settingsTitle)?.move(to: second)
    until { app.settingsFrame == second }
    app.select(tab: "General")
    // Web storage is written behind the page: give "General" time to land.
    pause(1.5)
    app.focus(settingsTitle)
    app.command(12, in: settingsTitle)
    check("⌘Q quits", until(10) { !app.process.isRunning })
    check("⌘Q runs RunEvent::Exit", until { app.count("exit") == 1 }, "\(app.count("exit")) exit lines")

    let again = App(binary, dock: true)
    again.opened("by Words Tab before it was ever opened") { again.tray("Words Tab") }
    check("Words selected on first open", until { again.selected("Words") })
    check("same frame after quit and relaunch", until { again.settingsFrame == second }, "\(again.settingsFrame)")
}

func tray(_ app: App) {
    let items = app.openTray()
    let titles = items.map { $0.title.isEmpty ? "-" : $0.title }
    check("tray order",
          titles == ["Ready", "Start", "Words Tab", "-", appName, "Notes", "-", "Settings…", "-", "Quit \(appName)"],
          "\(titles)")
    check("Ready disabled", items.first?.enabled == false)
    app.closeTray()

    app.tray("Start")
    check("Start prints once", until { app.count("menu: start") == 1 })
    app.closeMain()
    app.tray(appName)
    check("\"\(appName)\" brings the main window back", until { app.focused?.title == appName }, "\(app.windows.map(\.title))")
    app.tray("Notes")
    check("\"Notes\" shows Notes", until { app.focused?.title == "Notes" }, "\(app.windows.map(\.title))")
    app.tray("Quit \(appName)")
    check("tray Quit exits", until(10) { !app.process.isRunning })
    check("tray Quit prints exit", until { app.count("exit") == 1 }, "\(app.count("exit")) exit lines")
}

/// Launched with no Dock icon asked for.
func dock(_ app: App) {
    func policy() -> String {
        switch app.running?.activationPolicy {
        case .regular: return "regular"
        case .accessory: return "accessory"
        case .prohibited: return "prohibited"
        default: return "gone"
        }
    }
    check("regular while a window is open", until { policy() == "regular" }, policy())
    app.closeMain()
    check("accessory once all are closed", until { policy() == "accessory" }, policy())
    pause(0.5)
    print("     frontmost after the last window closed: \(frontmost())")

    app.opened("from no window") { app.tray("Settings…") }
    check("regular again when Settings opens", until { policy() == "regular" }, policy())
    check("frontmost and owns the menu bar", until { app.isFront && app.running?.ownsMenuBar == true },
          "front=\(app.isFront) ownsMenuBar=\(app.running?.ownsMenuBar == true)")
    let titles = app.barItems.dropFirst().map(\.title)
    check("menu bar holds our menus", titles == menuNames, "\(titles)")
    // The one region picture: cropped to our own menu titles.
    pause(0.5)
    if let left = app.barItems.first?.frame, let right = app.barItems.last?.frame {
        let strip = [left.minX, left.minY, right.maxX - left.minX + 8, left.height].map { String(Int($0)) }
        app.capture(["-R", strip.joined(separator: ",")], "dock0-menu-bar")
    }

    app.press(appName, "Hide \(appName)")
    check("Hide hides", until { app.running?.isHidden == true })
    pause(0.8)
    check("stays regular while hidden", policy() == "regular", policy())
    app.running?.unhide()
    until { app.running?.isHidden == false }
    app.closeSettings()
    check("accessory again", until { policy() == "accessory" }, policy())
}

// MARK: - Run

func finish(_ status: Int32) -> Never {
    restorePasteboard()
    launched.forEach { $0.stop() }
    print("\(passes) ok, \(failures) failed")
    exit(status)
}
// A write to an app that has gone must not end the run.
signal(SIGPIPE, SIG_IGN)
let signals = [SIGINT, SIGTERM].map { number -> DispatchSourceSignal in
    signal(number, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
    source.setEventHandler { finish(1) }
    source.resume()
    return source
}

let session = CGSessionCopyCurrentDictionary() as? [String: Any]
let preflight: [(Bool, String)] = [
    (session?["CGSSessionScreenIsLocked"] as? Bool == true, "the screen is locked; no window can take focus"),
    (!AXIsProcessTrusted(), "no Accessibility permission"),
    (!NSRunningApplication.runningApplications(withBundleIdentifier: bundle.bundleIdentifier ?? "").isEmpty,
     "Mac Example is already running"),
]
if let failed = preflight.first(where: { $0.0 }) {
    print("FAIL preflight: \(failed.1)")
    exit(1)
}

let sections = [bar, actions, editing, settings, pictures, relaunch, tray, dock]
for (name, section) in zip(sectionNames, sections) where wanted.contains(name) {
    print("-- \(name)")
    // The main thread may be the thing that is stuck.
    let watchdog = DispatchWorkItem {
        print("FAIL watchdog: \(name) took over a minute")
        restorePasteboard()
        launched.forEach { if $0.process.isRunning { kill($0.pid, SIGKILL) } }
        exit(1)
    }
    DispatchQueue.global().asyncAfter(deadline: .now() + 60, execute: watchdog)
    section(App(binary, dock: name != "dock"))
    launched.forEach { $0.stop() }
    launched = []
    watchdog.cancel()
}
finish(failures == 0 ? 0 : 1)

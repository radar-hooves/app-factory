// Drives Mac Example through the accessibility API and reports each check.
//
//   swiftc -o drive drive.swift && ./drive "<path>/Mac Example.app" [shots dir]
//
// Needs Accessibility (and Screen Recording for shots) and an unlocked screen.
// Keys go only to the launched process, and only while its own window has focus.

import AppKit
import ApplicationServices

// MARK: - Reporting and waiting

var failures = 0
var passes = 0

@discardableResult
func check(_ name: String, _ ok: Bool, _ observed: @autoclosure () -> String = "") -> Bool {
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
func until(_ timeout: Double = 3, _ condition: () -> Bool) -> Bool {
    let end = Date(timeIntervalSinceNow: timeout)
    repeat {
        if condition() { return true }
        pause(0.04)
    } while Date() < end
    return condition()
}

/// Keys posted to a process do not count: only the hardware resets this.
func idle() -> Double {
    CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0) ?? .null)
}
let started = Date()
func yieldToAPerson() {
    if idle() + 1 < Date().timeIntervalSince(started) {
        check("nobody touched the Mac during the run", false, "stopped")
        finish(1)
    }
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
    var subrole: String { string(kAXSubroleAttribute) }
    var title: String { string(kAXTitleAttribute) }
    var label: String { title.isEmpty ? string(kAXDescriptionAttribute) : title }
    var value: String { string(kAXValueAttribute) }
    var enabled: Bool { flag(kAXEnabledAttribute) }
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
    func set(_ name: String, _ value: CFTypeRef) {
        AXUIElementSetAttributeValue(ax, name as CFString, value)
    }
    func move(to origin: CGPoint, size: CGSize) {
        var o = origin
        var s = size
        if let v = AXValueCreate(.cgSize, &s) { set(kAXSizeAttribute, v) }
        if let v = AXValueCreate(.cgPoint, &o) { set(kAXPositionAttribute, v) }
    }

    /// Breadth first, self excluded.
    func all(_ matches: (El) -> Bool) -> [El] {
        var queue = children
        var found: [El] = []
        var next = 0
        while next < queue.count && next < 3000 {
            let e = queue[next]
            next += 1
            if matches(e) { found.append(e) }
            queue.append(contentsOf: e.children)
        }
        return found
    }
    func first(_ matches: (El) -> Bool) -> El? { all(matches).first }
}

// MARK: - Arguments

let arguments = CommandLine.arguments
guard arguments.count >= 2, let bundle = Bundle(path: arguments[1]), let binary = bundle.executableURL else {
    print("usage: drive <path to Mac Example.app> [shots dir]")
    exit(2)
}
let shots: URL? = arguments.count > 2 ? URL(fileURLWithPath: arguments[2], isDirectory: true) : nil
if let shots { try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true) }

let appName = "Mac Example"
let settingsTitle = "\(appName) Settings"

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

final class App {
    let process = Process()
    private let lock = NSLock()
    private var output = ""
    let ax: El

    init(_ binary: URL, dock: Bool) throws {
        process.executableURL = binary
        var environment = ProcessInfo.processInfo.environment
        environment["MAC_EXAMPLE_DOCK"] = dock ? "1" : "0"
        process.environment = environment
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = FileHandle.nullDevice
        try process.run()
        ax = El(ax: AXUIElementCreateApplication(process.processIdentifier))
        AXUIElementSetMessagingTimeout(ax.ax, 1)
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
    }

    var pid: pid_t { process.processIdentifier }
    var running: NSRunningApplication? { NSRunningApplication(processIdentifier: pid) }
    var lines: [String] {
        lock.lock()
        defer { lock.unlock() }
        return output.split(separator: "\n").map(String.init)
    }
    func count(_ line: String) -> Int { lines.filter { $0 == line }.count }

    func stop() {
        guard process.isRunning else { return }
        process.terminate()
        if !until(2, { !self.process.isRunning }) { kill(pid, SIGKILL) }
    }

    // Windows

    var windows: [El] { ax.list(kAXWindowsAttribute) }
    func window(_ title: String) -> El? { windows.first { $0.title == title } }
    func count(windows title: String) -> Int { windows.filter { $0.title == title }.count }
    var focused: El? { ax.el(kAXFocusedWindowAttribute) }
    var isFront: Bool { NSWorkspace.shared.frontmostApplication?.processIdentifier == pid }

    func activate() {
        yieldToAPerson()
        if !isFront { ax.set(kAXFrontmostAttribute, kCFBooleanTrue) }
        until(2) { isFront }
    }

    @discardableResult
    func focus(_ title: String) -> Bool {
        activate()
        guard let w = window(title) else { return false }
        if focused != w {
            w.perform(kAXRaiseAction)
            w.set(kAXMainAttribute, kCFBooleanTrue)
        }
        return until(2) { isFront && focused == w }
    }

    // Keys: to this process only, and only when `title` is its focused window.

    @discardableResult
    func key(_ code: CGKeyCode, _ flags: CGEventFlags = [], in title: String, text: String? = nil) -> Bool {
        yieldToAPerson()
        guard until(2, { isFront && focused?.title == title }) else {
            check("key \(code) has a focused window to go to", false,
                  "front=\(isFront) focused=\(focused?.title ?? "none") wanted=\(title)")
            return false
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
    func type(_ text: String, in title: String) {
        for c in text {
            if !key(0, in: title, text: String(c)) { return }
        }
    }

    // Menus

    var barItems: [El] { ax.el(kAXMenuBarAttribute)?.children ?? [] }
    func menu(_ name: String) -> [El] {
        barItems.first { $0.title == name }?.children.first?.children ?? []
    }
    func item(_ menuName: String, _ title: String) -> El? {
        menu(menuName).first { $0.title == title }
    }
    @discardableResult
    func press(_ menuName: String, _ title: String) -> Bool {
        guard let i = item(menuName, title) else {
            return check("menu item \(menuName) > \(title) exists", false)
        }
        return i.perform()
    }

    var extra: El? { ax.el("AXExtrasMenuBar")?.children.first }
    // A status item's menu has no items to read until it is open.
    func openTray() -> [El] {
        activate()
        var items: [El] = []
        extra?.perform()
        until(2) {
            items = extra?.children.first?.children ?? []
            return !items.isEmpty
        }
        return items
    }
    func closeTray() {
        extra?.children.first?.perform(kAXCancelAction)
        until(2) { !onScreen.contains { App.layer($0) >= 100 && App.bounds($0).height > 40 } }
    }
    @discardableResult
    func tray(_ title: String) -> Bool {
        guard let i = openTray().first(where: { $0.title == title }) else {
            closeTray()
            return check("tray item \(title) exists", false)
        }
        return i.perform()
    }

    // CG windows of this process, front to back.

    var onScreen: [[String: Any]] {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { ($0[kCGWindowOwnerPID as String] as? pid_t) == pid }
    }
    static func bounds(_ info: [String: Any]) -> CGRect {
        (info[kCGWindowBounds as String] as? NSDictionary)
            .flatMap { CGRect(dictionaryRepresentation: $0) } ?? .zero
    }
    static func id(_ info: [String: Any]) -> CGWindowID { info[kCGWindowNumber as String] as? CGWindowID ?? 0 }
    static func layer(_ info: [String: Any]) -> Int { info[kCGWindowLayer as String] as? Int ?? 0 }

    func cgWindow(_ window: El) -> (index: Int, id: CGWindowID)? {
        let f = window.frame
        for (i, info) in onScreen.enumerated() {
            let b = App.bounds(info)
            if abs(b.minX - f.minX) < 2 && abs(b.minY - f.minY) < 2 && abs(b.width - f.width) < 2
                && abs(b.height - f.height) < 2
            {
                return (i, App.id(info))
            }
        }
        return nil
    }

    // Pictures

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
        guard let window, let cg = cgWindow(window) else {
            check("picture \(name)", false, "no window on screen")
            return
        }
        capture(["-o", "-l", String(cg.id)], name)
    }
    /// Opens a menu, pictures its window alone, and closes it.
    func shootMenu(_ opener: El?, _ name: String) {
        guard shots != nil, let opener else { return }
        activate()
        let popups = { self.onScreen.filter { App.layer($0) >= 100 && App.bounds($0).height > 40 } }
        opener.perform()
        if until(2, { !popups().isEmpty }), let menu = popups().first {
            pause(0.25)
            capture(["-o", "-l", String(App.id(menu))], name)
        } else {
            check("picture \(name)", false, "the menu did not open")
        }
        opener.children.first?.perform(kAXCancelAction)
        if !until(1, { popups().isEmpty }) { opener.perform(kAXCancelAction) }
        check("menu closed after \(name)", until(2) { popups().isEmpty })
    }

    // Web content

    func field(_ window: String, _ matches: @escaping (El) -> Bool) -> El? {
        var found: El?
        until(4) {
            found = self.window(window)?.first {
                ($0.role == kAXTextFieldRole || $0.role == kAXTextAreaRole) && matches($0)
            }
            return found != nil
        }
        return found
    }
    func control(_ label: String, roles: [String] = [kAXRadioButtonRole, kAXCheckBoxRole, kAXButtonRole]) -> El? {
        window(settingsTitle)?.first { roles.contains($0.role) && $0.label == label }
    }
    func tab(_ name: String) -> El? {
        window(settingsTitle)?.first { $0.role == "AXTabGroup" }?.children
            .first { $0.role == kAXRadioButtonRole && $0.label == name }
    }
    func selected(_ name: String) -> Bool {
        guard let t = tab(name) else { return false }
        return (t.raw(kAXValueAttribute) as? Int) == 1
    }
    func select(tab name: String) {
        until(4) { tab(name) != nil }
        tab(name)?.perform()
        until { selected(name) }
    }
    var settingsOpen: Bool { window(settingsTitle) != nil }
    func settingsReady(_ timeout: Double = 5) -> Bool {
        until(timeout) { focused?.title == settingsTitle && tab("General") != nil }
    }
    func closeSettings() {
        guard settingsOpen else { return }
        focus(settingsTitle)
        key(13, .maskCommand, in: settingsTitle)
        until { !settingsOpen }
    }
}

// MARK: - Life and death

var launched: [App] = []
func finish(_ status: Int32) -> Never {
    restorePasteboard()
    launched.forEach { $0.stop() }
    print("\(passes) ok, \(failures) failed")
    exit(status)
}
signal(SIGINT, SIG_IGN)
signal(SIGTERM, SIG_IGN)
let signals = [SIGINT, SIGTERM].map { number -> DispatchSourceSignal in
    let source = DispatchSource.makeSignalSource(signal: number, queue: .global())
    source.setEventHandler {
        DispatchQueue.main.async { finish(1) }
    }
    source.resume()
    return source
}
DispatchQueue.global().asyncAfter(deadline: .now() + 180) {
    print("FAIL watchdog: the run took over three minutes")
    restorePasteboard()
    launched.forEach { if $0.process.isRunning { kill($0.pid, SIGKILL) } }
    exit(1)
}

func launch(dock: Bool = true) -> App {
    guard let app = try? App(binary, dock: dock) else {
        check("launch", false, "could not start \(binary.path)")
        finish(1)
    }
    launched.append(app)
    let up = until(8) { app.window(appName) != nil && app.barItems.count > 2 && app.extra != nil }
    if !check("launch (dock=\(dock ? 1 : 0))", up, "windows=\(app.windows.map(\.title))") { finish(1) }
    app.activate()
    check("launched app can be made frontmost", app.isFront,
          NSWorkspace.shared.frontmostApplication?.localizedName ?? "none")
    return app
}

let session = CGSessionCopyCurrentDictionary() as? [String: Any]
if session?["CGSSessionScreenIsLocked"] as? Bool == true {
    print("FAIL preflight: the screen is locked; no window can take focus")
    exit(1)
}
if !AXIsProcessTrusted() {
    print("FAIL preflight: no Accessibility permission")
    exit(1)
}
if NSRunningApplication.runningApplications(withBundleIdentifier: bundle.bundleIdentifier ?? "").count > 0 {
    print("FAIL preflight: Mac Example is already running")
    exit(1)
}

// MARK: - A. Menu bar

let app = launch()
let mainTitle = appName

let titles = app.barItems.dropFirst().map(\.title)
check("A menu bar titles", titles == [appName, "File", "Edit", "View", "Controls", "Window", "Help"], "\(titles)")

func names(_ menu: String) -> [String] { app.menu(menu).map { $0.title.isEmpty ? "-" : $0.title } }
/// ⌥ stand-ins AppKit adds ("Close All", "Quit and Keep Windows"): each names its primary.
func alternates(_ menu: String) -> [String] {
    app.menu(menu).filter { i in i.el("AXMenuItemPrimaryUIElement").map { $0 != i } == true }.map(\.title)
}

/// Ours, in order; `extras` are what AppKit added.
func extras(_ have: [String], _ want: [String]) -> (ok: Bool, extras: [String]) {
    var next = 0
    var added: [String] = []
    for title in have {
        if next < want.count && title == want[next] { next += 1 } else { added.append(title) }
    }
    return (next == want.count, added.filter { $0 != "-" })
}

let exact: [(String, [String])] = [
    (appName, ["About \(appName)", "-", "Settings…", "-", "Services", "-", "Hide \(appName)", "Hide Others",
               "Show All", "-", "Quit \(appName)"]),
    ("File", ["Open Notes…", "-", "Close Window"]),
    ("Controls", ["Play"]),
    ("Help", ["\(appName) Website"]),
]
for (menu, want) in exact {
    // AppKit puts a search field in Help that has no title.
    let added = alternates(menu)
    let have = names(menu).filter { !added.contains($0) && (menu != "Help" || $0 != "-") }
    check("A \(menu) menu", have == want, "\(have), alternates \(added)")
}
let subset: [(String, [String])] = [
    ("Edit", ["Undo", "Redo", "-", "Cut", "Copy", "Paste", "Select All"]),
    ("View", ["Show Details", "-", "Enter Full Screen"]),
    ("Window", ["Minimise", "Zoom", "-", "Bring All to Front"]),
]
for (menu, want) in subset {
    let have = names(menu)
    let result = extras(have, want)
    check("A \(menu) menu", result.ok, "AppKit added \(result.extras)")
}

/// Modifiers as AX counts them: 0 is ⌘ alone, 1 adds ⇧, 2 adds ⌥.
let shortcuts: [(String, String, String, Int)] = [
    (appName, "Settings…", ",", 0), ("File", "Close Window", "W", 0), (appName, "Quit \(appName)", "Q", 0),
    (appName, "Hide \(appName)", "H", 0), (appName, "Hide Others", "H", 2), ("Edit", "Undo", "Z", 0),
    ("Edit", "Redo", "Z", 1), ("Edit", "Cut", "X", 0), ("Edit", "Copy", "C", 0), ("Edit", "Paste", "V", 0),
    ("Edit", "Select All", "A", 0), ("Window", "Minimise", "M", 0), ("File", "Open Notes…", "O", 0),
]
for (menu, title, char, modifiers) in shortcuts {
    let i = app.item(menu, title)
    let have = i?.string("AXMenuItemCmdChar") ?? ""
    let mask = i?.raw("AXMenuItemCmdModifiers") as? Int ?? -1
    check("A shortcut \(title)", have.uppercased() == char && mask == modifiers, "char=\(have) modifiers=\(mask)")
}
let fullScreen = app.menu("View").filter { $0.title.contains("Full Screen") }
check("A one full-screen item", fullScreen.count == 1, "\(fullScreen.map(\.title))")

// MARK: - B. Actions

check("B main window focused at launch", app.focus(mainTitle), app.focused?.title ?? "none")

let before = app.windows
app.press(appName, "About \(appName)")
var about: El?
until {
    about = app.windows.first { !before.contains($0) }
    return about != nil
}
let aboutText = about?.all { $0.role == kAXStaticTextRole }.map(\.value) ?? []
check("B About shows name and version",
      aboutText.contains(appName) && aboutText.contains { $0.contains("0.0.0") }, "\(aboutText)")
pause(0.3)
app.shoot(about, "about")
about?.el(kAXCloseButtonAttribute)?.perform()
check("B About closes", until { app.windows.count == before.count }, "\(app.windows.map(\.title))")

func own(_ name: String, _ id: String, _ action: () -> Void) {
    let was = app.count("menu: \(id)")
    action()
    until { app.count("menu: \(id)") > was }
    pause(0.15)
    check("B \(name) prints menu: \(id) once", app.count("menu: \(id)") == was + 1,
          "\(app.count("menu: \(id)") - was) lines")
}

check("B Window menu lists the main window only",
      names("Window").contains(mainTitle) && !names("Window").contains("Notes"), "\(names("Window"))")
own("Open Notes…", "open-notes") { app.press("File", "Open Notes…") }
check("B Notes opens", until { app.window("Notes") != nil }, "\(app.windows.map(\.title))")
check("B Window menu gains Notes", until { names("Window").contains("Notes") }, "\(names("Window"))")
app.focus("Notes")
app.press("File", "Close Window")
check("B Close Window closes Notes", until { app.window("Notes") == nil }, "\(app.windows.map(\.title))")
check("B Window menu drops Notes", until { !names("Window").contains("Notes") }, "\(names("Window"))")

app.focus(mainTitle)
own("Show Details", "show-details") { app.press("View", "Show Details") }
own("Play", "play") { app.press("Controls", "Play") }
own("Website", "website") { app.press("Help", "\(appName) Website") }

check("B Services has a submenu", app.item(appName, "Services")?.children.first?.role == kAXMenuRole)

app.press(appName, "Hide \(appName)")
check("B Hide hides", until { app.running?.isHidden == true })
app.running?.unhide()
check("B unhide brings it back",
      until { app.running?.isHidden == false && app.window(mainTitle).flatMap { app.cgWindow($0) } != nil })

let others = app.item(appName, "Hide Others")
check("B Hide Others present and enabled (not pressed)", others?.enabled == true)

app.focus(mainTitle)
app.press("Window", "Minimise")
check("B Minimise minimises", until { app.window(mainTitle)?.flag(kAXMinimizedAttribute) == true })
app.window(mainTitle)?.set(kAXMinimizedAttribute, kCFBooleanFalse)
check("B unminimise", until { app.window(mainTitle)?.flag(kAXMinimizedAttribute) == false })
pause(0.4)

app.focus(mainTitle)
let unzoomed = app.window(mainTitle)?.frame ?? .zero
app.press("Window", "Zoom")
check("B Zoom changes the frame", until { app.window(mainTitle)?.frame != unzoomed },
      "\(unzoomed) -> \(app.window(mainTitle)?.frame ?? .zero)")
pause(0.3)
app.press("Window", "Zoom")
check("B Zoom again restores it", until { app.window(mainTitle)?.frame == unzoomed },
      "\(app.window(mainTitle)?.frame ?? .zero)")

check("B Bring All to Front enabled", app.item("Window", "Bring All to Front")?.enabled == true)
check("B Enter Full Screen enabled (not pressed)", app.item("View", "Enter Full Screen")?.enabled == true)

// MARK: - C. Editing

savePasteboard()
setPasteboard("drive-sentinel")

func edit(_ name: String, window: String, _ field: El?) {
    guard let field else {
        check("C \(name) found", false)
        return
    }
    app.focus(window)
    field.set(kAXFocusedAttribute, kCFBooleanTrue)
    guard check("C \(name) takes focus", until { field.flag(kAXFocusedAttribute) }) else { return }

    func menu(_ title: String) {
        app.press("Edit", title)
        pause(0.1)
    }
    func value(_ step: String, _ want: String) {
        until(2) { field.value == want }
        check("C \(name) \(step)", field.value == want, "value=\(field.value.debugDescription)")
    }

    menu("Select All")
    app.type("alpha", in: window)
    value("typed", "alpha")
    menu("Select All")
    until { field.string(kAXSelectedTextAttribute) == "alpha" }
    check("C \(name) Select All", field.string(kAXSelectedTextAttribute) == "alpha",
          "selected=\(field.string(kAXSelectedTextAttribute).debugDescription)")
    setPasteboard("drive-sentinel")
    menu("Copy")
    until(2) { pasteboard() == "alpha" }
    check("C \(name) Copy", pasteboard() == "alpha" && field.value == "alpha",
          "pasteboard=\(pasteboard().debugDescription) value=\(field.value.debugDescription)")
    setPasteboard("drive-sentinel")
    menu("Cut")
    value("Cut empties", "")
    check("C \(name) Cut fills the pasteboard", until(2) { pasteboard() == "alpha" },
          pasteboard().debugDescription)
    menu("Paste")
    value("Paste", "alpha")
    menu("Undo")
    value("Undo", "")
    menu("Redo")
    value("Redo", "alpha")
}

edit("Title", window: mainTitle, app.field(mainTitle) { $0.label == "Title" })
edit("Note", window: mainTitle, app.field(mainTitle) { $0.label == "Note" })

// MARK: - D. Settings

func opened(_ how: String, _ open: () -> Void) {
    open()
    let ready = app.settingsReady()
    check("D \(how): one Settings window, focused", ready && app.count(windows: settingsTitle) == 1,
          "windows=\(app.windows.map(\.title)) focused=\(app.focused?.title ?? "none")")
}

func behindMain(_ how: String, _ open: () -> Void) {
    app.focus(mainTitle)
    let under = { () -> Bool in
        guard let s = app.window(settingsTitle).flatMap({ app.cgWindow($0) }),
              let m = app.window(mainTitle).flatMap({ app.cgWindow($0) })
        else { return false }
        return s.index > m.index
    }
    check("D \(how): Settings starts behind the main window", until { under() })
    opened("\(how) from behind", open)
    check("D \(how): Settings comes to the front", until { !under() })
}

app.focus(mainTitle)
check("D no Settings window before it is asked for", !app.settingsOpen)

// The first frame the window server shows of it, to catch a blank flash.
app.key(43, .maskCommand, in: mainTitle)
var firstFrame: CGWindowID?
let waitingSince = Date()
while firstFrame == nil && Date().timeIntervalSince(waitingSince) < 5 {
    firstFrame = app.onScreen.first { App.layer($0) == 0 && abs(App.bounds($0).width - 680) < 2 }.map { App.id($0) }
    usleep(2000)
}
if let firstFrame { app.capture(["-o", "-l", String(firstFrame)], "settings-first-frame") }
opened("by ⌘,") {}

behindMain("⌘,") { app.key(43, .maskCommand, in: mainTitle) }
behindMain("app menu") { app.press(appName, "Settings…") }
behindMain("tray") { app.tray("Settings…") }

let tabNames = ["General", "Shortcuts", "Words", "Advanced"]
let tabs = tabNames.filter { app.tab($0) != nil }
check("D tabs are named tab buttons", tabs == tabNames, "\(tabs)")

let settings = app.window(settingsTitle)
for (name, attribute) in [("minimise", kAXMinimizeButtonAttribute), ("zoom", kAXZoomButtonAttribute)] {
    let button = settings?.el(attribute)
    check("D \(name) button disabled", button != nil && button?.enabled == false,
          button == nil ? "no button" : "enabled=\(button?.enabled ?? true)")
}

app.select(tab: "General")
app.tab("General")?.set(kAXFocusedAttribute, kCFBooleanTrue)
until { app.tab("General")?.flag(kAXFocusedAttribute) == true }
app.key(124, in: settingsTitle)
check("D right arrow moves to the next tab", until { app.selected("Shortcuts") })
app.key(123, in: settingsTitle)
check("D left arrow moves back", until { app.selected("General") })

// Pictures of every tab, light and dark, set by the window's own control.
for mode in ["Light", "Dark"] {
    app.select(tab: "General")
    until { app.control(mode) != nil }
    check("D Appearance \(mode) pressed", app.control(mode)?.perform() == true)
    pause(0.3)
    for name in tabNames {
        app.select(tab: name)
        pause(0.25)
        app.shoot(app.window(settingsTitle), "settings-\(name.lowercased())-\(mode.lowercased())")
    }
    app.closeSettings()
    app.focus(mainTitle)
    pause(0.25)
    app.shoot(app.window(mainTitle), "main-\(mode.lowercased())")
    opened("reopened after \(mode)") { app.tray("Settings…") }
}
app.select(tab: "General")
app.control("System")?.perform()

app.closeSettings()
check("D ⌘W hides Settings", !app.settingsOpen)

opened("tray Words Tab while hidden") { app.tray("Words Tab") }
check("D Words selected when opened while hidden", until { app.selected("Words") })
app.select(tab: "General")
app.tray("Words Tab")
check("D Words selected when visible on another tab", until { app.selected("Words") })
check("D still one Settings window", app.count(windows: settingsTitle) == 1)

edit("Signature", window: settingsTitle, app.field(settingsTitle) { $0.label == "Signature" || $0.value == "Sent from Jotter" })
restorePasteboard()

// Escape with the select open closes only the select.
func option() -> El? {
    app.window(settingsTitle)?.first {
        ($0.value == "British English" || $0.label == "British English")
    }
}
let language = app.control("Language", roles: [kAXPopUpButtonRole, kAXButtonRole, kAXComboBoxRole])
app.focus(settingsTitle)
language?.perform()
if check("D the Language select opens on AXPress", language != nil && until(2) { option() != nil },
         "role=\(language?.role ?? "not found")")
{
    app.key(53, in: settingsTitle)
    check("D Escape closes the select", until { option() == nil })
    pause(0.3)
    check("D Escape on the open select leaves the window", app.settingsOpen)
}

let signature = app.field(settingsTitle) { $0.label == "Signature" || $0.value == "alpha" }
signature?.set(kAXFocusedAttribute, kCFBooleanTrue)
check("D text field focused for Escape", until { signature?.flag(kAXFocusedAttribute) == true })
app.key(53, in: settingsTitle)
check("D Escape from a text field hides Settings", until { !app.settingsOpen })

opened("by ⌘, again") { app.key(43, .maskCommand, in: mainTitle) }
app.key(53, in: settingsTitle)
check("D Escape from the body hides Settings", until { !app.settingsOpen })

app.focus(mainTitle)
app.key(13, .maskCommand, in: mainTitle)
check("D ⌘W hides the main window", until { app.windows.isEmpty }, "\(app.windows.map(\.title))")
pause(0.6)
check("D alive with every window closed", app.process.isRunning)

opened("tray, every window closed") { app.tray("Settings…") }
app.select(tab: "General")
let first = CGRect(x: 220, y: 160, width: 760, height: 520)
app.window(settingsTitle)?.move(to: first.origin, size: first.size)
until { app.window(settingsTitle)?.frame == first }
check("D Settings moves and resizes", app.window(settingsTitle)?.frame == first,
      "\(app.window(settingsTitle)?.frame ?? .zero)")
app.closeSettings()
opened("reopen for the frame") { app.tray("Settings…") }
check("D same frame after close and reopen", app.window(settingsTitle)?.frame == first,
      "\(app.window(settingsTitle)?.frame ?? .zero)")
let second = CGRect(x: 300, y: 210, width: 720, height: 480)
app.window(settingsTitle)?.move(to: second.origin, size: second.size)
until { app.window(settingsTitle)?.frame == second }
// Web storage is written behind the page: give "General" time to land.
pause(1)
app.focus(settingsTitle)
app.key(12, .maskCommand, in: settingsTitle)
check("D ⌘Q quits", until(5) { !app.process.isRunning })
check("D ⌘Q runs RunEvent::Exit", until { app.count("exit") == 1 }, "\(app.count("exit")) exit lines")

// MARK: - Second launch: the frame, the tab before first open, E. tray

let again = launch()
again.tray("Words Tab")
check("D tray Words Tab before Settings was ever opened", again.settingsReady() && until { again.selected("Words") },
      "windows=\(again.windows.map(\.title)) words=\(again.selected("Words"))")
check("D same frame after quit and relaunch", again.window(settingsTitle)?.frame == second,
      "\(again.window(settingsTitle)?.frame ?? .zero)")
again.select(tab: "General")

let items = again.openTray()
let tray = items.map { $0.title.isEmpty ? "-" : $0.title }
check("E tray order",
      tray == ["Ready", "Start", "Words Tab", "-", appName, "Notes", "-", "Settings…", "-", "Quit \(appName)"],
      "\(tray)")
check("E Ready disabled", items.first?.enabled == false)
again.closeTray()

let startWas = again.count("menu: start")
again.tray("Start")
check("E Start prints once", until { again.count("menu: start") == startWas + 1 })

again.closeSettings()
again.focus(appName)
again.key(13, .maskCommand, in: appName)
check("E main closed", until { again.window(appName) == nil })
again.tray(appName)
check("E \"\(appName)\" brings the main window back", until { again.focused?.title == appName },
      "\(again.windows.map(\.title))")
again.tray("Notes")
check("E \"Notes\" shows Notes", until { again.focused?.title == "Notes" }, "\(again.windows.map(\.title))")
again.press("File", "Close Window")
until { again.window("Notes") == nil }

again.focus(appName)
for name in ["app": appName, "file": "File", "edit": "Edit", "window": "Window"].sorted(by: { $0.key < $1.key }) {
    again.shootMenu(again.barItems.first { $0.title == name.value }, "menu-\(name.key)")
}
again.shootMenu(again.extra, "menu-tray")

again.tray("Quit \(appName)")
check("E tray Quit exits", until(5) { !again.process.isRunning })
check("E tray Quit prints exit", until { again.count("exit") == 1 }, "\(again.count("exit")) exit lines")

// MARK: - F. No Dock icon asked for

let quiet = launch(dock: false)
func policy() -> String {
    switch quiet.running?.activationPolicy {
    case .regular: return "regular"
    case .accessory: return "accessory"
    case .prohibited: return "prohibited"
    default: return "gone"
    }
}
check("F regular while a window is open", until { policy() == "regular" }, policy())
quiet.focus(appName)
quiet.key(13, .maskCommand, in: appName)
check("F accessory once all are closed", until { quiet.windows.isEmpty && policy() == "accessory" }, policy())
pause(0.5)
print("     frontmost after the last window closed: \(NSWorkspace.shared.frontmostApplication?.localizedName ?? "none")")

quiet.tray("Settings…")
check("F regular again when Settings opens", quiet.settingsReady() && until { policy() == "regular" }, policy())
pause(0.6)
check("F app is frontmost and owns the menu bar", quiet.isFront && quiet.running?.ownsMenuBar == true,
      "front=\(quiet.isFront) ownsMenuBar=\(quiet.running?.ownsMenuBar == true)")
let shown = quiet.barItems.dropFirst().map(\.title)
check("F menu bar holds our menus", shown == [appName, "File", "Edit", "View", "Controls", "Window", "Help"], "\(shown)")
if let left = quiet.barItems.first?.frame, let right = quiet.barItems.last?.frame {
    let strip = [left.minX, left.minY, right.maxX - left.minX + 8, left.height].map { String(Int($0)) }
    quiet.capture(["-R", strip.joined(separator: ",")], "dock0-menu-bar")
}

quiet.press(appName, "Hide \(appName)")
check("F Hide hides", until { quiet.running?.isHidden == true })
pause(0.6)
check("F stays regular while hidden", policy() == "regular", policy())
quiet.running?.unhide()
until { quiet.running?.isHidden == false }
quiet.closeSettings()
check("F accessory again", until { policy() == "accessory" }, policy())
quiet.tray("Quit \(appName)")
check("F Quit exits with exit printed", until(5) { !quiet.process.isRunning && quiet.count("exit") == 1 })

finish(failures == 0 ? 0 : 1)

import AppKit
import SwiftUI

// The widgets the person keeps, on the desktop of the Mac: one small window each, behind every other window, that the person moves with the mouse.
// Their figures come from `GET /kybernos-pulse/widgets` (words ready to draw) and the last answer is kept in a file only the owner can read, so that they
// stay on the desktop, with their age, while Kybernos is stopped. Off until the person asks for them; switching them off deletes the file.

// WIDGETS-CONTRACT-BEGIN
struct DeskMetric: Codable {
    let label: String
    let text: String
}

struct DeskPoint: Codable {
    let label: String
    let value: Double
    let text: String
}

struct DeskChart: Codable {
    let title: String
    let show: String // bar | line | table
    let points: [DeskPoint]
}

struct DeskList: Codable {
    let title: String
    let head: [String]
    let rows: [[String]]
    let total: Int
}

struct DeskWidget: Codable {
    let id: String
    let title: String
    let size: String // small | medium | large
    let at: Double // epoch ms
    let status: String // ready | empty | missing | unread
    let examples: String?
    let incomplete: Bool?
    let metrics: [DeskMetric]?
    let chart: DeskChart?
    let list: DeskList?
    let html: String? // the drawing in the person's style, with %FOOT% where the bottom line goes
    let foot: String?
}
// WIDGETS-CONTRACT-END

struct DeskAnswer: Codable {
    let widgets: [DeskWidget]?
    let css: String?
}

/// A figure that cannot be read for the moment does not take the place of the last one known, which says how old it is.
func deskMerge(_ old: [DeskWidget], _ fresh: [DeskWidget]) -> [DeskWidget] {
    fresh.map { w in w.status == "unread" ? (old.first { $0.id == w.id && $0.status == "ready" } ?? w) : w }
}

/// The line at the bottom of a widget: samples said, its age, and whether Kybernos is stopped.
func deskFoot(_ w: DeskWidget, running: Bool, now: Double) -> String {
    var bits: [String] = []
    if w.incomplete == true { bits.append(Words.t("Incomplet", "Incomplete")) }
    if w.examples == "all" { bits.append(Words.t("Données d’exemple", "Sample data")) }
    if w.examples == "some" { bits.append(Words.t("Contient peut-être des exemples", "May hold samples")) }
    if !running { bits.append(Words.t("Kybernos arrêté", "Kybernos stopped")) }
    if let foot = w.foot, !foot.isEmpty { bits.append(foot) }
    bits.append(ago(w.at, now: now))
    return bits.joined(separator: " · ")
}

// MARK: - The drawing

struct DeskCard: View {
    let w: DeskWidget
    let running: Bool
    let now: Double
    var picture: NSImage?
    static let small: CGFloat = 182
    static let wide: CGFloat = 378
    /// The blue of the cards in Kybernos: the Mac's own accent turns grey in a window that is never the active one.
    private let blue = Color(red: 110 / 255, green: 163 / 255, blue: 1)
    private var isSmall: Bool { w.size == "small" }

    @ViewBuilder var body: some View { if let picture = picture { styled(picture) } else { plain } }

    /// The widget in its style, its bottom line, and the name outside the card, under it.
    private func styled(_ picture: NSImage) -> some View {
        VStack(spacing: 5) {
            Image(nsImage: picture)
                .overlay(alignment: .bottomLeading) {
                    Text(deskFoot(w, running: running, now: now)).font(.system(size: 10.5)).foregroundColor(.secondary).lineLimit(1).minimumScaleFactor(0.75)
                        .padding(.horizontal, 17).padding(.bottom, 12)
                }
            Text("Kaby").font(.system(size: 12, weight: .medium)).foregroundColor(.white).shadow(color: .black.opacity(0.7), radius: 2, y: 0.5)
        }
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(w.title). \((w.metrics ?? []).map { "\($0.text) \($0.label)" }.joined(separator: ", ")). \(deskFoot(w, running: running, now: now))")
    }

    private var plain: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(w.title).font(.system(size: 13, weight: .semibold)).lineLimit(2)
            if w.status == "ready" { figures } else { note(why) }
            Spacer(minLength: 0)
            if w.status == "ready" { note(deskFoot(w, running: running, now: now)) }
        }
        .padding(14)
        .frame(width: isSmall ? Self.small : Self.wide, alignment: .topLeading)
        .frame(minHeight: isSmall ? Self.small : nil, alignment: .topLeading)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(nsColor: .windowBackgroundColor)))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color(nsColor: .separatorColor)))
        .fixedSize()
        .accessibilityElement(children: .combine)
    }

    private var why: String {
        switch w.status {
        case "empty": return Words.t("Tables vides", "Empty tables")
        case "missing": return Words.t("Tables introuvables", "Tables not found")
        default: return Words.t("Lecture impossible pour le moment", "Cannot be read right now")
        }
    }

    private func note(_ s: String) -> some View {
        Text(s).font(.system(size: 11)).foregroundColor(.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private func metric(_ m: DeskMetric, _ size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(m.text).font(.system(size: size, weight: .semibold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.5)
            Text(m.label).font(.system(size: 11)).foregroundColor(.secondary).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var figures: some View {
        let metrics = w.metrics ?? []
        if isSmall { if let m = metrics.first { metric(m, 30) } }
        else {
            ForEach(Array(stride(from: 0, to: metrics.count, by: 2)), id: \.self) { i in
                HStack(alignment: .top, spacing: 12) {
                    metric(metrics[i], 22)
                    if i + 1 < metrics.count { metric(metrics[i + 1], 22) }
                }
            }
            if let c = w.chart { chart(c) }
            if let l = w.list { table(l) }
        }
    }

    private func chart(_ c: DeskChart) -> some View {
        let top = max(1, c.points.map { $0.value }.max() ?? 1)
        return VStack(alignment: .leading, spacing: 6) {
            if c.title != w.title { heading(c.title) }
            ForEach(Array(c.points.enumerated()), id: \.offset) { _, p in
                HStack(spacing: 8) {
                    Text(p.label).foregroundColor(.secondary).lineLimit(1).frame(width: 104, alignment: .leading)
                    if c.show == "table" { Spacer(minLength: 0) } else {
                        GeometryReader { g in
                            Capsule().fill(blue).frame(width: max(2, g.size.width * CGFloat(max(0, p.value) / top)))
                        }.frame(height: 8)
                    }
                    Text(p.text).fontWeight(.semibold).monospacedDigit().lineLimit(1).fixedSize()
                }.font(.system(size: 12))
            }
        }
    }

    private func table(_ l: DeskList) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if l.title != w.title { heading(l.title) }
            Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 6) {
                GridRow { ForEach(Array(l.head.enumerated()), id: \.offset) { _, s in Text(s).foregroundColor(.secondary).lineLimit(1) } }
                ForEach(Array(l.rows.enumerated()), id: \.offset) { _, r in
                    GridRow { ForEach(Array(r.enumerated()), id: \.offset) { _, s in Text(s).lineLimit(1) } }
                }
            }.font(.system(size: 12))
            if l.total > l.rows.count { note(Words.t("\(l.rows.count) sur \(l.total)", "\(l.rows.count) of \(l.total)")) }
        }
    }

    private func heading(_ s: String) -> some View { Text(s).font(.system(size: 12, weight: .semibold)).lineLimit(1) }
}

/// The whole card moves its window; a right click opens the app's menu for it.
final class DeskHost: NSHostingView<DeskCard> {
    var onMenu: (() -> NSMenu)?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
    override func menu(for event: NSEvent) -> NSMenu? { onMenu?() }
}

final class DeskWindow: NSPanel {
    let host: DeskHost
    init(_ card: DeskCard) {
        host = DeskHost(rootView: card)
        super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        contentView = host
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        // Over the icons of the desktop, behind every window, on every space.
        level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1)
        collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
    }
}

// MARK: - The set of them

final class Desktop: NSObject, NSWindowDelegate {
    private let base: URL
    private let session: URLSession
    private let onOpen: () -> Void
    /// False for `--desktopcheck`: nothing is shown and no choice of the person is read or written.
    private let real: Bool
    private(set) var widgets: [DeskWidget] = []
    private var css: String?
    private let painter = Painter()
    private var look: NSKeyValueObservation?
    private(set) var windows: [String: DeskWindow] = [:]
    private(set) var running = false
    private var lastRead = Date.distantPast
    private var asking = false
    private var placing = false

    init(base: URL, session: URLSession, real: Bool = true, onOpen: @escaping () -> Void) {
        self.base = base
        self.session = session
        self.real = real
        self.onOpen = onOpen
        super.init()
        painter.onPicture = { [weak self] in self?.draw() }
        look = NSApp.observe(\.effectiveAppearance) { [weak self] _, _ in DispatchQueue.main.async { if self?.isOn == true { self?.draw() } } }
        if real { NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: NSApplication.didChangeScreenParametersNotification, object: nil) }
    }

    // MARK: What the person chose

    private let onKey = "desktopOn", hiddenKey = "desktopHidden", placesKey = "desktopPlaces"
    var isOn: Bool { real ? UserDefaults.standard.bool(forKey: onKey) : true }
    private var hidden: [String] { real ? UserDefaults.standard.stringArray(forKey: hiddenKey) ?? [] : [] }
    private var places: [String: String] { real ? UserDefaults.standard.dictionary(forKey: placesKey) as? [String: String] ?? [:] : [:] }

    func set(on: Bool) {
        UserDefaults.standard.set(on, forKey: onKey)
        UserDefaults.standard.removeObject(forKey: hiddenKey)
        if on { start() } else {
            widgets = []
            try? FileManager.default.removeItem(at: file)
            draw()
        }
    }

    // MARK: The figures

    /// The last answer, beside the app's token in the DSH folder.
    private var file: URL {
        let home = ProcessInfo.processInfo.environment["DSH_HOME"] ?? (NSHomeDirectory() + "/.dsh")
        return URL(fileURLWithPath: home + "/kybernos/pulse/desktop-widgets.json")
    }

    /// At the start, and when the person switches them on: the last figures at once, the new ones when Kybernos answers.
    func start() {
        if isOn { check { _ in } }
    }

    /// For `--desktopcheck`: the saved figures, then one read; whether Kybernos answered.
    func check(_ done: @escaping (Bool) -> Void) {
        if let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode(DeskAnswer.self, from: data) { widgets = saved.widgets ?? []; css = saved.css }
        draw()
        read { live in self.painter.whenIdle { done(live) } }
    }

    /// Called at each pass of the app: the figures once a minute, at once when Kybernos comes back; the age when Kybernos stops.
    func tick(running now: Bool) {
        guard isOn else { running = now; return }
        let changed = now != running
        running = now
        if now && (changed || Date().timeIntervalSince(lastRead) >= 60) { read() }
        else if changed || (!now && Date().timeIntervalSince(lastRead) >= 60) { lastRead = Date(); draw() }
    }

    private func read(_ done: ((Bool) -> Void)? = nil) {
        guard !asking, let token = readHelperToken() else { done?(false); return }
        asking = true
        lastRead = Date()
        var request = URLRequest(url: base.appendingPathComponent("kybernos-pulse/widgets"))
        request.setValue(token, forHTTPHeaderField: "X-Kybernos-Helper-Token")
        session.dataTask(with: request) { [weak self] data, response, _ in
            var answer: DeskAnswer?
            if let data = data, (response as? HTTPURLResponse)?.statusCode == 200 { answer = try? JSONDecoder().decode(DeskAnswer.self, from: data) }
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.asking = false
                // Switched off meanwhile: nothing is kept.
                guard self.isOn else { done?(false); return }
                if let fresh = answer?.widgets {
                    self.running = true
                    self.widgets = deskMerge(self.widgets, fresh)
                    self.css = answer?.css ?? self.css
                    self.save()
                }
                self.draw()
                done?(answer?.widgets != nil)
            }
        }.resume()
    }

    private func save() {
        guard let data = try? JSONEncoder().encode(DeskAnswer(widgets: widgets, css: css)) else { return }
        // Written aside with its rights, then put in place: never readable by someone else, never half written.
        let aside = file.deletingLastPathComponent().appendingPathComponent(".desktop-widgets-\(getpid()).tmp")
        guard FileManager.default.createFile(atPath: aside.path, contents: data, attributes: [.posixPermissions: 0o600]) else { return }
        if rename(aside.path, file.path) != 0 { try? FileManager.default.removeItem(at: aside) }
    }

    // MARK: The windows

    private func draw() {
        let seen = widgets.filter { !hidden.contains($0.id) }
        for (id, w) in windows where !seen.contains(where: { $0.id == id }) { w.orderOut(nil); windows[id] = nil }
        let now = Date().timeIntervalSince1970 * 1000
        let dark = NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        painter.keep(only: seen.map { $0.id })
        for w in seen {
            var card = DeskCard(w: w, running: running, now: now)
            if w.status == "ready", let html = w.html, let css = css {
                card.picture = painter.picture(Painter.Job(id: w.id, html: html.replacingOccurrences(of: "%FOOT%", with: ""), css: css, size: Painter.size(w.size), dark: dark))
            }
            let window: DeskWindow
            if let known = windows[w.id] { window = known; window.host.rootView = card } else {
                window = DeskWindow(card)
                window.delegate = self
                window.identifier = NSUserInterfaceItemIdentifier(w.id)
                window.host.onMenu = { [weak self] in self?.menu(for: w.id) ?? NSMenu() }
                windows[w.id] = window
            }
        }
        arrange(seen.map { $0.id })
        if real { for w in seen { if let window = windows[w.id], !window.isVisible { window.orderFrontRegardless() } } }
    }

    /// Each window where the person left it; the others in columns from the top right corner, without covering one another.
    private func arrange(_ ids: [String]) {
        guard let area = (NSScreen.screens.first ?? NSScreen.main)?.visibleFrame else { return }
        placing = true
        defer { placing = false }
        let saved = places
        var taken: [NSRect] = []
        var waiting: [(DeskWindow, NSSize)] = []
        for id in ids {
            guard let window = windows[id] else { continue }
            let size = window.host.fittingSize
            if let text = saved[id], case let p = NSPointFromString(text) {
                // The place is the top left corner: a widget that grows does not climb.
                let frame = NSRect(x: p.x, y: p.y - size.height, width: size.width, height: size.height)
                if NSScreen.screens.contains(where: { $0.visibleFrame.intersection(frame).width >= 60 && $0.visibleFrame.intersection(frame).height >= 40 }) {
                    window.setFrame(frame, display: true)
                    taken.append(frame)
                    continue
                }
            }
            waiting.append((window, size))
        }
        let gap: CGFloat = 14
        for (window, size) in waiting {
            var frame = NSRect(x: area.maxX - gap - size.width, y: area.maxY - gap - size.height, width: size.width, height: size.height)
            var spots = 0
            while let hit = taken.first(where: { $0.insetBy(dx: -gap + 1, dy: -gap + 1).intersects(frame) }), spots < 200 {
                spots += 1
                frame.origin.y = hit.minY - gap - size.height
                if frame.minY < area.minY { frame.origin = NSPoint(x: hit.minX - gap - size.width, y: area.maxY - gap - size.height) }
            }
            if frame.minX < area.minX { frame.origin = NSPoint(x: area.minX + gap, y: max(area.minY, area.maxY - gap - size.height)) }
            window.setFrame(frame, display: true)
            taken.append(frame)
        }
    }

    @objc private func screensChanged() { if isOn { draw() } }

    func windowDidMove(_ notification: Notification) {
        guard real, !placing, let window = notification.object as? DeskWindow, let id = window.identifier?.rawValue else { return }
        var all = places.filter { key, _ in widgets.contains { $0.id == key } }
        all[id] = NSStringFromPoint(NSPoint(x: window.frame.minX, y: window.frame.maxY))
        UserDefaults.standard.set(all, forKey: placesKey)
    }

    // MARK: The menu of a widget

    private func menu(for id: String) -> NSMenu {
        let m = NSMenu()
        m.autoenablesItems = false
        let open = NSMenuItem(title: Words.t("Ouvrir Kybernos", "Open Kybernos"), action: #selector(openIt), keyEquivalent: "")
        open.target = self
        open.isEnabled = running
        m.addItem(open)
        let off = NSMenuItem(title: Words.t("Retirer du bureau", "Remove from the desktop"), action: #selector(hideIt(_:)), keyEquivalent: "")
        off.target = self
        off.representedObject = id
        m.addItem(off)
        return m
    }

    @objc private func openIt() { onOpen() }

    @objc private func hideIt(_ item: NSMenuItem) {
        guard let id = item.representedObject as? String else { return }
        UserDefaults.standard.set(Array(Set(hidden + [id])), forKey: hiddenKey)
        draw()
    }
}

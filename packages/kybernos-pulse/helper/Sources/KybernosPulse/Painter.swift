import AppKit
import WebKit

// A widget with a style is drawn by the plugin itself, as a small page without any script (kybernos-adaptive-ui, `html` and `css`). One web view nobody sees turns each
// page into a picture, and the window of the desktop shows the picture: one drawing for every screen, and no web view left open per widget.
final class Painter: NSObject, WKNavigationDelegate {
    struct Job: Equatable {
        let id: String, html: String, css: String, size: CGSize, dark: Bool
    }
    private(set) var pictures: [String: (job: Job, image: NSImage)] = [:]
    private var queue: [Job] = []
    private var current: Job?
    private var web: WKWebView?
    private var waiting: [() -> Void] = []
    var onPicture: (() -> Void)?

    static func size(_ name: String) -> CGSize {
        name == "small" ? CGSize(width: 170, height: 170) : CGSize(width: 364, height: name == "medium" ? 170 : 382)
    }

    /// The picture of this very page, or the last one of the widget while the new one is being made.
    func picture(_ job: Job) -> NSImage? {
        let known = pictures[job.id]
        if known?.job != job && current != job && !queue.contains(job) {
            queue.removeAll { $0.id == job.id }
            queue.append(job)
            DispatchQueue.main.async { self.next() }
        }
        return known?.job.size == job.size ? known?.image : nil
    }

    func keep(only ids: [String]) {
        pictures = pictures.filter { ids.contains($0.key) }
        queue.removeAll { !ids.contains($0.id) }
    }

    /// Calls back when every picture asked for is made.
    func whenIdle(_ done: @escaping () -> Void) {
        if current == nil && queue.isEmpty { done() } else { waiting.append(done) }
    }

    private func next() {
        guard current == nil else { return }
        guard !queue.isEmpty else {
            web = nil
            let all = waiting
            waiting = []
            all.forEach { $0() }
            return
        }
        let job = queue.removeFirst()
        current = job
        let view = web ?? make()
        web = view
        view.appearance = NSAppearance(named: job.dark ? .darkAqua : .aqua)
        view.frame = CGRect(origin: .zero, size: job.size)
        let sheet = "html,body{margin:0;padding:0;background:transparent;overflow:hidden;font-family:-apple-system,system-ui,sans-serif}.kf-bare .kf{border-radius:22px}" + job.css
        view.loadHTMLString("<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\"><meta name=\"color-scheme\" content=\"light dark\"><style>\(sheet)</style><body>\(job.html)</body>", baseURL: nil)
    }

    private func make() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.setValue(false, forKey: "drawsBackground")
        view.navigationDelegate = self
        return view
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let job = current else { return }
        let shot = WKSnapshotConfiguration()
        shot.rect = CGRect(origin: .zero, size: job.size)
        shot.snapshotWidth = NSNumber(value: Double(job.size.width))
        webView.takeSnapshot(with: shot) { [weak self] image, _ in
            if let image = image { self?.pictures[job.id] = (job, image) }
            self?.finish()
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { web = nil; finish() }
    /// The page is the widget and nothing else: no address is ever followed.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.absoluteString == "about:blank" ? .allow : .cancel)
    }

    private func finish() {
        current = nil
        onPicture?()
        next()
    }
}

import AVFoundation
import SwiftUI
import WebKit

@main
struct TasmeeApp: App {
    init() {
        // Lets recitation audio play when the ring switch is on silent.
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(uiColor: .tasmeeBackground).ignoresSafeArea()
                WebView()
            }
        }
    }
}

extension UIColor {
    /// Same as --bg in styles.css.
    static let tasmeeBackground = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 13 / 255, green: 20 / 255, blue: 34 / 255, alpha: 1)
            : UIColor(red: 230 / 255, green: 235 / 255, blue: 243 / 255, alpha: 1)
    }
}

/// Shows the web app that is bundled inside this app.
struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(BundledFiles(), forURLScheme: "tasmee")
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.add(context.coordinator, name: "speech")
        if let url = Bundle.main.url(forResource: "native-speech", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            configuration.userContentController.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.isOpaque = false
        view.backgroundColor = .tasmeeBackground
        view.uiDelegate = context.coordinator
        context.coordinator.attach(to: view)
        view.load(URLRequest(url: URL(string: "tasmee://app/index.html")!))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKUIDelegate {
        private let listener = SpeechListener()

        func attach(to view: WKWebView) {
            listener.send = { [weak view] event in
                guard let data = try? JSONSerialization.data(withJSONObject: event),
                      let json = String(data: data, encoding: .utf8) else { return }
                view?.evaluateJavaScript("window.tasmeeSpeechEvent(\(json))")
            }
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            switch message.body as? String {
            case "start": listener.start()
            case "stop": listener.stop()
            default: break
            }
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            guard let presenter = webView.window?.rootViewController else { return completionHandler(false) }
            presenter.present(alert, animated: true)
        }
    }
}

/// Serves the files in the bundled `www` folder at tasmee://app/.
final class BundledFiles: NSObject, WKURLSchemeHandler {
    private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "json": "application/json"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let root = Bundle.main.bundleURL.appendingPathComponent("www").standardizedFileURL
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        let type = types[file.pathExtension] ?? "application/octet-stream"
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": "\(type); charset=utf-8", "Content-Length": String(data.count)])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

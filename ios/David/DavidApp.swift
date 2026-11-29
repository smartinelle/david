import SwiftUI
import WebKit
import SafariServices
import CryptoKit

@main
struct DavidApp: App {
    var body: some Scene {
        WindowGroup { CoachView().ignoresSafeArea(.keyboard) }
    }
}

struct CoachView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CoachController { CoachController() }
    func updateUIViewController(_ controller: CoachController, context: Context) {}
}

final class CoachController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let sensors = WorkoutSensors()
    private let liveVoice = LiveVoice()
    private var web: WKWebView!
    private let retry = UIButton(type: .system)
    private var backend: URL?
    private var pin = ""
    private var pairing = ""

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(self,name:"sensors")
        config.userContentController.add(self,name:"stravaLogin")
        #if !DEBUG
        config.userContentController.add(self,name:"liveVoice")
        #endif
        web = WKWebView(frame: .zero, configuration: config)
        sensors.web=web; sensors.host=self
        liveVoice.web=web; liveVoice.sensors=sensors
        web.navigationDelegate = self
        web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        retry.setTitle("Reconnect to David", for: .normal)
        retry.addTarget(self, action: #selector(connect), for: .touchUpInside)
        retry.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(retry)
        NSLayoutConstraint.activate([
            retry.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            retry.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
        #if DEBUG
        if let path = Bundle.main.url(forResource: "DevConfig", withExtension: "plist"),
           let data = try? Data(contentsOf: path),
           let values = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: String] {
            backend = URL(string: values["backend"] ?? "")
            pin = values["certificateSHA256"] ?? ""
            pairing = values["pairing"] ?? ""
        }
        #else
        if let origin = Bundle.main.object(forInfoDictionaryKey: "DavidBackendOrigin") as? String {
            backend = URL(string: origin)
        }
        #endif
        sensors.backend = backend
        connect()
    }

    @objc private func connect() {
        guard let url = backend, url.scheme == "https" else {
            retry.setTitle("Prepare the phone build on your Mac.", for: .normal)
            return
        }
        retry.isHidden = true
        var request = URLRequest(url: url)
        #if DEBUG
        request.setValue("Bearer " + pairing, forHTTPHeaderField: "Authorization")
        #endif
        web.load(request)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, isBackend(message.frameInfo.request.url),
            let command=message.body as? [String:Any] else{return}
        if message.name == "stravaLogin", presentedViewController == nil,
           let login = URL(string: "https://www.strava.com/login") {
            present(SFSafariViewController(url: login), animated: true)
            return
        }
        if message.name == "sensors" { sensors.handle(command) }
        if message.name == "liveVoice", let backend { liveVoice.handle(command, backend: backend) }
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if webView.url?.path == "/api/access" { liveVoice.signedOut() }
    }

    /// Same origin as the configured backend. An explicit :443 and no port are the same origin.
    private func isBackend(_ url: URL?) -> Bool {
        guard let url, let backend, url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(), host == backend.host?.lowercased() else { return false }
        return (url.port ?? 443) == (backend.port ?? 443)
    }

    /// Every page of the backend may load in the web view, including the sign-in page
    /// (/api/access) the page opens after a 401 and the form post back to it.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(isBackend(action.request.url) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge,
                 completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        #if DEBUG
        let space = challenge.protectionSpace
        guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              space.host == backend?.host, space.port == backend?.port,
              let trust = space.serverTrust,
              let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let leaf = chain.first else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        let digest = SHA256.hash(data: SecCertificateCopyData(leaf) as Data)
        let matches = digest.map { String(format: "%02x", $0) }.joined() == pin
        completionHandler(matches ? .useCredential : .cancelAuthenticationChallenge,
                          matches ? URLCredential(trust: trust) : nil)
        #else
        completionHandler(.performDefaultHandling, nil)
        #endif
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let local = origin.protocol == "https" && origin.host == backend?.host && (origin.port == (backend?.port ?? 443) || (origin.port == 0 && backend?.port == nil))
        decisionHandler(local && frame.isMainFrame && type == .microphone ? .prompt : .deny)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry.isHidden = false }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry.isHidden = false }
    }
}

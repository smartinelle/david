import AVFoundation
import WebKit

/// The phone owns capture, turn-taking and playback while a live session is open.
/// WebKit only renders the conversation, so locking the screen does not end it.
@MainActor
final class LiveVoice: NSObject, AVAudioPlayerDelegate {
    weak var web: WKWebView?
    weak var sensors: WorkoutSensors?
    private var backend: URL?
    private var cookie = ""
    private var coach = ""
    private var sport = "run"
    private var chatStartedAt: Double?
    private var generation = UUID()
    private var socket: URLSessionWebSocketTask?
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayer?
    private var job: Task<Void, Never>?
    private var setupTimeout: Task<Void, Never>?
    private var words: [String] = []
    private var flushID = 0
    private var awaitingFlush = false
    private var outstandingFrames = 0
    private var microphoneBytes = Data()
    private var echoCancelled = false
    private var state = "off"
    private var lastError: String?
    private var pending: [[String: Any]] = []
    private var listeningDuringPlayback: Bool { player?.isPlaying == true && echoCancelled }

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
    }

    @objc private func interrupted(_ note: Notification) {
        if state != "off", (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
            stop("Audio was interrupted. Tap the voice button to reconnect.")
        }
    }

    @objc private func routeChanged(_ note: Notification) {
        if state != "off", (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt) == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
            stop("Audio device disconnected. Tap the voice button to reconnect.")
        }
    }

    func handle(_ command: [String: Any], backend: URL) {
        switch command["action"] as? String {
        case "start":
            guard state == "off", let coach = command["coach"] as? String, !coach.isEmpty else { return }
            self.backend = backend
            self.coach = coach
            self.chatStartedAt = command["chatStartedAt"] as? Double
            sport = command["sport"] as? String == "ride" ? "ride" : "run"
            lastError = nil
            generation = UUID()
            let id = generation
            setState("connecting")
            job = Task {
                do {
                    guard await AVAudioApplication.requestRecordPermission() else {
                        throw failure("Allow microphone access in Settings to start voice.")
                    }
                    guard let web, id == generation else { return }
                    let cookies = await web.configuration.websiteDataStore.httpCookieStore.allCookies()
                    guard id == generation else { return }
                    guard let login = cookies.first(where: { $0.name == "__Host-david" && $0.domain == backend.host && $0.isSecure }) else {
                        throw failure("Reopen David and sign in to start voice.")
                    }
                    cookie = HTTPCookie.requestHeaderFields(with: [login])["Cookie"] ?? ""
                    try startAudio(id)
                    let grant = try await request("api/voice-token", [:])
                    guard id == generation else { return }
                    guard let token = try json(grant)["token"] as? String else { throw failure("Voice recognition unavailable.") }
                    var url = URLComponents(string: "wss://api.gradium.ai/api/speech/asr")!
                    url.queryItems = [URLQueryItem(name: "token", value: token)]
                    let ws = URLSession.shared.webSocketTask(with: url.url!)
                    socket = ws
                    ws.resume()
                    try await ws.send(.string(try encode(["type":"setup", "model_name":"default", "input_format":"pcm", "json_config":["language":"any"]])))
                    setupTimeout = Task {
                        try? await Task.sleep(nanoseconds: 12_000_000_000)
                        if !Task.isCancelled, id == generation, state == "connecting" { stop("Voice connection timed out. Tap the voice button to retry.") }
                    }
                    while id == generation {
                        let message = try await ws.receive()
                        guard id == generation else { return }
                        if case .string(let text) = message { try await received(json(Data(text.utf8)), id: id) }
                    }
                } catch {
                    if id == generation { stop(error.localizedDescription) }
                }
            }
        case "stop": stop()
        case "sync": sync()
        case "ack":
            if let id = command["id"] as? String { pending.removeAll { $0["id"] as? String == id } }
        default: break
        }
    }

    private func startAudio(_ id: UUID) throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true)
        let engine = AVAudioEngine()
        self.engine = engine
        let input = engine.inputNode
        try? input.setVoiceProcessingEnabled(true)
        echoCancelled = input.isVoiceProcessingEnabled
        let format = input.outputFormat(forBus: 0)
        guard format.channelCount > 0, format.sampleRate > 0,
              let pcm = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 24000, channels: 1, interleaved: false),
              let converter = AVAudioConverter(from: format, to: pcm) else { throw failure("Microphone unavailable.") }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
            let size = AVAudioFrameCount(ceil(Double(buffer.frameLength) * 24000 / format.sampleRate)) + 32
            guard let out = AVAudioPCMBuffer(pcmFormat: pcm, frameCapacity: size) else { return }
            var supplied = false
            let result = converter.convert(to: out, error: nil) { _, status in
                if supplied { status.pointee = .noDataNow; return nil }
                supplied = true
                status.pointee = .haveData
                return buffer
            }
            guard result != .error, out.frameLength > 0, let samples = out.int16ChannelData else { return }
            let data = Data(bytes: samples[0], count: Int(out.frameLength) * 2)
            DispatchQueue.main.async { self?.sendAudio(data, id: id) }
        }
        engine.prepare()
        try engine.start()
    }

    private func sendAudio(_ data: Data, id: UUID) {
        guard id == generation, let socket, !awaitingFlush, state == "listen" || listeningDuringPlayback else { return }
        microphoneBytes.append(data)
        while microphoneBytes.count >= 3840 {
            let frame = Data(microphoneBytes.prefix(3840))
            microphoneBytes.removeFirst(3840)
            sendFrame(frame, socket: socket, id: id)
            if generation != id { return }
        }
    }

    private func sendFrame(_ data: Data, socket: URLSessionWebSocketTask, id: UUID) {
        guard outstandingFrames < 45 else { stop("Voice connection stalled. Tap the voice button to retry."); return }
        outstandingFrames += 1
        let text = "{\"type\":\"audio\",\"audio\":\"" + data.base64EncodedString() + "\"}"
        socket.send(.string(text)) { [weak self] error in
            DispatchQueue.main.async {
                guard let self, self.generation == id else { return }
                self.outstandingFrames -= 1
                if error != nil { self.stop("Voice connection interrupted. Tap the voice button to retry.") }
            }
        }
    }

    private func received(_ msg: [String: Any], id: UUID) async throws {
        switch msg["type"] as? String {
        case "ready":
            setupTimeout?.cancel()
            setState("listen")
        case "error": throw failure("Gradium recognition failed. Tap the voice button to reconnect.")
        case "text":
            guard let text = msg["text"] as? String, !text.isEmpty, state == "listen" || listeningDuringPlayback else { return }
            if listeningDuringPlayback { player?.stop(); player = nil; setState("listen") }
            if words.isEmpty { emit(["type":"speech"]) }
            words.append(text)
        case "step":
            guard state == "listen", !words.isEmpty, !awaitingFlush, let vad = msg["vad"] as? [[String: Any]],
                  vad.count > 2, (vad[2]["inactivity_prob"] as? Double ?? 0) > 0.65 else { return }
            awaitingFlush = true
            flushID += 1
            try await socket?.send(.string(try encode(["type":"flush","flush_id":flushID])))
        case "flushed":
            guard awaitingFlush, msg["flush_id"] as? Int == flushID else { return }
            awaitingFlush = false
            let transcript = words.joined(separator: " ")
            words = []
            setState("reply")
            // Include samples journaled since the web view went to sleep.
            if let sensors, let batch = sensors.voiceSamples() {
                let saved = try? await request("api/workout", batch)
                guard id == generation else { return }
                if saved != nil { sensors.acknowledgeVoiceSamples(batch) }
            }
            let turnID = UUID().uuidString.lowercased()
            var body: [String:Any] = ["coach":coach, "selectedSport":sport, "turnId":turnID, "text":transcript,
                                      "deferIllustration":true, "live":sensors?.voiceReadings() ?? [:]]
            body["chatStartedAt"] = chatStartedAt
            let answer = try await request("api/turn", body)
            guard id == generation else { return }
            let turn = try json(answer)
            guard let reply = turn["reply"] as? String else { throw failure("The coach could not answer.") }
            if let record = turn["startedWorkout"] as? [String:Any] { sensors?.startFromVoice(record) }
            let event: [String:Any] = ["type":"turn","id":turnID,"message":transcript,"answer":turn]
            pending.append(event)
            emit(event)
            let audio = try await request("api/tts", ["text":reply, "voiceId":turn["voiceId"] ?? "", "style":turn["voiceStyle"] ?? "", "coach":coach, "format":"wav"])
            guard id == generation else { return }
            let sound = try AVAudioPlayer(data: audio)
            player = sound
            sound.delegate = self
            guard sound.play() else { throw failure("Gradium audio couldn’t play. Tap Listen in the chat to retry.") }
            setState("speaking")
        default: break
        }
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard player === self.player, state != "off" else { return }
        self.player = nil
        if flag { setState("listen") } else { stop("Audio playback was interrupted.") }
    }

    private func request(_ path: String, _ body: [String: Any]) async throws -> Data {
        guard let backend, !cookie.isEmpty else { throw failure("Open David and sign in.") }
        var req = URLRequest(url: backend.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.timeoutInterval = 50
        req.httpShouldHandleCookies = false
        req.setValue(cookie, forHTTPHeaderField: "Cookie")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: req)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw failure((try? json(data)["error"] as? String) ?? "Coach connection failed. Tap the voice button to retry.")
        }
        return data
    }

    private func failure(_ message: String) -> NSError {
        NSError(domain: "DavidVoice", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
    private func json(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String:Any] else { throw failure("Invalid coach response.") }
        return object
    }
    private func encode(_ value: [String: Any]) throws -> String {
        String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
    }
    private func setState(_ next: String) {
        state = next
        emit(["type":"state","state":next])
    }
    private func emit(_ event: [String:Any]) {
        guard UIApplication.shared.applicationState == .active else { return }
        web?.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('david-voice',{detail:event}))", arguments: ["event":event], in: nil, in: .page) { _ in }
    }
    func sync() {
        guard UIApplication.shared.applicationState == .active else { return }
        emit(["type":"state","state":state])
        if let lastError { emit(["type":"error","message":lastError]); self.lastError = nil }
        for event in pending { emit(event) }
    }
    func signedOut() {
        pending.removeAll()
        lastError = nil
        stop()
    }

    func stop(_ message: String? = nil) {
        let wasActive = state != "off"
        generation = UUID()
        job?.cancel(); job = nil
        setupTimeout?.cancel(); setupTimeout = nil
        socket?.cancel(with: .goingAway, reason: nil); socket = nil
        engine?.stop()
        engine = nil
        player?.stop(); player = nil
        if wasActive { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
        words = []; microphoneBytes.removeAll(); awaitingFlush = false; outstandingFrames = 0; cookie = ""
        setState("off")
        if let message { lastError = message; sync() }
    }
}

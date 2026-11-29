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
    /// The runner muted the microphone: capture keeps running but only silence is sent,
    /// so the recognizer stays connected and a half-spoken turn still ends on silence.
    private var muted = false
    private var state = "off"
    private var lastError: String?
    private var pending: [[String: Any]] = []
    private var firstWordAt: Date?
    private var flushTimeout: Task<Void, Never>?
    /// Turn-taking matches the web page: half duplex. The runner is not heard while the
    /// coach thinks or speaks, so a speaker (or a phone without echo cancellation)
    /// never makes the coach answer its own voice. Listening resumes after playback.
    private var listeningDuringPlayback: Bool { false }
    /// Same thresholds as public/voice.js.
    private enum Turn {
        static let endOfTurn = 0.6
        static let flushTimeout: UInt64 = 2_500_000_000
        static let maxUtterance: TimeInterval = 40
    }

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
    }

    @objc private func interrupted(_ note: Notification) {
        if state != "off", (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
            stop("Audio was interrupted. Tap the mic to reconnect.")
        }
    }

    @objc private func routeChanged(_ note: Notification) {
        if state != "off", (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt) == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
            stop("Audio device disconnected. Tap the mic to reconnect.")
        }
    }

    func handle(_ command: [String: Any], backend: URL) {
        switch command["action"] as? String {
        case "start":
            guard let coach = command["coach"] as? String, !coach.isEmpty else { return }
            let chat = command["chatStartedAt"] as? Double
            if state != "off" {
                // Already running for this coach and chat.
                if coach == self.coach && chat == chatStartedAt { return }
                // Another coach or chat: end this session so the new one really uses it.
                stop()
            }
            self.backend = backend
            self.coach = coach
            self.chatStartedAt = chat
            muted = command["muted"] as? Bool ?? false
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
                    let grant = try await request("api/voice-token", [:], timeout: Timeout.token)
                    guard id == generation else { return }
                    guard let token = try json(grant)["token"] as? String else { throw failure("Live voice isn't available right now. Type your message instead.") }
                    var url = URLComponents(string: "wss://api.gradium.ai/api/speech/asr")!
                    url.queryItems = [URLQueryItem(name: "token", value: token)]
                    let ws = URLSession.shared.webSocketTask(with: url.url!)
                    socket = ws
                    ws.resume()
                    try await ws.send(.string(try encode(["type":"setup", "model_name":"default", "input_format":"pcm", "json_config":["language":"any"]])))
                    setupTimeout = Task {
                        try? await Task.sleep(nanoseconds: 12_000_000_000)
                        if !Task.isCancelled, id == generation, state == "connecting" { stop("Voice connection timed out. Tap the mic to try again.") }
                    }
                    while id == generation {
                        let message = try await ws.receive()
                        guard id == generation else { return }
                        if case .string(let text) = message { try await received(json(Data(text.utf8)), id: id) }
                    }
                } catch {
                    if id == generation { stop(runnerMessage(for: error)) }
                }
            }
        case "stop": stop()
        case "mute":
            muted = command["muted"] as? Bool ?? false
            if muted { microphoneBytes.removeAll() }
        case "context":
            // The page keeps a running session on its current chat and sport.
            if let chat = command["chatStartedAt"] as? Double { chatStartedAt = chat }
            if let next = command["sport"] as? String { sport = next == "ride" ? "ride" : "run" }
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
        microphoneBytes.append(muted ? Data(count: data.count) : data)
        while microphoneBytes.count >= 3840 {
            let frame = Data(microphoneBytes.prefix(3840))
            microphoneBytes.removeFirst(3840)
            sendFrame(frame, socket: socket, id: id)
            if generation != id { return }
        }
    }

    private func sendFrame(_ data: Data, socket: URLSessionWebSocketTask, id: UUID) {
        guard outstandingFrames < 45 else { stop("Voice connection stalled. Tap the mic to try again."); return }
        outstandingFrames += 1
        let text = "{\"type\":\"audio\",\"audio\":\"" + data.base64EncodedString() + "\"}"
        socket.send(.string(text)) { [weak self] error in
            DispatchQueue.main.async {
                guard let self, self.generation == id else { return }
                self.outstandingFrames -= 1
                if error != nil { self.stop("Voice connection interrupted. Tap the mic to reconnect.") }
            }
        }
    }

    private func received(_ msg: [String: Any], id: UUID) async throws {
        switch msg["type"] as? String {
        case "ready":
            setupTimeout?.cancel()
            setState("listen")
        case "error": throw failure("Voice recognition stopped. Tap the mic to reconnect.")
        case "text":
            guard let text = msg["text"] as? String, !text.isEmpty, state == "listen" || listeningDuringPlayback else { return }
            let first = words.isEmpty
            if first { firstWordAt = Date() }
            words.append(text)
            // The words so far, so the runner sees they were understood while still talking.
            emit(["type":"speech","text":words.joined(separator: " "),"more":!first])
        case "step":
            guard state == "listen", !words.isEmpty, !awaitingFlush, let vad = msg["vad"] as? [[String: Any]] else { return }
            let horizon = vad.count > 2 ? vad[2] : vad.last
            let ended = (horizon?["inactivity_prob"] as? Double ?? 0) > Turn.endOfTurn
            let tooLong = firstWordAt.map { Date().timeIntervalSince($0) > Turn.maxUtterance } ?? false
            guard ended || tooLong else { return }
            awaitingFlush = true
            flushID += 1
            let sent = flushID
            // If the recognizer never confirms the flush, answer what was heard anyway.
            flushTimeout?.cancel()
            flushTimeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: Turn.flushTimeout)
                guard let self, !Task.isCancelled, id == self.generation, self.awaitingFlush, self.flushID == sent else { return }
                await self.answer(id: id)
            }
            try await socket?.send(.string(try encode(["type":"flush","flush_id":flushID])))
        case "flushed":
            guard awaitingFlush, msg["flush_id"] as? Int == flushID else { return }
            await answer(id: id)
        default: break
        }
    }

    /// The runner finished a turn: send it to the coach, show it, speak the reply, listen again.
    /// Only a lost sign-in or connection ends the session; a failed answer or failed speech
    /// is reported and the session keeps listening.
    private func answer(id: UUID) async {
        flushTimeout?.cancel(); flushTimeout = nil
        awaitingFlush = false
        firstWordAt = nil
        let transcript = words.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        words = []
        // Punctuation or noise only: no empty turn.
        guard transcript.rangeOfCharacter(from: .alphanumerics) != nil else { return }
        do {
            try await reply(to: String(transcript.prefix(1500)), id: id)
        } catch {
            if id == generation { stop(runnerMessage(for: error)) }
        }
    }

    private func reply(to transcript: String, id: UUID) async throws {
            setState("reply")
            let turnID = UUID().uuidString.lowercased()
            let turnCoach = coach
            // Show what was understood now; the answer can take several seconds.
            emit(["type":"transcript","id":turnID,"message":transcript,"coach":turnCoach])
            // Include samples journaled since the web view went to sleep.
            if let sensors, let batch = sensors.voiceSamples() {
                do {
                    _ = try await request("api/workout", batch, timeout: Timeout.workout)
                    guard id == generation else { return }
                    sensors.acknowledgeVoiceSamples(batch)
                } catch let refused as RequestFailure where refused.isRefused {
                    // Retrying cannot fix a batch the server refused; drop it so newer samples upload.
                    guard id == generation else { return }
                    sensors.acknowledgeVoiceSamples(batch)
                } catch {
                    guard id == generation else { return }
                }
            }
            var body: [String:Any] = ["coach":turnCoach, "selectedSport":sport, "turnId":turnID, "text":transcript,
                                      "deferIllustration":true, "live":sensors?.voiceReadings() ?? [:]]
            body["chatStartedAt"] = chatStartedAt
            let answer: Data
            do {
                answer = try await request("api/turn", body, timeout: Timeout.turn)
            } catch let failed as RequestFailure where failed.status != 401 {
                // The coach could not answer this one (busy, too long, bad input): say so and keep listening.
                guard id == generation else { return }
                emit(["type":"error","message":failed.message])
                setState("listen")
                return
            }
            guard id == generation else { return }
            guard let turn = try? json(answer), let reply = turn["reply"] as? String else {
                emit(["type":"error","message":"David couldn't answer just now. Try again."])
                setState("listen")
                return
            }
            if let record = turn["startedWorkout"] as? [String:Any] { sensors?.startFromVoice(record) }
            var event: [String:Any] = ["type":"turn","id":turnID,"message":transcript,"answer":turn,"coach":turnCoach]
            if let chatStartedAt { event["chatStartedAt"] = chatStartedAt }
            pending.append(event)
            emit(event)
            let voiceCoach = (turn["coachId"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? turnCoach
            do {
                let audio = try await request("api/tts", ["text":reply, "voiceId":turn["voiceId"] ?? "", "style":turn["voiceStyle"] ?? "", "coach":voiceCoach, "format":"wav"], timeout: Timeout.speech)
                guard id == generation else { return }
                let sound = try AVAudioPlayer(data: audio)
                player = sound
                sound.delegate = self
                guard sound.play() else { throw failure("Couldn’t play the reply.") }
                setState("speaking")
            } catch let failed as RequestFailure where failed.status == 401 {
                throw failed
            } catch {
                // The reply is already on screen; keep the conversation going without its
                // audio and without an error under a good answer (same as the web page).
                guard id == generation else { return }
                player = nil
                setState("listen")
            }
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard player === self.player, state != "off" else { return }
        self.player = nil
        if flag { setState("listen") } else { stop("Audio playback was interrupted.") }
    }

    /// Per-request timeouts, each a few seconds above the server's own worst case so the
    /// server's error message arrives before the phone gives up. Server side: a turn waits
    /// up to ~7 s for the database plus 30 s for the coach model (illustrations are
    /// deferred), speech synthesis up to 20 s, a voice token up to 8 s.
    private enum Timeout {
        static let turn: TimeInterval = 45
        static let speech: TimeInterval = 25
        static let token: TimeInterval = 15
        static let workout: TimeInterval = 15
    }

    /// An HTTP error from the David server, with its runner-safe message.
    private struct RequestFailure: LocalizedError {
        let status: Int
        let message: String
        var errorDescription: String? { message }
        /// The server refused this request itself; sending it again cannot succeed.
        var isRefused: Bool { (400..<500).contains(status) && ![401, 408, 429].contains(status) }
    }

    private func request(_ path: String, _ body: [String: Any], timeout: TimeInterval) async throws -> Data {
        guard let backend, !cookie.isEmpty else { throw failure("Reopen David and sign in to start voice.") }
        var req = URLRequest(url: backend.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.timeoutInterval = timeout
        req.httpShouldHandleCookies = false
        req.setValue(cookie, forHTTPHeaderField: "Cookie")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: req)
        } catch let error as URLError {
            throw failure(error.code == .timedOut
                ? "David took too long to answer. Tap the mic to try again."
                : "You're offline. Check your connection and tap the mic to try again.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let message = (try? json(data)["error"] as? String) ?? "David couldn't answer just now. Tap the mic to try again."
            throw RequestFailure(status: status, message: message)
        }
        return data
    }

    private func failure(_ message: String) -> NSError {
        NSError(domain: "DavidVoice", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
    /// Only David's own messages reach the runner; system errors get a plain sentence.
    private func runnerMessage(for error: Error) -> String {
        if let failed = error as? RequestFailure { return failed.message }
        let ns = error as NSError
        if ns.domain == "DavidVoice" { return ns.localizedDescription }
        if error is URLError { return "Voice connection interrupted. Tap the mic to reconnect." }
        return "Voice stopped unexpectedly. Tap the mic to try again."
    }
    private func json(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String:Any] else { throw failure("David couldn't answer just now. Tap the mic to try again.") }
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
        flushTimeout?.cancel(); flushTimeout = nil
        firstWordAt = nil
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

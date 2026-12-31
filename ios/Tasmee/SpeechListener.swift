import AVFoundation
import Speech

/// Listens in Arabic with Apple's speech recognition and reports what it hears to the web app.
///
/// Apple only gives a final result when a request ends, so each pause ends one request and starts
/// the next. The microphone keeps running in between, so no words are lost.
@MainActor
final class SpeechListener {
    var send: ([String: Any]) -> Void = { _ in }

    private static let pause: TimeInterval = 1.2
    private static let longestRequest: TimeInterval = 50 // Apple stops requests at about a minute.

    private let engine = AVAudioEngine()
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ar-SA"))
    private let feed = AudioFeed()
    private var task: SFSpeechRecognitionTask?
    private var generation = 0
    private var latest: [String] = []
    private var lastHeard = Date()
    private var requestStarted = Date()
    private var timer: Timer?
    private var wanted = false
    private var running = false
    private var quickFailures = 0

    func start() {
        guard !wanted else { return }
        wanted = true
        SFSpeechRecognizer.requestAuthorization { @Sendable [weak self] status in
            AVAudioSession.sharedInstance().requestRecordPermission { @Sendable microphone in
                Task { @MainActor in
                    guard let self, self.wanted else { return }
                    guard status == .authorized, microphone else { return self.fail("not-allowed") }
                    self.begin()
                }
            }
        }
    }

    func stop() {
        guard wanted else { return }
        commit()
        finish()
    }

    private func begin() {
        guard let recognizer else { return fail("language-not-supported") }
        guard recognizer.isAvailable else { return fail("network") }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetoothHFP])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let input = engine.inputNode, format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { return fail("audio-capture") }
            Self.connect(input, format: format, to: feed)
            engine.prepare()
            try engine.start()
        } catch {
            return fail("audio-capture")
        }
        running = true
        quickFailures = 0
        send(["type": "start"])
        beginRequest()
        timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in
            Task { @MainActor [weak self] in self?.tick() }
        }
    }

    /// Outside the main actor, because audio arrives on its own thread.
    private nonisolated static func connect(_ input: AVAudioInputNode, format: AVAudioFormat, to feed: AudioFeed) {
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in feed.append(buffer) }
    }

    private func beginRequest() {
        guard let recognizer else { return }
        generation += 1
        let current = generation
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.taskHint = .dictation
        latest = []
        requestStarted = Date()
        feed.replace(with: request)
        task = recognizer.recognitionTask(with: request) { @Sendable [weak self] result, error in
            let guesses = result?.transcriptions.prefix(4).map(\.formattedString) ?? []
            let isFinal = result?.isFinal ?? false, failed = error != nil
            Task { @MainActor in
                self?.received(guesses, isFinal: isFinal, failed: failed, from: current)
            }
        }
    }

    private func received(_ guesses: [String], isFinal: Bool, failed: Bool, from request: Int) {
        guard running, request == generation else { return } // a request that was already committed
        if let best = guesses.first, !best.isEmpty {
            if best != latest.first { lastHeard = Date() }
            latest = guesses
            quickFailures = 0
            if !isFinal { send(["type": "result", "guesses": guesses, "final": false]) }
        }
        guard isFinal || failed else { return }
        // Silence also ends a request with an error, so only repeated instant failures are real.
        if failed, latest.isEmpty, Date().timeIntervalSince(requestStarted) < 1 {
            quickFailures += 1
            if quickFailures > 4 { return fail("network") }
        }
        commit()
        beginRequest()
    }

    private func tick() {
        guard running else { return }
        let paused = !latest.isEmpty && Date().timeIntervalSince(lastHeard) > Self.pause
        guard paused || Date().timeIntervalSince(requestStarted) > Self.longestRequest else { return }
        commit()
        beginRequest()
    }

    /// Reports the current words as final and closes their request.
    private func commit() {
        let guesses = latest
        latest = []
        generation += 1
        feed.replace(with: nil)
        task?.cancel()
        task = nil
        if !guesses.isEmpty { send(["type": "result", "guesses": guesses, "final": true]) }
    }

    private func fail(_ reason: String) {
        send(["type": "error", "error": reason])
        finish()
    }

    private func finish() {
        wanted = false
        timer?.invalidate()
        timer = nil
        generation += 1
        feed.replace(with: nil)
        task?.cancel()
        task = nil
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        if running {
            running = false
            try? AVAudioSession.sharedInstance().setCategory(.playback)
        }
        send(["type": "end"])
    }
}

/// Hands microphone audio to whichever request is current. Used from the audio thread and the main thread.
final class AudioFeed: @unchecked Sendable {
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?

    func append(_ buffer: AVAudioPCMBuffer) {
        lock.lock(); defer { lock.unlock() }
        request?.append(buffer)
    }

    func replace(with next: SFSpeechAudioBufferRecognitionRequest?) {
        lock.lock(); defer { lock.unlock() }
        request?.endAudio()
        request = next
    }
}

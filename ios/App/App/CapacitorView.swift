import SwiftUI
import Capacitor
import LocalAuthentication
import AVFoundation
import Speech

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        HuntViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class HuntViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HuntDevicePlugin())
    }
}

/// App lock: iOS shows its own Face ID, Touch ID or passcode window; HuntPDF only hears yes or no.
@objc(HuntDevicePlugin)
final class HuntDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HuntDevicePlugin"
    let jsName = "HuntDevice"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "canLock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hidePreview", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "canHear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopHearing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "canSpeak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeaking", returnType: CAPPluginReturnPromise),
    ]
    private var ears: Ears?
    private let mouth = Mouth()
    private var hide = false
    private var cover: UIView?

    override func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(leaving), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(back), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc func canLock(_ call: CAPPluginCall) {
        call.resolve(["ok": LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)])
    }

    @objc func unlock(_ call: CAPPluginCall) {
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: call.getString("title") ?? "HuntPDF") { ok, _ in
            call.resolve(["ok": ok])
        }
    }

    @objc func hidePreview(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.hide = on
            call.resolve()
        }
    }

    /// iOS takes the picture for the app switcher right after this moment.
    @objc private func leaving() {
        guard hide, cover == nil, let view = bridge?.viewController?.view else { return }
        let sheet = UIView(frame: view.bounds)
        sheet.backgroundColor = UIColor(red: 11 / 255, green: 30 / 255, blue: 74 / 255, alpha: 1)
        sheet.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(sheet)
        cover = sheet
    }

    @objc private func back() {
        cover?.removeFromSuperview()
        cover = nil
    }

    // MARK: voice orders

    @objc func canHear(_ call: CAPPluginCall) {
        call.resolve(["ok": SFSpeechRecognizer(locale: Locale(identifier: call.getString("lang") ?? "en")) != nil])
    }

    @objc func hear(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en"
        SFSpeechRecognizer.requestAuthorization { speech in
            guard speech == .authorized else { call.reject("blocked"); return }
            AVAudioSession.sharedInstance().requestRecordPermission { ok in
                DispatchQueue.main.async {
                    guard ok else { call.reject("blocked"); return }
                    self.ears?.finish("stopped")
                    self.mouth.keep()
                    let ears = Ears()
                    self.ears = ears
                    ears.start(lang, partly: { self.notifyListeners("heard", data: ["text": $0]) }, done: { said, why in
                        if self.ears === ears { self.ears = nil }
                        if let why { call.reject(why) } else { call.resolve(["said": said]) }
                    })
                }
            }
        }
    }

    @objc func stopHearing(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.ears?.finish("stopped")
            call.resolve()
        }
    }

    /* Reading aloud: the voice that is already on the iPhone */

    @objc func canSpeak(_ call: CAPPluginCall) {
        call.resolve(["ok": Mouth.voice(call.getString("lang") ?? "en-US") != nil])
    }

    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? "", lang = call.getString("lang") ?? "en-US"
        DispatchQueue.main.async {
            self.mouth.say(text, lang) { ok in
                if ok { call.resolve() } else { call.reject("off") }
            }
        }
    }

    @objc func stopSpeaking(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.mouth.stop()
            call.resolve()
        }
    }
}

/// Reads one piece of text at a time. Runs on the main thread. Heard also when the phone is set to silent, because the person pressed the button.
final class Mouth: NSObject, AVSpeechSynthesizerDelegate {
    private let synth = AVSpeechSynthesizer()
    private var done: ((Bool) -> Void)?
    private var now: AVSpeechUtterance?
    private var later: DispatchWorkItem?

    override init() {
        super.init()
        synth.delegate = self
    }

    static func voice(_ lang: String) -> AVSpeechSynthesisVoice? {
        if let v = AVSpeechSynthesisVoice(language: lang) { return v }
        let short = lang.split(separator: "-")[0]
        return AVSpeechSynthesisVoice.speechVoices().first { $0.language.split(separator: "-")[0] == short }
    }

    func say(_ text: String, _ lang: String, _ end: @escaping (Bool) -> Void) {
        keep()
        finish(true)
        guard let v = Mouth.voice(lang) else { end(false); return }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
        try? AVAudioSession.sharedInstance().setActive(true)
        let u = AVSpeechUtterance(string: text)
        u.voice = v
        now = u
        done = end
        synth.speak(u)
    }

    func stop() {
        now = nil
        synth.stopSpeaking(at: .immediate)
        finish(true)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// Other apps get their full sound back once nothing more is read. A long answer comes in pieces, so wait a moment for the next one.
    private func release() {
        let w = DispatchWorkItem { if self.now == nil { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }
        later = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: w)
    }

    /// The microphone is about to use the sound: a late release must not switch it off.
    func keep() {
        later?.cancel()
        later = nil
    }

    private func finish(_ ok: Bool) {
        let d = done
        done = nil
        d?(ok)
    }

    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        DispatchQueue.main.async { if u === self.now { self.now = nil; self.finish(true); self.release() } }
    }

    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) {
        DispatchQueue.main.async { if u === self.now { self.now = nil; self.finish(true); self.release() } }
    }
}

/// Listens once: until a short silence after the last word, or ten seconds. The sound goes to Apple's speech service only and is never kept.
/// Everything here runs on the main thread, except handing over the sound itself.
final class Ears {
    private let engine = AVAudioEngine()
    private let request = SFSpeechAudioBufferRecognitionRequest()
    private var recognizer: SFSpeechRecognizer?
    private var task: SFSpeechRecognitionTask?
    private var quiet: Timer?
    private var said: [String] = []
    private var done: (([String], String?) -> Void)?

    func start(_ lang: String, partly: @escaping (String) -> Void, done: @escaping ([String], String?) -> Void) {
        self.done = done
        recognizer = SFSpeechRecognizer(locale: Locale(identifier: lang))
        guard let recognizer, recognizer.isAvailable else { finish("off"); return }
        request.shouldReportPartialResults = true
        request.taskHint = .search
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let input = engine.inputNode, format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { finish("off"); return }
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { [request] buffer, _ in request.append(buffer) }
            engine.prepare()
            try engine.start()
        } catch { finish("off"); return }
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self, self.done != nil else { return }
                if let result {
                    self.said = [result.bestTranscription.formattedString] + result.transcriptions.dropFirst().prefix(4).map(\.formattedString)
                    partly(self.said[0])
                    if result.isFinal { self.finish(nil) } else { self.wait(1.6) }
                } else if error != nil { self.finish(nil) }
            }
        }
        wait(7)
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in self?.finish(nil) }
    }

    private func wait(_ seconds: TimeInterval) {
        quiet?.invalidate()
        quiet = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in self?.finish(nil) }
    }

    /// nil = give back what was heard; otherwise the reason there is nothing
    func finish(_ why: String?) {
        guard let done else { return }
        self.done = nil
        quiet?.invalidate()
        if engine.isRunning {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
        }
        request.endAudio()
        task?.cancel()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        done(said.filter { !$0.isEmpty }, why)
    }
}

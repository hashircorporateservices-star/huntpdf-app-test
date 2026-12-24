import SwiftUI
import Capacitor
import LocalAuthentication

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
    ]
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
}

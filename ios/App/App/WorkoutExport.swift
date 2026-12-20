import Capacitor
import UIKit

@objc(WorkoutExportPlugin)
final class WorkoutExportPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    let identifier = "WorkoutExportPlugin"
    let jsName = "WorkoutExport"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
    ]

    private let root: URL = {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("TogetherWorkoutExports", isDirectory: true)
        try? FileManager.default.removeItem(at: url) // Clear interrupted exports on relaunch.
        return url
    }()
    private var pending: (picker: UIDocumentPickerViewController, call: CAPPluginCall, directory: URL)?

    @objc func save(_ call: CAPPluginCall) {
        guard let filename = call.getString("filename"),
              filename.range(of: #"\ATogether-Workouts-[0-9]{4}-[0-9]{2}-[0-9]{2}\.json\z"#,
                             options: .regularExpression) != nil,
              let json = call.getString("json"), json.utf8.count <= 1024 * 1024 else {
            call.reject("Invalid workout backup.")
            return
        }
        // The app validates all sessions. Also restrict the native file writer to this envelope.
        let data = Data(json.utf8)
        guard let backup = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              backup.count == 3, backup["format"] as? String == "together-workouts",
              backup["version"] as? Int == 1,
              let log = backup["log"] as? [String: Any],
              Set(log.keys) == ["week", "day", "lighter", "unit", "seconds", "maxes", "sessions"],
              log["maxes"] is [String: String], log["sessions"] is [String: [String: Any]] else {
            call.reject("Invalid workout backup.")
            return
        }

        // Stage on Capacitor's bridge queue. Only the system picker gets this URL.
        let directory = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = directory.appendingPathComponent(filename)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            try? FileManager.default.removeItem(at: directory)
            call.reject("Couldn’t prepare the workout backup.")
            return
        }
        DispatchQueue.main.async {
            guard self.pending == nil, let presenter = self.bridge?.viewController,
                  presenter.viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive,
                  presenter.presentedViewController == nil, !presenter.isBeingDismissed else {
                try? FileManager.default.removeItem(at: directory)
                call.reject("Save to Files is unavailable.")
                return
            }
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            self.pending = (picker, call, directory)
            presenter.present(picker, animated: true)
            picker.presentationController?.delegate = self
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(controller, saved: !urls.isEmpty)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(controller, saved: false)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        if let picker = presentationController.presentedViewController as? UIDocumentPickerViewController {
            finish(picker, saved: false)
        }
    }

    private func finish(_ picker: UIDocumentPickerViewController, saved: Bool) {
        guard let current = pending, current.picker === picker else { return }
        pending = nil
        try? FileManager.default.removeItem(at: current.directory)
        current.call.resolve(["saved": saved])
    }
}

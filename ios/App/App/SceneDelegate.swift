import UIKit
import Capacitor
import CloudKit
import WebKit

private enum Appearance: String {
    case dark, light, system
    static let key = "together.appearance"

    static var saved: Appearance {
        Appearance(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .dark
    }

    var style: UIUserInterfaceStyle {
        switch self {
        case .dark: return .dark
        case .light: return .light
        case .system: return .unspecified
        }
    }
}

@objc(TogetherAppearancePlugin)
final class TogetherAppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TogetherAppearancePlugin"
    let jsName = "TogetherAppearance"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        guard let mode = call.getString("mode"), let appearance = Appearance(rawValue: mode) else {
            call.reject("Choose dark, light, or system appearance.")
            return
        }
        let immersive = call.getBool("immersive") ?? false
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController as? TogetherViewController,
                  let window = controller.view.window else {
                call.reject("The app window is unavailable.")
                return
            }
            if Appearance.saved != appearance {
                UserDefaults.standard.set(mode, forKey: Appearance.key)
            }
            window.overrideUserInterfaceStyle = appearance.style
            // Stories and full-screen photos always use a black backdrop.
            controller.statusBarStyle = immersive ? .lightContent : .default
            controller.setNeedsStatusBarAppearanceUpdate()
            call.resolve()
        }
    }
}

final class TogetherViewController: CAPBridgeViewController {
    let cloud = TogetherSyncPlugin()

    override func capacitorDidLoad() {
        statusBarStyle = .default
        webView?.isOpaque = false
        webView?.underPageBackgroundColor = .systemBackground
        bridge?.registerPluginInstance(cloud)
        bridge?.registerPluginInstance(GooglePhotosPlugin())
        bridge?.registerPluginInstance(TogetherAppearancePlugin())
        bridge?.registerPluginInstance(WorkoutExportPlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var pendingInvitation: CKShare.Metadata?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // Apply the preference before WebKit paints. The window style also
        // covers sheets, the keyboard and the scroll view behind the feed.
        let window = UIWindow(windowScene: windowScene)
        self.window = window
        window.overrideUserInterfaceStyle = Appearance.saved.style
        window.backgroundColor = .systemBackground
        let controller = TogetherViewController()
        window.rootViewController = controller
        window.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        // On cold launch, wait for a visible scene before showing the consent dialog.
        pendingInvitation = connectionOptions.cloudKitShareMetadata
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        presentInvitation()
    }

    func windowScene(_ windowScene: UIWindowScene, userDidAcceptCloudKitShareWith metadata: CKShare.Metadata) {
        pendingInvitation = metadata
        if windowScene.activationState == .foregroundActive { presentInvitation() }
    }

    private func presentInvitation() {
        guard let invitation = pendingInvitation,
              let controller = window?.rootViewController as? TogetherViewController else { return }
        pendingInvitation = nil
        controller.cloud.open(invitation)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

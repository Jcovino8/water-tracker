import AppIntents
import UIKit
import WebKit

/// Sends the web view to an in-app path from OS entry points the user triggered themselves: Home Screen quick
/// actions, Siri and Shortcuts (0037a), notification actions. These navigate inside the page instead of going through
/// a fathom:// link, so /quick treats them as trusted, the same as tapping the button in the app. A crafted
/// deep link still gets the confirm step (0108).
enum FathomRouter {
    static weak var bridge: FathomBridgeViewController?
    private static var pending: String?

    /// Only the fixed routes below are ever passed in, never anything from a URL.
    @MainActor static func open(_ path: String) {
        guard let vc = bridge, let web = vc.webView, vc.viewIfLoaded?.window != nil, web.url?.host != nil else {
            pending = path // cold launch: delivered once the first page has loaded
            return
        }
        go(web, path)
    }

    @MainActor static func flush() {
        guard let path = pending, let web = bridge?.webView else { return }
        pending = nil
        go(web, path)
    }

    @MainActor private static func go(_ web: WKWebView, _ path: String) {
        let js = "window.location.href = \(String(reflecting: path));"
        web.evaluateJavaScript(js, completionHandler: nil)
    }

    /// Home Screen quick action types from Info.plist UIApplicationShortcutItems.
    @MainActor static func handle(shortcut: UIApplicationShortcutItem) -> Bool {
        switch shortcut.type {
        case "app.fathom.log.bottle": open("/quick?oz=bottle")
        case "app.fathom.log.8": open("/quick?oz=8")
        case "app.fathom.coach": open("/coach")
        default: return false
        }
        return true
    }
}

@available(iOS 16.0, *)
struct LogBottleIntent: AppIntent {
    static var title: LocalizedStringResource = "Log my bottle"
    static var description = IntentDescription("Logs your primary bottle in Fathom.")
    static var openAppWhenRun = true

    @MainActor func perform() async throws -> some IntentResult {
        FathomRouter.open("/quick?oz=bottle")
        return .result()
    }
}

@available(iOS 16.0, *)
struct LogWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Log water"
    static var description = IntentDescription("Logs an amount of water in Fathom.")
    static var openAppWhenRun = true

    @Parameter(title: "Ounces", inclusiveRange: (1, 128))
    var ounces: Int

    @MainActor func perform() async throws -> some IntentResult {
        FathomRouter.open("/quick?oz=\(min(128, max(1, ounces)))")
        return .result()
    }
}

@available(iOS 16.0, *)
struct FathomShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: LogBottleIntent(), phrases: ["Log my bottle in \(.applicationName)", "I finished my bottle in \(.applicationName)", "Log a bottle in \(.applicationName)"], shortTitle: "Log my bottle", systemImageName: "drop.fill")
        AppShortcut(intent: LogWaterIntent(), phrases: ["Log water in \(.applicationName)", "Add water in \(.applicationName)"], shortTitle: "Log water", systemImageName: "plus.circle")
    }
}

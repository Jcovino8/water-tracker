import Capacitor
import Foundation
import WidgetKit

/// Hands Home's numbers to the FathomWidget extension through the shared App Group (0120). Read-only: the widget
/// never talks to the network or holds a session.
@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    static let group = "group.com.fathom.hydration"
    static let key = "fathom.widget.snapshot"

    @objc func update(_ call: CAPPluginCall) {
        guard let defaults = UserDefaults(suiteName: Self.group) else { call.reject("App Group unavailable"); return }
        let snap: [String: Any] = [
            "todayOz": call.getDouble("todayOz") ?? 0,
            "goalOz": call.getDouble("goalOz") ?? 0,
            "streak": call.getInt("streak") ?? 0,
            "nextOz": call.getDouble("nextOz") ?? 0,
            "nextTime": call.getString("nextTime") ?? "",
            "nextAt": call.getDouble("nextAt") ?? 0,
            "dayDone": call.getBool("dayDone") ?? false,
            "day": call.getString("day") ?? "",
            "bottleOz": call.getDouble("bottleOz") ?? 0,
            "updatedAt": Date().timeIntervalSince1970,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: snap) else { call.reject("Bad snapshot"); return }
        defaults.set(data, forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        UserDefaults(suiteName: Self.group)?.removeObject(forKey: Self.key)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

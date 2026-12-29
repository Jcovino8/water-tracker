import Foundation
import UIKit
import Capacitor
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

/// Local plugin for Apple's Declared Age Range API (Texas SB 2420 and similar state laws).
/// Returns only what the web layer needs to pick a coarse band; the web layer stores the band, never the raw response.
/// Asks only when Apple says age features apply to this account, so most people never see a prompt.
@objc(AgeRangePlugin)
public class AgeRangePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AgeRangePlugin"
    public let jsName = "AgeRange"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc func request(_ call: CAPPluginCall) {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.2, *) {
            Task { @MainActor in
                guard let vc = self.bridge?.viewController else { call.resolve(["status": "unavailable"]); return }
                do {
                    // Don't prompt people in places where the law doesn't apply.
                    let eligible = try await AgeRangeService.shared.isEligibleForAgeFeatures
                    if !eligible { call.resolve(["status": "unavailable"]); return }
                    let response = try await AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18, in: vc)
                    switch response {
                    case .declinedSharing:
                        call.resolve(["status": "declined"])
                    case .sharing(let range):
                        var out: [String: Any] = ["status": "shared", "parentalControls": !range.activeParentalControls.isEmpty]
                        if let lo = range.lowerBound { out["lowerBound"] = lo }
                        if let hi = range.upperBound { out["upperBound"] = hi }
                        call.resolve(out)
                    @unknown default:
                        call.resolve(["status": "unavailable"])
                    }
                } catch {
                    call.resolve(["status": "unavailable"])
                }
            }
            return
        }
        #endif
        call.resolve(["status": "unavailable"])
    }
    // TODO(0037): PermissionKit significant-change consent and requiredRegulatoryFeatures (iOS 26.4+) are deferred.
}

/// Bridge view controller that registers the app's local plugins.
public class FathomBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AgeRangePlugin())
        bridge?.registerPluginInstance(WidgetBridgePlugin())
        FathomRouter.bridge = self
    }

    // 0037a: a quick action or Siri intent from a cold launch waits for the first page, then navigates.
    private var loadWatch: NSKeyValueObservation?
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard loadWatch == nil, let web = webView else { return }
        loadWatch = web.observe(\.isLoading, options: [.initial, .new]) { web, _ in
            guard !web.isLoading, web.url?.host != nil else { return }
            Task { @MainActor in FathomRouter.flush() }
        }
    }
}

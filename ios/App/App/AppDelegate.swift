import UIKit
import Capacitor
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // 0041: coach reminders carry aps.category FATHOM_LOG, so a long-press logs from the banner.
        // Only the categories are set here; the Capacitor push plugin stays the notification delegate.
        let logBottle = UNNotificationAction(identifier: "LOG_BOTTLE", title: "Log my bottle", options: [.foreground])
        let log8 = UNNotificationAction(identifier: "LOG_8", title: "Log 8 oz", options: [.foreground])
        // 0147: snooze sets a one-off reminder an hour out via /snooze.
        let snooze = UNNotificationAction(identifier: "SNOOZE_1H", title: "Remind me in an hour", options: [.foreground])
        let category = UNNotificationCategory(identifier: "FATHOM_LOG", actions: [logBottle, log8, snooze], intentIdentifiers: [], options: [])
        UNUserNotificationCenter.current().setNotificationCategories([category])
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

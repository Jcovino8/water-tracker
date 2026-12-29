import SwiftUI
import WidgetKit

// Fathom Home Screen and Lock Screen widget (0120). Read-only: shows what the app last handed over through the
// App Group (WidgetBridgePlugin). No network, no session.

struct Snapshot: Decodable {
    var todayOz: Double
    var goalOz: Double
    var streak: Int
    var nextOz: Double
    var nextTime: String
    var nextAt: Double
    var dayDone: Bool
    var day: String
    var updatedAt: Double
    var bottleOz: Double?

    static func load() -> Snapshot? {
        guard let data = UserDefaults(suiteName: "group.com.fathom.hydration")?.data(forKey: "fathom.widget.snapshot") else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    /// The snapshot is from an earlier local day, so its numbers are not today's.
    var isOld: Bool { day != Self.today() }
    static func today() -> String {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date())
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let snap: Snapshot?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), snap: Snapshot(todayOz: 48, goalOz: 96, streak: 6, nextOz: 64, nextTime: "2 PM", nextAt: 0, dayDone: false, day: Snapshot.today(), updatedAt: Date().timeIntervalSince1970, bottleOz: 24))
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : Entry(date: Date(), snap: Snapshot.load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = Date()
        let snap = Snapshot.load()
        var entries = [Entry(date: now, snap: snap)]
        let hour = now.addingTimeInterval(3600)
        var next = hour
        if let at = snap?.nextAt, at > 0 {
            let cp = Date(timeIntervalSince1970: at / 1000)
            if cp > now && cp < hour { entries.append(Entry(date: cp, snap: snap)); next = cp }
        }
        // Midnight flips the day, so an old snapshot shows the sync prompt.
        let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86400))
        if midnight < next { entries.append(Entry(date: midnight, snap: snap)); next = midnight }
        completion(Timeline(entries: entries, policy: .after(next)))
    }
}

private let hydro = Color(red: 0.227, green: 0.498, blue: 0.702)
private let good = Color(red: 0.184, green: 0.620, blue: 0.416)
private let ink = Color(red: 0.137, green: 0.149, blue: 0.227)
private let lake = LinearGradient(colors: [Color(red: 0.953, green: 0.937, blue: 0.973), Color(red: 0.859, green: 0.918, blue: 0.965)], startPoint: .top, endPoint: .bottom)

private func oz(_ v: Double) -> String { String(Int(v.rounded())) }
/// Barlow Condensed (bundled, UIAppFonts) for big numerals so they match the app dial; falls back to SF Rounded.
private func numeral(_ size: CGFloat) -> Font { Font.custom("BarlowCondensed-Bold", size: size) }

struct State {
    let today: Double, goal: Double, pct: Double
    let line: String
    let lineGood: Bool
    let stale: String?
    let empty: Bool

    init(_ e: Entry) {
        guard let s = e.snap, s.goalOz > 0 else {
            today = 0; goal = 0; pct = 0; line = "Open Fathom to start"; lineGood = false; stale = nil; empty = true; return
        }
        empty = false
        goal = s.goalOz
        if s.isOld {
            today = 0; pct = 0; line = "Open Fathom to sync"; lineGood = false; stale = nil; return
        }
        today = s.todayOz
        pct = min(1, s.todayOz / s.goalOz)
        // Amounts only when they're one easy drink away, like Home (0123): never a big "70 oz to go" at night.
        let cap = min(s.bottleOz.flatMap { $0 > 0 ? $0 : nil } ?? 24, 24)
        let left = s.goalOz - s.todayOz
        lineGood = s.todayOz >= s.goalOz
        let hours = Int((e.date.timeIntervalSince1970 - s.updatedAt) / 3600)
        stale = hours >= 6 ? "Updated \(hours)h ago" : nil
        // A pace line from hours ago is probably wrong now (0120), so a stale snapshot only says how to refresh.
        if lineGood { line = "Goal hit" }
        else if s.dayDone { line = "Day's wrapped up" }
        else if stale != nil { line = "Open Fathom to update" }
        else if s.nextOz > s.todayOz && !s.nextTime.isEmpty && s.nextOz - s.todayOz <= cap { line = "\(oz(s.nextOz - s.todayOz)) oz by \(s.nextTime)" }
        else if left <= cap { line = "\(oz(left)) oz to go" }
        else { line = "\(Int((pct * 100).rounded()))% of goal" }
    }
}

struct SmallView: View {
    let st: State
    var body: some View {
        VStack(spacing: 6) {
            ZStack {
                Circle().stroke(hydro.opacity(0.15), lineWidth: 9)
                Circle().trim(from: 0, to: st.pct).stroke(st.lineGood ? good : hydro, style: StrokeStyle(lineWidth: 9, lineCap: st.pct >= 1 ? .butt : .round)).rotationEffect(.degrees(-90))
                VStack(spacing: 0) {
                    Text(st.empty ? "–" : oz(st.today)).font(numeral(38)).monospacedDigit().foregroundStyle(ink)
                    if !st.empty { Text("of \(oz(st.goal)) oz").font(.system(size: 11, weight: .medium)).foregroundStyle(ink.opacity(0.6)) }
                }
            }
            .frame(width: 96, height: 96)
            Text(st.line).font(.system(size: 12, weight: .semibold)).foregroundStyle(st.lineGood ? good : ink).lineLimit(1).minimumScaleFactor(0.8)
            if let stale = st.stale { Text(stale).font(.system(size: 10)).foregroundStyle(ink.opacity(0.45)) }
        }
    }
}

struct CircularView: View {
    let st: State
    var body: some View {
        // Drawn ring instead of the system capacity gauge so a full ring has no cap nub (0120).
        ZStack {
            AccessoryWidgetBackgroundCompat()
            Circle().stroke(.primary.opacity(0.3), lineWidth: 6)
            Circle().trim(from: 0, to: st.pct).stroke(.primary, style: StrokeStyle(lineWidth: 6, lineCap: st.pct >= 1 ? .butt : .round)).rotationEffect(.degrees(-90))
            if st.lineGood { Image(systemName: "checkmark").font(.system(size: 18, weight: .bold)) }
            else { Text(st.empty ? "–" : "\(Int((st.pct * 100).rounded()))").font(numeral(22)) }
        }
        .padding(3)
    }
}

/// The Lock Screen's translucent disc where available; nothing elsewhere.
struct AccessoryWidgetBackgroundCompat: View {
    var body: some View {
        #if os(iOS)
        AccessoryWidgetBackground()
        #else
        Color.clear
        #endif
    }
}

struct RectView: View {
    let st: State
    var body: some View {
        HStack(spacing: 8) {
            ZStack {
                Circle().stroke(.primary.opacity(0.3), lineWidth: 3.5)
                Circle().trim(from: 0, to: st.pct).stroke(.primary, style: StrokeStyle(lineWidth: 3.5, lineCap: st.pct >= 1 ? .butt : .round)).rotationEffect(.degrees(-90))
                Image(systemName: st.lineGood ? "checkmark" : "drop.fill").font(.system(size: 10, weight: .bold))
            }
            .frame(width: 28, height: 28)
            VStack(alignment: .leading, spacing: 1) {
                Text(st.empty ? "Fathom" : "\(oz(st.today)) of \(oz(st.goal)) oz").font(numeral(20)).monospacedDigit()
                Text(st.line).font(.caption).lineLimit(1)
                if let stale = st.stale { Text(stale).font(.caption2).foregroundStyle(.secondary) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct FathomWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        let st = State(entry)
        switch family {
        case .accessoryCircular: CircularView(st: st).widgetURL(URL(string: "fathom://open"))
        case .accessoryRectangular: RectView(st: st).widgetURL(URL(string: "fathom://open"))
        default:
            SmallView(st: st)
                .widgetURL(URL(string: st.empty ? "fathom://open" : "fathom://quick?oz=bottle"))
        }
    }
}

struct FathomWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FathomWidget", provider: Provider()) { entry in
            if #available(iOSApplicationExtension 17.0, *) {
                FathomWidgetView(entry: entry).containerBackground(for: .widget) { lake }
            } else {
                FathomWidgetView(entry: entry).padding().background(lake)
            }
        }
        .configurationDisplayName("Today")
        .description("Your water so far and what's next.")
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular])
    }
}

@main
struct FathomWidgetBundle: WidgetBundle {
    var body: some Widget { FathomWidget() }
}

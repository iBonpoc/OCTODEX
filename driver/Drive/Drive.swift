import XCTest

// Command-file driver for the simulator. Reads /Users/USER/GoRix/tools/driver/cmd.txt,
// executes one line, writes result to done.txt. Commands (points):
// tap x y | swipe x1 y1 x2 y2 [dur] | type text | wait s | tree | quit
func noQuiescence() {
    guard let cls = NSClassFromString("XCUIApplicationProcess") else { return }
    let block: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
    let block2: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
    if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:")) { method_setImplementation(m, imp_implementationWithBlock(block)) }
    if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:")) { method_setImplementation(m, imp_implementationWithBlock(block2)) }
}
final class Drive: XCTestCase {
    let dir = "/Users/USER/GoRix/tools/driver/"
    func testLoop() throws {
        noQuiescence()
        let app = XCUIApplication(bundleIdentifier: "com.gorix.app")
        if app.state != .runningForeground { app.activate() }
        let fm = FileManager.default
        let cmdPath = dir + "cmd.txt", donePath = dir + "done.txt"
        try? fm.removeItem(atPath: cmdPath)
        try? "ready".write(toFile: donePath, atomically: true, encoding: .utf8)
        let deadline = Date().addingTimeInterval(4 * 3600)
        while Date() < deadline {
            guard let raw = try? String(contentsOfFile: cmdPath, encoding: .utf8) else { usleep(150_000); continue }
            try? fm.removeItem(atPath: cmdPath)
            let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            var out = "ok: " + line
            let p = line.split(separator: " ").map(String.init)
            guard let c = p.first else { continue }
            let origin = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
            func pt(_ x: String, _ y: String) -> XCUICoordinate { origin.withOffset(CGVector(dx: Double(x)!, dy: Double(y)!)) }
            switch c {
            case "tap": pt(p[1], p[2]).tap()
            case "long": pt(p[1], p[2]).press(forDuration: 1.0)
            case "swipe":
                let d = p.count > 5 ? Double(p[5])! : 0.05
                pt(p[1], p[2]).press(forDuration: d, thenDragTo: pt(p[3], p[4]), withVelocity: .default, thenHoldForDuration: 0.1)
            case "drag":
                let d = p.count > 5 ? Double(p[5])! : 0.05
                pt(p[1], p[2]).press(forDuration: d, thenDragTo: pt(p[3], p[4]), withVelocity: .slow, thenHoldForDuration: 0.6)
            case "type": app.typeText(String(line.dropFirst(5)))
            case "wait": sleep(UInt32(p[1]) ?? 1)
            case "activate": app.activate()
            case "tree": out = app.debugDescription
            case "quit": try? "bye".write(toFile: donePath, atomically: true, encoding: .utf8); return
            default: out = "unknown: " + line
            }
            try? out.write(toFile: donePath, atomically: true, encoding: .utf8)
        }
    }
}
